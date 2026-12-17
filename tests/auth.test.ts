import { randomBytes } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { PERMISSIONS, getPermissionsForRole, hasPermission } from "../src/config/permissions.js";
import { prisma } from "../src/lib/prisma.js";

const app = createApp();
const unique = `${Date.now()}-${randomBytes(4).toString("hex")}`;
const email = `admin-${unique}@example.test`;
const password = "StrongPass123";
const orgName = `Test Org ${unique}`;
let organizationId: string | null = null;

function cookieEntry(setCookie: unknown, name: string): string | undefined {
  const list = Array.isArray(setCookie)
    ? setCookie
    : typeof setCookie === "string"
      ? [setCookie]
      : [];
  return list.find((item): item is string => typeof item === "string" && item.startsWith(`${name}=`));
}

function cookieValue(setCookie: unknown, name: string): string | undefined {
  return cookieEntry(setCookie, name)?.split(";")[0];
}

describe("permission matrix", () => {
  it("restricts sensitive permissions by role", () => {
    expect(hasPermission("EMPLOYEE", PERMISSIONS.USER_MANAGE)).toBe(false);
    expect(hasPermission("EMPLOYEE", PERMISSIONS.EMPLOYEE_MANAGE)).toBe(false);
    expect(hasPermission("DEPARTMENT_MANAGER", PERMISSIONS.PAYROLL_MANAGE)).toBe(false);
    expect(hasPermission("HR_MANAGER", PERMISSIONS.PAYROLL_MANAGE)).toBe(true);
    expect(hasPermission("COMPANY_ADMIN", PERMISSIONS.BILLING_MANAGE)).toBe(true);
    expect(hasPermission("COMPANY_ADMIN", PERMISSIONS.PLATFORM_MANAGE)).toBe(false);
    expect(getPermissionsForRole("PLATFORM_OWNER")).toEqual([PERMISSIONS.PLATFORM_MANAGE]);
  });
});

describe("authentication flow", () => {
  afterAll(async () => {
    if (organizationId) {
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
    await prisma.user.deleteMany({ where: { email } });
    await prisma.$disconnect();
  });

  it("registers an organization with free plan, settings and default leave types", async () => {
    const response = await request(app).post("/api/v1/auth/register").send({
      name: "Admin User",
      email,
      password,
      organizationName: orgName,
      locale: "en",
    });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data.user.email).toBe(email);
    expect(response.body.data.user.role).toBe("COMPANY_ADMIN");
    expect(response.body.data.user.organizationId).toBeTruthy();
    expect(response.body.data.organization.slug).toMatch(/^test-org-/);
    expect(response.body.data.accessToken).toBeTruthy();
    organizationId = response.body.data.organization.id as string;

    const setCookie = response.headers["set-cookie"] as unknown;
    expect(cookieValue(setCookie, "refreshToken")).toBeTruthy();
    expect(cookieValue(setCookie, "accessToken")).toBeTruthy();
    const refreshCookieEntry = String(cookieEntry(setCookie, "refreshToken"));
    expect(refreshCookieEntry.toLowerCase()).toContain("httponly");
    expect(refreshCookieEntry.toLowerCase()).toContain("samesite=lax");

    const subscription = await prisma.subscription.findUnique({
      where: { organizationId },
      include: { plan: true },
    });
    expect(subscription?.plan.code).toBe("FREE");
    expect(subscription?.status).toBe("ACTIVE");

    const leaveTypes = await prisma.leaveType.count({ where: { organizationId } });
    expect(leaveTypes).toBe(4);
  });

  it("rejects duplicate registration", async () => {
    const response = await request(app).post("/api/v1/auth/register").send({
      name: "Duplicate",
      email,
      password,
      organizationName: "Another Org",
    });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe("EMAIL_ALREADY_REGISTERED");
  });

  it("returns current user with Bearer token and denies unauthenticated access", async () => {
    const login = await request(app).post("/api/v1/auth/login").send({ email, password });
    expect(login.status).toBe(200);
    const accessToken = login.body.data.accessToken as string;

    const me = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe(email);
    expect(me.body.data.permissions).toContain(PERMISSIONS.USER_MANAGE);
    expect(me.body.data.organization.name).toBe(orgName);

    const unauthorized = await request(app).get("/api/v1/auth/me");
    expect(unauthorized.status).toBe(401);
    expect(unauthorized.body.code).toBe("AUTH_REQUIRED");
  });

  it("rejects invalid credentials and wrong passwords", async () => {
    const wrong = await request(app).post("/api/v1/auth/login").send({ email, password: "WrongPass123" });
    expect(wrong.status).toBe(401);
    expect(wrong.body.code).toBe("AUTH_INVALID_CREDENTIALS");

    const unknown = await request(app).post("/api/v1/auth/login").send({
      email: `nobody-${unique}@example.test`,
      password,
    });
    expect(unknown.status).toBe(401);
    expect(unknown.body.code).toBe("AUTH_INVALID_CREDENTIALS");
  });

  it("rotates refresh tokens and revokes the family on replay", async () => {
    const agent = request.agent(app);
    const login = await agent.post("/api/v1/auth/login").send({ email, password });
    expect(login.status).toBe(200);
    const oldRefreshCookie = cookieValue(login.headers["set-cookie"] as unknown, "refreshToken");
    expect(oldRefreshCookie).toBeTruthy();

    const refreshed = await agent.post("/api/v1/auth/refresh").send({});
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.accessToken).toBeTruthy();
    const newRefreshCookie = cookieValue(refreshed.headers["set-cookie"] as unknown, "refreshToken");
    expect(newRefreshCookie).toBeTruthy();
    expect(newRefreshCookie).not.toBe(oldRefreshCookie);

    const replay = await request(app).post("/api/v1/auth/refresh").set("Cookie", String(oldRefreshCookie)).send({});
    expect(replay.status).toBe(401);
    expect(replay.body.code).toBe("AUTH_REFRESH_REUSED");

    const afterRevoke = await request(app).post("/api/v1/auth/refresh").set("Cookie", String(newRefreshCookie)).send({});
    expect(afterRevoke.status).toBe(401);
    expect(afterRevoke.body.code).toBe("AUTH_REFRESH_REUSED");
  });

  it("logs out and invalidates the refresh session", async () => {
    const agent = request.agent(app);
    const login = await agent.post("/api/v1/auth/login").send({ email, password });
    expect(login.status).toBe(200);
    const refreshCookie = cookieValue(login.headers["set-cookie"] as unknown, "refreshToken");
    expect(refreshCookie).toBeTruthy();

    const logout = await agent.post("/api/v1/auth/logout").send({});
    expect(logout.status).toBe(200);
    expect(logout.body.data.loggedOut).toBe(true);

    const refresh = await request(app).post("/api/v1/auth/refresh").set("Cookie", String(refreshCookie)).send({});
    expect(refresh.status).toBe(401);
  });
});
