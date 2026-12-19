import { randomBytes } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { googleOAuthClient } from "../src/modules/auth/google-oauth.client.js";

const app = createApp();
const unique = `${Date.now()}-${randomBytes(4).toString("hex")}`;
const email = `account-${unique}@example.test`;
const password = "StrongPass123";
const newPassword = "NewStrongPass456";
const orgName = `Account Org ${unique}`;
let organizationId: string | null = null;
let verificationToken: string | null = null;
let googleEmail: string | null = null;
let googleOrgId: string | null = null;

function cookieValue(setCookie: unknown, name: string): string | undefined {
  const list = Array.isArray(setCookie)
    ? setCookie
    : typeof setCookie === "string"
      ? [setCookie]
      : [];
  const entry = list.find((item): item is string => typeof item === "string" && item.startsWith(`${name}=`));
  return entry?.split(";")[0];
}

describe("account security flows", () => {
  afterAll(async () => {
    vi.restoreAllMocks();
    if (organizationId) {
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
    if (googleOrgId) {
      await prisma.organization.deleteMany({ where: { id: googleOrgId } });
    }
    if (googleEmail) {
      await prisma.user.deleteMany({ where: { email: googleEmail } });
    }
    await prisma.user.deleteMany({ where: { email } });
    await prisma.$disconnect();
  });

  it("registers and issues a single-use email verification token", async () => {
    const response = await request(app).post("/api/v1/auth/register").send({
      name: "Account Admin",
      email,
      password,
      organizationName: orgName,
      locale: "en",
    });
    expect(response.status).toBe(201);
    organizationId = response.body.data.organization.id as string;
    verificationToken = response.body.data.devEmailVerificationToken as string;
    expect(verificationToken).toBeTruthy();
    expect(response.body.data.user.emailVerified).toBe(false);

    const verify = await request(app).post("/api/v1/auth/verify-email").send({ token: verificationToken });
    expect(verify.status).toBe(200);
    expect(verify.body.code).toBe("EMAIL_VERIFIED");

    const reused = await request(app).post("/api/v1/auth/verify-email").send({ token: verificationToken });
    expect(reused.status).toBe(400);
    expect(reused.body.code).toBe("EMAIL_VERIFICATION_TOKEN_INVALID");

    const user = await prisma.user.findUnique({ where: { email } });
    expect(user?.emailVerifiedAt).not.toBeNull();
  });

  it("resets password once and invalidates existing sessions", async () => {
    const login = await request(app).post("/api/v1/auth/login").send({ email, password });
    expect(login.status).toBe(200);
    const oldRefresh = cookieValue(login.headers["set-cookie"] as unknown, "refreshToken");
    expect(oldRefresh).toBeTruthy();

    const forgot = await request(app).post("/api/v1/auth/forgot-password").send({ email });
    expect(forgot.status).toBe(200);
    const resetToken = forgot.body.data.devToken as string;
    expect(resetToken).toBeTruthy();

    const reset = await request(app).post("/api/v1/auth/reset-password").send({
      token: resetToken,
      password: newPassword,
    });
    expect(reset.status).toBe(200);
    expect(reset.body.code).toBe("PASSWORD_RESET");

    const replay = await request(app).post("/api/v1/auth/reset-password").send({
      token: resetToken,
      password: "AnotherPass789",
    });
    expect(replay.status).toBe(400);
    expect(replay.body.code).toBe("PASSWORD_RESET_TOKEN_INVALID");

    const oldSession = await request(app).post("/api/v1/auth/refresh").set("Cookie", String(oldRefresh)).send({});
    expect(oldSession.status).toBe(401);

    const oldPasswordLogin = await request(app).post("/api/v1/auth/login").send({ email, password });
    expect(oldPasswordLogin.status).toBe(401);

    const newPasswordLogin = await request(app).post("/api/v1/auth/login").send({ email, password: newPassword });
    expect(newPasswordLogin.status).toBe(200);
  });

  it("lists active sessions and revokes a session family", async () => {
    const agent = request.agent(app);
    const login = await agent.post("/api/v1/auth/login").send({ email, password: newPassword });
    expect(login.status).toBe(200);
    const accessToken = login.body.data.accessToken as string;
    const refreshCookie = cookieValue(login.headers["set-cookie"] as unknown, "refreshToken") as string;

    const other = await request(app).post("/api/v1/auth/login").send({ email, password: newPassword });
    expect(other.status).toBe(200);
    const otherAccessToken = other.body.data.accessToken as string;

    const list = await request(app)
      .get("/api/v1/auth/sessions")
      .set("Authorization", `Bearer ${accessToken}`)
      .set("Cookie", refreshCookie);
    expect(list.status).toBe(200);
    const sessions = list.body.data as Array<{ id: string; current: boolean }>;
    expect(sessions.length).toBeGreaterThanOrEqual(2);
    expect(sessions.some((session) => session.current)).toBe(true);

    const target = sessions.find((session) => !session.current);
    expect(target).toBeTruthy();
    const revoke = await request(app)
      .delete(`/api/v1/auth/sessions/${target?.id}`)
      .set("Authorization", `Bearer ${accessToken}`);
    expect(revoke.status).toBe(200);

    const revokedUse = await request(app).post("/api/v1/auth/refresh").send({});
    expect(revokedUse.status).toBe(401);

    const otherRefreshCookie = cookieValue(other.headers["set-cookie"] as unknown, "refreshToken");
    const otherStillValid = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${otherAccessToken}`);
    expect(otherStillValid.status).toBe(200);
    expect(otherRefreshCookie).toBeTruthy();

    const secondRevoke = await request(app)
      .delete(`/api/v1/auth/sessions/${target?.id}`)
      .set("Authorization", `Bearer ${otherAccessToken}`);
    expect(secondRevoke.status).toBe(404);
  });

  it("validates Google OAuth state cookie and consumes the nonce once", async () => {
    const start = await request(app).get("/api/v1/auth/google?mode=json&redirect=/dashboard");
    expect(start.status).toBe(200);
    const authorizationUrl = start.body.data.authorizationUrl as string;
    expect(authorizationUrl).toContain("accounts.google.com");
    const state = new URL(authorizationUrl).searchParams.get("state") as string;
    const stateCookie = cookieValue(start.headers["set-cookie"] as unknown, "oauthState");
    expect(stateCookie).toBeTruthy();

    const mismatch = await request(app)
      .post("/api/v1/auth/google/callback")
      .set("Cookie", String(stateCookie))
      .send({ code: "fake-code", state: "mismatched-state-value" });
    expect(mismatch.status).toBe(400);
    expect(mismatch.body.code).toBe("OAUTH_STATE_INVALID");

    const googleSub = `google-sub-${unique}`;
    const createdGoogleEmail = `google-${unique}@example.test`;
    googleEmail = createdGoogleEmail;
    vi.spyOn(googleOAuthClient, "exchangeCode").mockResolvedValue("mock-access-token");
    vi.spyOn(googleOAuthClient, "getUserInfo").mockResolvedValue({
      sub: googleSub,
      email: createdGoogleEmail,
      emailVerified: true,
      name: "Google User",
      picture: null,
    });

    const success = await request(app)
      .post("/api/v1/auth/google/callback")
      .set("Cookie", String(stateCookie))
      .send({ code: "fake-code", state });
    expect(success.status).toBe(200);
    expect(success.body.data.isNewUser).toBe(true);
    expect(success.body.data.user.email).toBe(createdGoogleEmail);
    expect(success.body.data.organization).toBeTruthy();

    googleOrgId = success.body.data.organization.id as string;
    await prisma.organization.deleteMany({ where: { id: googleOrgId } });
    googleOrgId = null;

    const replay = await request(app)
      .post("/api/v1/auth/google/callback")
      .set("Cookie", String(stateCookie))
      .send({ code: "fake-code", state });
    expect(replay.status).toBe(400);
    expect(replay.body.code).toBe("OAUTH_STATE_EXPIRED");
  });

  it("rejects Google accounts with unverified email", async () => {
    const start = await request(app).get("/api/v1/auth/google?mode=json");
    expect(start.status).toBe(200);
    const state = new URL(start.body.data.authorizationUrl as string).searchParams.get("state") as string;
    const stateCookie = cookieValue(start.headers["set-cookie"] as unknown, "oauthState");

    vi.spyOn(googleOAuthClient, "exchangeCode").mockResolvedValue("mock-access-token");
    vi.spyOn(googleOAuthClient, "getUserInfo").mockResolvedValue({
      sub: `google-unverified-${unique}`,
      email,
      emailVerified: false,
      name: "Unverified",
      picture: null,
    });

    const response = await request(app)
      .post("/api/v1/auth/google/callback")
      .set("Cookie", String(stateCookie))
      .send({ code: "fake-code", state });
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("GOOGLE_EMAIL_NOT_VERIFIED");
  });
});
