import assert from "node:assert/strict";
import { mkdtemp, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("social signup, linking, account ownership and MFA", async () => {
  assert.ok(!process.env.DATABASE_URL, "Use an isolated database");
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
  const tmp = path.join(root, "tmp");
  await mkdir(tmp, { recursive: true });
  const dir = await mkdtemp(path.join(tmp, "social-auth-test-"));
  const originalCwd = process.cwd();
  process.chdir(dir);
  Object.assign(process.env, { NODE_ENV: "test", PAYMENT_PROVIDER: "mock", SMTP_HOST: "", SMTP_USER: "", SMTP_PASS: "", LOG_LEVEL: "silent", GOOGLE_CLIENT_ID: "fixture-client", GOOGLE_CLIENT_SECRET: "fixture-secret" });
  const database = await import("@workspace/db");
  await database.initDb({ migrationsFolder: path.join(root, "lib/db/drizzle") });
  const { db, securityChallengesTable, userSecurityTable } = database;
  const { randomToken, sha256 } = await import("./auth");
  const { sealSecret, newTotpSecret } = await import("./two-factor");
  const { default: app } = await import("../app");
  const { eq } = await import("drizzle-orm");
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
  const post = (route: string, body: object, token?: string) => fetch(base + route, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const google = { provider: "google", subject: "google-fixture", name: "Social Student", email: "student@example.test" };
  const facebook = { ...google, provider: "facebook", subject: "facebook-fixture" };
  async function checkedIdentity(purpose: string, identity = google, user?: { id: string; token: string }) {
    const ticket = randomToken();
    await db.insert(securityChallengesTable).values({
      tokenHash: sha256(ticket), purpose, userId: user?.id, sessionHash: user ? sha256(user.token) : null,
      payloadEnc: sealSecret(JSON.stringify(identity), "oauth"), expiresAt: new Date(Date.now() + 60_000),
    });
    return ticket;
  }

  try {
    const complete = (ticket: string, token?: string) => post("/auth/social/complete", { ticket }, token);
    const first = await complete(await checkedIdentity("social_done_signup"));
    assert.equal(first.status, 200);
    const signup = await first.json() as { status: string; ticket: string };
    assert.equal(signup.status, "signup");
    const body = { role: "student", name: google.name, email: google.email, socialTicket: signup.ticket };
    assert.equal((await post("/auth/signup", { ...body, email: "other@example.test" })).status, 400);
    const created = await post("/auth/signup", body);
    assert.equal(created.status, 201);
    const session = await created.json() as { token: string; me: { user: { id: string } } };
    assert.equal((await post("/auth/signup", body)).status, 400);

    const existingEmail = await complete(await checkedIdentity("social_done_signup", facebook));
    assert.equal(existingEmail.status, 409);
    const link = await checkedIdentity("social_done_link", facebook, { id: session.me.user.id, token: session.token });
    assert.equal((await complete(link)).status, 403);
    assert.deepEqual(await (await complete(link, session.token)).json(), { status: "linked" });
    const login = await (await complete(await checkedIdentity("social_done_login", facebook))).json() as { status: string; login: { me: { user: { id: string } } } };
    assert.equal(login.status, "authenticated");
    assert.equal(login.login.me.user.id, session.me.user.id);

    // A sign-in link opened on someone else's browser must not reach the provider.
    const started = await post("/auth/social/start", { provider: "google", mode: "login" });
    assert.equal(started.status, 200);
    const binder = (started.headers.get("set-cookie") ?? "").match(/gl_social_bind=([^;]+)/)?.[1];
    assert.ok(binder, "web flows set a binding cookie");
    const { url } = await started.json() as { url: string };
    const launchPath = url.slice(url.indexOf("/api/") + 4);
    assert.equal((await fetch(base + launchPath, { redirect: "manual" })).status, 403);
    assert.equal((await fetch(base + launchPath, { redirect: "manual", headers: { Cookie: `gl_social_bind=${binder}` } })).status, 303);

    // An app sign-in is released only with the code that came back through the app's own scheme.
    const appCode = randomToken();
    const appTicket = randomToken();
    await db.insert(securityChallengesTable).values({ tokenHash: sha256(appTicket), purpose: "social_done_login", sessionHash: sha256(appCode), payloadEnc: sealSecret(JSON.stringify(facebook), "oauth"), expiresAt: new Date(Date.now() + 60_000) });
    assert.deepEqual(await (await post("/auth/social/complete", { ticket: appTicket })).json(), { status: "pending" });
    assert.deepEqual(await (await post("/auth/social/complete", { ticket: appTicket, code: randomToken() })).json(), { status: "pending" });
    assert.equal((await (await post("/auth/social/complete", { ticket: appTicket, code: appCode })).json() as { status: string }).status, "authenticated");

    await db.update(userSecurityTable).set({ totpEnabledAt: new Date(), totpSecretEnc: sealSecret(newTotpSecret()) })
      .where(eq(userSecurityTable.userId, session.me.user.id));
    const mfa = await (await complete(await checkedIdentity("social_done_login"))).json() as { login: { requiresMfa: boolean; challenge: string; token?: string } };
    assert.equal(mfa.login.requiresMfa, true);
    assert.ok(mfa.login.challenge);
    assert.equal(mfa.login.token, undefined);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    process.chdir(originalCwd);
  }
});
