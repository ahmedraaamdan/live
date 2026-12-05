import { and, eq, gt } from "drizzle-orm";
import { db, securityChallengesTable, userSecurityTable } from "@workspace/db";
import { sha256 } from "./auth";
import { badRequest } from "./http";
import type { SocialProvider } from "./social-identity";
import { openSecret } from "./two-factor";

export type SocialIdentity = { provider: SocialProvider; subject: string; email: string; name: string };
export const socialIdentityColumn = (provider: SocialProvider) =>
  provider === "google" ? userSecurityTable.googleSubject : userSecurityTable.facebookSubject;

export function socialFields(identity: SocialIdentity) {
  return identity.provider === "google"
    ? { googleSubject: identity.subject, googleEmail: identity.email }
    : { facebookSubject: identity.subject, facebookEmail: identity.email || null, facebookName: identity.name };
}

export function readSocialIdentity(payload: string) {
  return JSON.parse(openSecret(payload, "oauth")) as SocialIdentity;
}

export const socialChallenge = (token: string, purpose: string) => and(
  eq(securityChallengesTable.tokenHash, sha256(token)),
  eq(securityChallengesTable.purpose, purpose),
  gt(securityChallengesTable.expiresAt, new Date()),
);

export async function socialSignupIdentity(token: string) {
  const row = await db.query.securityChallengesTable.findFirst({ where: socialChallenge(token, "social_signup") });
  if (!row?.payloadEnc) throw badRequest("انتهت صلاحية التسجيل. اختار جوجل أو فيسبوك مرة تانية.");
  return readSocialIdentity(row.payloadEnc);
}
