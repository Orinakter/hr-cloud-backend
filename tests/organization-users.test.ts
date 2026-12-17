import { randomBytes } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

const app = createApp();
const unique = `${Date.now()}-${randomBytes(4).toString("hex")}`;
const password = "StrongPass123";
const adminA = { name: "Admin A", email: `admin-a-${unique}@example.test`, organizationName: `Org A ${unique}` };
const adminB = { name: "Admin B", email: `admin-b-${unique}@example.test`, organizationName: `Org B ${unique}` };
const employeeEmail = `employee-${unique}@example.test`;
const organizationIds: string[] = [];
let adminAToken = "";
let adminBToken = "";
let adminAId = "";
let adminBId = "";
let employeeId = "";

function cookieValue(setCookie: unknown, name: string): string | undefined {
  const list = Array.isArray(setCookie)
    ? setCookie
    : typeof setCookie === "string"
      ? [setCookie]
      : [];
  const entry = list.find((item): item is string => typeof item === "string" && item.startsWith(`${name}=`));
  return entry?.split(";")[0];
}

describe("organization settings, users and localization", () => {
  afterAll(async () => {
    if (organizationIds.length > 0) {
      await prisma.organization.deleteMany({ where: { id: { in: organizationIds } } });
    }
    await prisma.user.deleteMany({
      where: { email: { in: [adminA.email, adminB.email, employeeEmail] } },
    });
    await prisma.$disconnect();
  });

  it("registers two organizations for tenant isolation tests", async () => {
    const responseA = await request(app).post("/api/v1/auth/register").send({ ...adminA, password, locale: "en" });
    expect(responseA.status).toBe(201);
    adminAToken = responseA.body.data.accessToken as string;
    adminAId = responseA.body.data.user.id as string;
    organizationIds.push(responseA.body.data.organization.id as string);

    const responseB = await request(app).post("/api/v1/auth/register").send({ ...adminB, password, locale: "en" });
    expect(responseB.status).toBe(201);
    adminBToken = responseB.body.data.accessToken as string;
    adminBId = responseB.body.data.user.id as string;
    organizationIds.push(responseB.body.data.organization.id as string);
  });

  it("reads and updates organization profile and settings", async () => {
    const profile = await request(app)
      .get("/api/v1/organization")
      .set("Authorization", `Bearer ${adminAToken}`);
    expect(profile.status).toBe(200);
    expect(profile.body.data.name).toBe(adminA.organizationName);
    expect(profile.body.data.settings.currency).toBe("USD");
    expect(profile.body.data.subscription.plan.code).toBe("FREE");

    const updated = await request(app)
      .patch("/api/v1/organization")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ phone: "+1-555-0100", website: "https://example.test", address: "123 Main St", email: "HR@Example.test" });
    expect(updated.status).toBe(200);
    expect(updated.body.data.phone).toBe("+1-555-0100");
    expect(updated.body.data.email).toBe("hr@example.test");
    expect(updated.body.data.website).toBe("https://example.test");

    const emptyUpdate = await request(app)
      .patch("/api/v1/organization")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({});
    expect(emptyUpdate.status).toBe(400);
    expect(emptyUpdate.body.code).toBe("VALIDATION_ERROR");

    const settings = await request(app)
      .patch("/api/v1/organization/settings")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({
        currency: "bdt",
        timezone: "Asia/Dhaka",
        locale: "bn",
        dateFormat: "DD/MM/YYYY",
        weekStartDay: 0,
        fiscalYearStartMonth: 7,
        workingDays: [5, 1, 2, 3, 4],
      });
    expect(settings.status).toBe(200);
    expect(settings.body.data.currency).toBe("BDT");
    expect(settings.body.data.timezone).toBe("Asia/Dhaka");
    expect(settings.body.data.workingDays).toEqual([1, 2, 3, 4, 5]);

    const duplicateDays = await request(app)
      .patch("/api/v1/organization/settings")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ workingDays: [1, 1, 2] });
    expect(duplicateDays.status).toBe(400);

    const badTimezone = await request(app)
      .patch("/api/v1/organization/settings")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ timezone: "Not/A_Timezone" });
    expect(badTimezone.status).toBe(400);

    const reloaded = await request(app)
      .get("/api/v1/organization/settings")
      .set("Authorization", `Bearer ${adminAToken}`);
    expect(reloaded.body.data.currency).toBe("BDT");
    expect(reloaded.body.data.locale).toBe("bn");
  });

  it("invites a user, lists/filters users and enforces tenant isolation", async () => {
    const invite = await request(app)
      .post("/api/v1/users/invite")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ name: "Invited Employee", email: employeeEmail, role: "EMPLOYEE" });
    expect(invite.status).toBe(201);
    expect(invite.body.data.user.role).toBe("EMPLOYEE");
    expect(invite.body.data.devToken).toBeTruthy();
    employeeId = invite.body.data.user.id as string;

    const employeeResetToken = invite.body.data.devToken as string;
    const setPassword = await request(app).post("/api/v1/auth/reset-password").send({
      token: employeeResetToken,
      password,
    });
    expect(setPassword.status).toBe(200);

    const duplicateInvite = await request(app)
      .post("/api/v1/users/invite")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ name: "Duplicate", email: employeeEmail, role: "EMPLOYEE" });
    expect(duplicateInvite.status).toBe(409);
    expect(duplicateInvite.body.code).toBe("USER_EMAIL_TAKEN");

    const list = await request(app)
      .get("/api/v1/users?page=1&limit=10&search=employee&role=EMPLOYEE&sortBy=name&sortOrder=asc")
      .set("Authorization", `Bearer ${adminAToken}`);
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBe(1);
    expect(list.body.data[0].email).toBe(employeeEmail);

    const denied = await request(app)
      .get("/api/v1/users")
      .set("Authorization", `Bearer ${adminBToken}`);
    expect(denied.status).toBe(200);
    expect(denied.body.meta.total).toBe(1);

    const crossTenantRead = await request(app)
      .get(`/api/v1/users/${adminAId}`)
      .set("Authorization", `Bearer ${adminBToken}`);
    expect(crossTenantRead.status).toBe(404);
    expect(crossTenantRead.body.code).toBe("USER_NOT_FOUND");

    const crossTenantUpdate = await request(app)
      .patch(`/api/v1/users/${adminAId}`)
      .set("Authorization", `Bearer ${adminBToken}`)
      .send({ role: "EMPLOYEE" });
    expect(crossTenantUpdate.status).toBe(404);

    const crossTenantOrg = await request(app)
      .patch("/api/v1/organization")
      .set("Authorization", `Bearer ${adminBToken}`)
      .send({ name: "Attempted Hijack" });
    expect(crossTenantOrg.status).toBe(200);
    const orgA = await prisma.organization.findUnique({ where: { id: organizationIds[0] } });
    expect(orgA?.name).toBe(adminA.organizationName);
  });

  it("blocks self-deactivation and self role change, and revokes sessions on deactivation", async () => {
    const selfDeactivate = await request(app)
      .patch(`/api/v1/users/${adminAId}`)
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ isActive: false });
    expect(selfDeactivate.status).toBe(409);
    expect(selfDeactivate.body.code).toBe("USER_SELF_MODIFICATION");

    const selfRole = await request(app)
      .patch(`/api/v1/users/${adminAId}`)
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ role: "EMPLOYEE" });
    expect(selfRole.status).toBe(409);

    const employeeAgent = request.agent(app);
    const employeeLogin = await employeeAgent.post("/api/v1/auth/login").send({ email: employeeEmail, password });
    expect(employeeLogin.status).toBe(200);
    const employeeRefresh = cookieValue(employeeLogin.headers["set-cookie"] as unknown, "refreshToken");
    expect(employeeRefresh).toBeTruthy();

    const deactivate = await request(app)
      .delete(`/api/v1/users/${employeeId}`)
      .set("Authorization", `Bearer ${adminAToken}`);
    expect(deactivate.status).toBe(200);
    expect(deactivate.body.data.isActive).toBe(false);

    const revokedRefresh = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", String(employeeRefresh))
      .send({});
    expect(revokedRefresh.status).toBe(401);

    const reactivate = await request(app)
      .patch(`/api/v1/users/${employeeId}`)
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ isActive: true, role: "DEPARTMENT_MANAGER" });
    expect(reactivate.status).toBe(200);
    expect(reactivate.body.data.isActive).toBe(true);
    expect(reactivate.body.data.role).toBe("DEPARTMENT_MANAGER");

    const adminBGetUser = await request(app)
      .get(`/api/v1/users/${adminBId}`)
      .set("Authorization", `Bearer ${adminBToken}`);
    expect(adminBGetUser.status).toBe(200);
  });

  it("persists user locale and localizes authorization and not-found errors", async () => {
    const employeeLogin = await request(app).post("/api/v1/auth/login").send({ email: employeeEmail, password });
    expect(employeeLogin.status).toBe(200);
    const employeeToken = employeeLogin.body.data.accessToken as string;

    const setLocale = await request(app)
      .patch("/api/v1/users/me/locale")
      .set("Authorization", `Bearer ${employeeToken}`)
      .send({ locale: "hi" });
    expect(setLocale.status).toBe(200);
    expect(setLocale.body.data.locale).toBe("hi");

    const persisted = await prisma.user.findUnique({ where: { id: employeeId } });
    expect(persisted?.locale).toBe("hi");

    const forbidden = await request(app)
      .get("/api/v1/users")
      .set("Authorization", `Bearer ${employeeToken}`);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.code).toBe("FORBIDDEN");
    expect(forbidden.body.message).toBe("आपको यह कार्य करने की अनुमति नहीं है");

    const settingsForbidden = await request(app)
      .patch("/api/v1/organization/settings")
      .set("Authorization", `Bearer ${employeeToken}`)
      .send({ currency: "USD" });
    expect(settingsForbidden.status).toBe(403);

    const invalidLocale = await request(app)
      .patch("/api/v1/users/me/locale")
      .set("Authorization", `Bearer ${employeeToken}`)
      .send({ locale: "fr" });
    expect(invalidLocale.status).toBe(400);

    const adminLocale = await request(app)
      .patch("/api/v1/users/me/locale")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ locale: "bn" });
    expect(adminLocale.status).toBe(200);

    const notFoundBengali = await request(app)
      .get(`/api/v1/users/${adminBId}`)
      .set("Authorization", `Bearer ${adminAToken}`);
    expect(notFoundBengali.status).toBe(404);
    expect(notFoundBengali.body.code).toBe("USER_NOT_FOUND");
    expect(notFoundBengali.body.message).toBe("ব্যবহারকারী পাওয়া যায়নি");

    const localizedRouteNotFound = await request(app)
      .get("/api/v1/does-not-exist")
      .set("x-locale", "bn");
    expect(localizedRouteNotFound.status).toBe(404);
    expect(localizedRouteNotFound.body.message).toBe("অনুরোধ করা রুটটি পাওয়া যায়নি");
  });
});
