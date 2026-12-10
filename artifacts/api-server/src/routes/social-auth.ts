import { Router } from "express";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNull, lt, or } from "drizzle-orm";
import { db, securityChallengesTable, userSecurityTable, usersTable } from "@workspace/db";
import { z } from "zod/v4";
import { bearer, createSession, randomToken, requireUser, sha256 } from "../lib/auth";
import { loadMe } from "../lib/dto";
import { env } from "../lib/env";
import { badRequest, conflict, forbidden, param, parse, unauthorized } from "../lib/http";
import { createMfaChallenge } from "../lib/mfa-auth";
import { enforce, LIMITS } from "../lib/rate-limit";
import { readSocialIdentity, socialChallenge, socialFields, socialIdentityColumn, type SocialIdentity } from "../lib/social-auth";
import { authorizationUrl, brokerState, exchangeIdentity, providerConfig, validBrokerState } from "../lib/social-identity";
import { openSecret, sealSecret } from "../lib/two-factor";

const router = Router();
const providers = z.enum(["google", "facebook"]);
const startSchema = z.object({ provider: providers, mode: z.enum(["login", "signup", "link"]), client: z.enum(["web", "native"]).optional().default("web") });
const tokenSchema = z.object({ ticket: z.string().regex(/^[a-zA-Z0-9_-]{30,128}$/), code: z.string().regex(/^[a-zA-Z0-9_-]{30,128}$/).optional() });
/**
 * A flow is bound to the device that started it, so a sign-in link sent to someone
 * else cannot hand their account to the sender: on the web a cookie set by /start
 * must reach /launch (bindHash); in the app the callback returns a one-time code
 * through the gahezlive:// scheme, which only the starting device receives.
 */
type Flow = z.infer<typeof startSchema> & { nonce: string; verifier: string; sessionHash?: string; bindHash?: string };
const BIND_COOKIE = "gl_social_bind";
const readCookie = (header: string | undefined, name: string) => (header ?? "").split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
const sameHash = (value: string, hash: string) => timingSafeEqual(Buffer.from(sha256(value)), Buffer.from(hash));
const expiry = () => new Date(Date.now() + 10 * 60_000);
const configured = (provider: z.infer<typeof providers>) => {
  const config = providerConfig(provider);
  return Boolean(config.clientId && config.secret);
};

router.get("/auth/providers", (_req, res) => {
  res.json({ google: configured("google"), facebook: configured("facebook") });
});

router.get("/me/social-accounts", async (req, res) => {
  const user = requireUser(req);
  const security = await db.query.userSecurityTable.findFirst({ where: eq(userSecurityTable.userId, user.id) });
  res.json({ google: Boolean(security?.googleSubject), facebook: Boolean(security?.facebookSubject) });
});

router.post("/auth/social/start", async (req, res) => {
  const input = parse(startSchema, req.body);
  // App builds that predate the `client` field still call from the WebView's own origin.
  if (/^(https?|capacitor):\/\/localhost$/.test(String(req.headers.origin ?? ""))) input.client = "native";
  enforce(LIMITS.signupIp, String(req.ip));
  if (!configured(input.provider)) throw badRequest("الخدمة دي مش متاحة حاليًا");
  const user = input.mode === "link" ? requireUser(req) : undefined;
  if (user && (req.impersonation || user.role === "admin")) throw forbidden();
  const ticket = randomToken();
  const state = brokerState(input.provider, providerConfig(input.provider).secret);
  const binder = input.client === "web" ? randomToken() : undefined;
  const flow: Flow = {
    ...input, nonce: randomBytes(32).toString("hex"), verifier: randomBytes(48).toString("base64url"),
    ...(user && { sessionHash: sha256(bearer(req)!) }),
    ...(binder && { bindHash: sha256(binder) }),
  };
  if (binder) res.cookie(BIND_COOKIE, binder, { httpOnly: true, secure: env.isProd, sameSite: "lax", maxAge: 600_000, path: "/api/auth/social" });
  await db.delete(securityChallengesTable).where(lt(securityChallengesTable.expiresAt, new Date()));
  await db.insert(securityChallengesTable).values({
    tokenHash: sha256(state), userId: user?.id, sessionHash: sha256(ticket),
    purpose: "social_start", payloadEnc: sealSecret(JSON.stringify(flow), "oauth"), expiresAt: expiry(),
  });
  res.json({ ticket, url: `${env.appUrl}/api/auth/social/launch?state=${encodeURIComponent(state)}` });
});

router.get("/auth/social/launch", async (req, res) => {
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const row = await db.query.securityChallengesTable.findFirst({ where: socialChallenge(state, "social_start") });
  if (!row?.payloadEnc) throw badRequest("طلب الدخول انتهى");
  const flow = JSON.parse(openSecret(row.payloadEnc, "oauth")) as Flow;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (flow.client !== "native") {
    const binder = readCookie(req.headers.cookie, BIND_COOKIE);
    if (!flow.bindHash || !binder || !sameHash(binder, flow.bindHash)) {
      return void res.status(403).type("html").send(`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>جاهز لايف</title><main><h1>جاهز لايف</h1><p>افتح تسجيل الدخول من صفحة جاهز لايف في نفس المتصفح. لا تفتح روابط تسجيل دخول أرسلها لك شخص آخر.</p></main></html>`);
    }
  }
  res.cookie(`gl_social_${flow.provider}`, flow.nonce, { httpOnly: true, secure: env.isProd, sameSite: "lax", maxAge: 600_000, path: `/api/auth/social/${flow.provider}/callback` });
  res.redirect(303, authorizationUrl(flow.provider, state, flow.nonce, flow.verifier));
});

// Mounted ahead of the legacy teacher verification callback.
router.get("/auth/social/:provider/callback", async (req, res, next) => {
  const service = providers.safeParse(param(req.params.provider));
  if (!service.success) return next();
  const provider = service.data;
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const config = providerConfig(provider);
  if (!config.secret || !validBrokerState(state, provider, config.secret)) return next();
  const match = socialChallenge(state, "social_start");
  const row = await db.query.securityChallengesTable.findFirst({ where: match });
  if (!row?.payloadEnc || !row.sessionHash) return next();
  const flow = JSON.parse(openSecret(row.payloadEnc, "oauth")) as Flow;
  const cookieName = `gl_social_${provider}`;
  const cookie = readCookie(req.headers.cookie, cookieName);
  const finish = (message: string) => {
    res.setHeader("Cache-Control", "no-store");
    res.type("html").send(`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>جاهز لايف</title><main><h1>جاهز لايف</h1><p>${message}</p></main></html>`);
  };
  if (flow.provider !== provider || !cookie || !timingSafeEqual(Buffer.from(sha256(cookie)), Buffer.from(sha256(flow.nonce)))) {
    return finish("تعذّر إكمال تسجيل الدخول. ارجع لجاهز لايف وجرّب مرة تانية.");
  }
  const [claimed] = await db.delete(securityChallengesTable).where(match).returning();
  if (!claimed) return finish("الطلب ده اتستخدم بالفعل. ارجع لجاهز لايف.");
  let identity: SocialIdentity | null = null;
  const code = typeof req.query.code === "string" ? req.query.code : "";
  if (code && code.length <= 4096 && !req.query.error) {
    try {
      const profile = await exchangeIdentity(provider, code, flow.nonce, flow.verifier);
      identity = { ...profile, email: profile.email.trim().toLowerCase(), provider };
    } catch {
      // The initiating app receives a generic provider error.
    }
  }
  // In the app, the session is released only with this code, which goes back through the app's own scheme.
  const appCode = flow.client === "native" && !flow.sessionHash ? randomToken() : undefined;
  await db.insert(securityChallengesTable).values({
    tokenHash: row.sessionHash, userId: row.userId, sessionHash: flow.sessionHash ?? (appCode && sha256(appCode)),
    purpose: `social_done_${flow.mode}`, payloadEnc: identity ? sealSecret(JSON.stringify(identity), "oauth") : null, expiresAt: expiry(),
  });
  // Failure or success, hand the app its code so /complete answers at once instead of staying pending.
  if (appCode) {
    res.setHeader("Cache-Control", "no-store");
    return void res.redirect(303, `gahezlive://auth/social?code=${encodeURIComponent(appCode)}`);
  }
  return finish(identity ? "تم التحقق. اقفل الصفحة دي وارجع لجاهز لايف." : "العملية ما اكتملتش. ارجع لجاهز لايف.");
});

router.post("/auth/social/complete", async (req, res) => {
  const { ticket, code } = parse(tokenSchema, req.body);
  const key = eq(securityChallengesTable.tokenHash, sha256(ticket));
  const active = and(key, gt(securityChallengesTable.expiresAt, new Date()));
  const row = await db.query.securityChallengesTable.findFirst({ where: active });
  if (!row || !row.purpose.startsWith("social_done_")) return void res.json({ status: "pending" });
  // An app sign-in (no user yet, but bound) needs the code the app received; until then it stays pending.
  if (!row.userId && row.sessionHash && (!code || !sameHash(code, row.sessionHash))) return void res.json({ status: "pending" });
  if (row.userId && (req.impersonation || req.user?.id !== row.userId || !bearer(req) || sha256(bearer(req)!) !== row.sessionHash)) throw forbidden();
  const identity = row.payloadEnc ? readSocialIdentity(row.payloadEnc) : null;
  if (!identity) throw badRequest("الدخول ما اكتملش. جرّب مرة تانية.");
  const column = socialIdentityColumn(identity.provider);
  const linked = await db.query.userSecurityTable.findFirst({ where: eq(column, identity.subject) });
  if (row.purpose === "social_done_link") {
    if (!row.userId) throw forbidden();
    const userId = row.userId;
    if (linked && linked.userId !== userId) throw conflict("الحساب الاجتماعي ده مربوط بحساب تاني");
    await db.transaction(async (tx) => {
      const [claimed] = await tx.delete(securityChallengesTable).where(active).returning();
      if (!claimed) throw badRequest("الطلب ده اتستخدم بالفعل");
      try {
        const [updated] = await tx.insert(userSecurityTable).values({ userId, ...socialFields(identity) }).onConflictDoUpdate({
          target: userSecurityTable.userId, set: socialFields(identity),
          setWhere: or(isNull(column), eq(column, identity.subject)),
        }).returning();
        if (!updated) throw conflict("فيه حساب مربوط بالفعل لنفس الخدمة");
      } catch (err) {
        if ((err as { cause?: { code?: string } }).cause?.code === "23505") throw conflict("الحساب الاجتماعي ده مربوط بحساب تاني");
        throw err;
      }
    });
    return void res.json({ status: "linked" });
  }
  if (linked) {
    const user = await db.query.usersTable.findFirst({ where: eq(usersTable.id, linked.userId) });
    if (!user || user.suspended || user.role === "admin") throw unauthorized("سجّل دخولك بالطريقة المعتادة");
    const [claimed] = await db.delete(securityChallengesTable).where(active).returning();
    if (!claimed) throw badRequest("الطلب ده اتستخدم بالفعل");
    const login = linked.totpEnabledAt
      ? { requiresMfa: true, challenge: await createMfaChallenge(user.id) }
      : { token: await createSession(user.id, req.headers["user-agent"]), me: await loadMe(user) };
    return void res.json({ status: "authenticated", login });
  }
  if (row.purpose !== "social_done_signup") throw badRequest("الحساب ده لسه مش مربوط. لو عندك حساب، ادخل بالإيميل واربطه من حسابي.");
  if (!z.email().safeParse(identity.email).success) throw badRequest("مزود الدخول ما شاركش بريد إلكتروني صالح");
  if (await db.query.usersTable.findFirst({ where: eq(usersTable.email, identity.email) })) {
    throw conflict("الإيميل ده عليه حساب. ادخل بالطريقة المعتادة واربطه من حسابي.");
  }
  const signupTicket = randomToken();
  await db.transaction(async (tx) => {
    const [claimed] = await tx.delete(securityChallengesTable).where(active).returning();
    if (!claimed) throw badRequest("الطلب ده اتستخدم بالفعل");
    await tx.insert(securityChallengesTable).values({
      tokenHash: sha256(signupTicket), purpose: "social_signup", payloadEnc: row.payloadEnc, expiresAt: expiry(),
    });
  });
  res.json({ status: "signup", ticket: signupTicket, email: identity.email, name: identity.name });
});

export default router;
