import { randomBytes } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { AppError } from "../src/lib/errors.js";
import { hashPassword } from "../src/lib/password.js";
import { prisma } from "../src/lib/prisma.js";
import { requireFeature } from "../src/middleware/requireFeature.js";
import { getEntitlements, hasFeature } from "../src/modules/subscriptions/entitlements.service.js";
import { assertEmployeeLimit, assertStorageLimit } from "../src/modules/subscriptions/plan-limits.service.js";

const app = createApp();
const unique = `${Date.now()}-${randomBytes(4).toString("hex")}`;
const password = "StrongPass123";
const platformEmail = `platform-${unique}@example.test`;
const adminEmail = `sub-admin-${unique}@example.test`;
const orgName = `Sub Org ${unique}`;
const tempPlanCode = `T${Date.now().toString(36).toUpperCase()}`;
let organizationId = "";
let adminToken = "";
let platformToken = "";
let createdPlanId = "";
const createdPriceIds: string[] = [];

function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

describe("subscriptions, plans, entitlements and limits", () => {
  afterAll(async () => {
    if (organizationId) {
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
    await prisma.plan.deleteMany({ where: { code: tempPlanCode } });
    await prisma.user.deleteMany({ where: { email: { in: [platformEmail, adminEmail] } } });
    await prisma.$disconnect();
  });

  it("creates a platform owner and an organization admin", async () => {
    const passwordHash = await hashPassword(password);
    await prisma.user.create({
      data: {
        email: platformEmail,
        name: "Platform Owner Test",
        passwordHash,
        role: "PLATFORM_OWNER",
        organizationId: null,
        emailVerifiedAt: new Date(),
      },
    });
    const platformLogin = await request(app).post("/api/v1/auth/login").send({ email: platformEmail, password });
    expect(platformLogin.status).toBe(200);
    platformToken = platformLogin.body.data.accessToken as string;

    const register = await request(app).post("/api/v1/auth/register").send({
      name: "Sub Admin",
      email: adminEmail,
      password,
      organizationName: orgName,
    });
    expect(register.status).toBe(201);
    adminToken = register.body.data.accessToken as string;
    organizationId = register.body.data.organization.id as string;
  });

  it("lists public plans without exposing Stripe price IDs", async () => {
    const list = await request(app).get("/api/v1/plans");
    expect(list.status).toBe(200);
    const codes = (list.body.data as Array<{ code: string }>).map((plan) => plan.code);
    expect(codes).toEqual(expect.arrayContaining(["FREE", "STARTER", "GROWTH", "BUSINESS", "ENTERPRISE"]));
    const serialized = JSON.stringify(list.body.data);
    expect(serialized).not.toContain("stripePriceId");

    const growth = await request(app).get("/api/v1/plans/GROWTH");
    expect(growth.status).toBe(200);
    expect(growth.body.data.features).toContain("payroll");
    expect(growth.body.data.prices.some((price: { currency: string; billingCycle: string }) => price.currency === "USD" && price.billingCycle === "MONTHLY")).toBe(true);

    const missing = await request(app).get("/api/v1/plans/NOPE");
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe("PLAN_NOT_FOUND");
  });

  it("resolves the free plan by default and returns usage limits", async () => {
    const overview = await request(app).get("/api/v1/subscription").set(bearer(adminToken));
    expect(overview.status).toBe(200);
    expect(overview.body.data.plan.code).toBe("FREE");
    expect(overview.body.data.fallbackToFree).toBe(false);
    expect(overview.body.data.limits).toEqual({ maxEmployees: 5, maxStorageMb: 100, maxAdminSeats: 1 });
    expect(overview.body.data.features).toContain("core_hr");
    expect(overview.body.data.features).not.toContain("payroll");
    expect(overview.body.data.usage.adminSeats.current).toBe(1);
    expect(overview.body.data.usage.employees.current).toBe(0);

    const entitlements = await getEntitlements(organizationId);
    expect(hasFeature(entitlements, "payroll")).toBe(false);
  });

  it("protects platform plan endpoints with platform owner RBAC", async () => {
    const denied = await request(app).get("/api/v1/platform/plans").set(bearer(adminToken));
    expect(denied.status).toBe(403);

    const allowed = await request(app).get("/api/v1/platform/plans").set(bearer(platformToken));
    expect(allowed.status).toBe(200);
    expect((allowed.body.data as Array<{ code: string }>).some((plan) => plan.code === "FREE")).toBe(true);
    expect(allowed.body.data[0]).toHaveProperty("isActive");
  });

  it("allows platform owner to create, update and delete plans and prices", async () => {
    const created = await request(app)
      .post("/api/v1/platform/plans")
      .set(bearer(platformToken))
      .send({
        code: tempPlanCode,
        name: "Temporary Plan",
        description: "Plan for tests",
        maxEmployees: 12,
        maxStorageMb: 512,
        maxAdminSeats: 3,
        features: ["core_hr", "leave"],
        prices: [{ billingCycle: "MONTHLY", currency: "usd", amountCents: 1234 }],
      });
    expect(created.status).toBe(201);
    createdPlanId = created.body.data.id as string;
    expect(created.body.data.code).toBe(tempPlanCode);
    expect(created.body.data.prices).toHaveLength(1);
    createdPriceIds.push(created.body.data.prices[0].id as string);

    const duplicateCode = await request(app)
      .post("/api/v1/platform/plans")
      .set(bearer(platformToken))
      .send({ code: tempPlanCode, name: "Duplicate Plan" });
    expect(duplicateCode.status).toBe(409);
    expect(duplicateCode.body.code).toBe("PLAN_CODE_TAKEN");

    const yearly = await request(app)
      .post(`/api/v1/platform/plans/${createdPlanId}/prices`)
      .set(bearer(platformToken))
      .send({ billingCycle: "YEARLY", currency: "USD", amountCents: 12340, stripePriceId: `price_test_${unique}` });
    expect(yearly.status).toBe(201);
    createdPriceIds.push(yearly.body.data.id as string);

    const duplicatePrice = await request(app)
      .post(`/api/v1/platform/plans/${createdPlanId}/prices`)
      .set(bearer(platformToken))
      .send({ billingCycle: "MONTHLY", currency: "USD", amountCents: 1234 });
    expect(duplicatePrice.status).toBe(409);
    expect(duplicatePrice.body.code).toBe("PRICE_ALREADY_EXISTS");

    const updatedPrice = await request(app)
      .patch(`/api/v1/platform/prices/${yearly.body.data.id}`)
      .set(bearer(platformToken))
      .send({ amountCents: 12000, isActive: true });
    expect(updatedPrice.status).toBe(200);
    expect(updatedPrice.body.data.amountCents).toBe(12000);

    const updatedPlan = await request(app)
      .patch(`/api/v1/platform/plans/${createdPlanId}`)
      .set(bearer(platformToken))
      .send({ name: "Temporary Plan Updated", features: ["core_hr", "leave", "payroll"] });
    expect(updatedPlan.status).toBe(200);
    expect(updatedPlan.body.data.name).toBe("Temporary Plan Updated");
    expect(updatedPlan.body.data.features).toContain("payroll");

    const deletePrice = await request(app)
      .delete(`/api/v1/platform/prices/${createdPriceIds[0]}`)
      .set(bearer(platformToken));
    expect(deletePrice.status).toBe(200);

    const freePlan = await prisma.plan.findUniqueOrThrow({ where: { code: "FREE" } });
    const blockedDelete = await request(app)
      .delete(`/api/v1/platform/plans/${freePlan.id}`)
      .set(bearer(platformToken));
    expect(blockedDelete.status).toBe(409);
    expect(blockedDelete.body.code).toBe("PLAN_IN_USE");

    const deletePlan = await request(app)
      .delete(`/api/v1/platform/plans/${createdPlanId}`)
      .set(bearer(platformToken));
    expect(deletePlan.status).toBe(200);
    createdPlanId = "";
  });

  it("enforces admin seat limits and upgrades via platform subscription assignment", async () => {
    const blockedInvite = await request(app)
      .post("/api/v1/users/invite")
      .set(bearer(adminToken))
      .send({ name: "Second Admin", email: `second-admin-${unique}@example.test`, role: "COMPANY_ADMIN" });
    expect(blockedInvite.status).toBe(403);
    expect(blockedInvite.body.code).toBe("PLAN_LIMIT_REACHED");
    expect(blockedInvite.body.errors.limitType).toBe("ADMIN_SEATS");

    const assigned = await request(app)
      .patch(`/api/v1/platform/organizations/${organizationId}/subscription`)
      .set(bearer(platformToken))
      .send({
        planCode: "GROWTH",
        status: "ACTIVE",
        billingCycle: "MONTHLY",
        currentPeriodStart: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
        currentPeriodEnd: new Date(Date.now() + 25 * 24 * 60 * 60 * 1000).toISOString(),
      });
    expect(assigned.status).toBe(200);
    expect(assigned.body.data.plan.code).toBe("GROWTH");
    expect(assigned.body.data.features).toContain("payroll");
    expect(assigned.body.data.limits.maxAdminSeats).toBe(5);

    const secondAdminEmail = `second-admin-${unique}@example.test`;
    const allowedInvite = await request(app)
      .post("/api/v1/users/invite")
      .set(bearer(adminToken))
      .send({ name: "Second Admin", email: secondAdminEmail, role: "COMPANY_ADMIN" });
    expect(allowedInvite.status).toBe(201);

    const growthEntitlements = await getEntitlements(organizationId);
    expect(hasFeature(growthEntitlements, "payroll")).toBe(true);
    expect(growthEntitlements.reason).toBe("ACTIVE_SUBSCRIPTION");

    const platformList = await request(app)
      .get(`/api/v1/platform/subscriptions?planCode=GROWTH&status=ACTIVE&limit=50`)
      .set(bearer(platformToken));
    expect(platformList.status).toBe(200);
    expect(platformList.body.data.some((item: { organization: { id: string } }) => item.organization.id === organizationId)).toBe(true);
  });

  it("falls back to free after grace expiry, cancellation or expired trial", async () => {
    const day = 24 * 60 * 60 * 1000;
    const assign = (body: Record<string, unknown>) =>
      request(app)
        .patch(`/api/v1/platform/organizations/${organizationId}/subscription`)
        .set(bearer(platformToken))
        .send({ planCode: "GROWTH", ...body });

    const pastDueGrace = await assign({
      status: "PAST_DUE",
      currentPeriodEnd: new Date(Date.now() - 2 * day).toISOString(),
    });
    expect(pastDueGrace.status).toBe(200);
    expect(pastDueGrace.body.data.plan.code).toBe("GROWTH");
    expect(pastDueGrace.body.data.reason).toBe("PAST_DUE_GRACE");

    const pastDueExpired = await assign({
      status: "PAST_DUE",
      currentPeriodEnd: new Date(Date.now() - 10 * day).toISOString(),
    });
    expect(pastDueExpired.body.data.plan.code).toBe("FREE");
    expect(pastDueExpired.body.data.fallbackToFree).toBe(true);
    expect(pastDueExpired.body.data.reason).toBe("FALLBACK_FREE");

    const canceled = await assign({ status: "CANCELED" });
    expect(canceled.body.data.plan.code).toBe("FREE");
    expect(canceled.body.data.fallbackToFree).toBe(true);

    const trialing = await assign({
      status: "TRIALING",
      trialEndsAt: new Date(Date.now() + 3 * day).toISOString(),
    });
    expect(trialing.body.data.plan.code).toBe("GROWTH");
    expect(trialing.body.data.reason).toBe("TRIALING");

    const trialExpired = await assign({
      status: "TRIALING",
      trialEndsAt: new Date(Date.now() - day).toISOString(),
    });
    expect(trialExpired.body.data.plan.code).toBe("FREE");
    expect(trialExpired.body.data.fallbackToFree).toBe(true);

    const freeEntitlements = await getEntitlements(organizationId);
    const next = () => undefined;
    const handler = requireFeature("payroll");
    const fakeReq = {
      auth: {
        userId: "test",
        organizationId,
        role: "COMPANY_ADMIN",
        email: adminEmail,
        name: "Sub Admin",
        locale: "en",
        permissions: [],
        employeeId: null,
        departmentId: null,
      },
    };
    const rejection = Promise.resolve(
      handler(fakeReq as never, {} as never, next),
    );
    await expect(rejection).rejects.toMatchObject({ statusCode: 403, code: "FEATURE_NOT_AVAILABLE" });
    expect(hasFeature(freeEntitlements, "payroll")).toBe(false);
  });

  it("enforces employee and storage limits from the effective plan", async () => {
    await prisma.employee.createMany({
      data: Array.from({ length: 5 }, (_, index) => ({
        organizationId,
        employeeCode: `EMP-${unique}-${index}`,
        firstName: "Limit",
        lastName: `User${index}`,
        dateOfJoining: new Date("2024-01-01T00:00:00.000Z"),
      })),
    });

    await expect(assertEmployeeLimit(prisma, organizationId)).rejects.toMatchObject({
      code: "PLAN_LIMIT_REACHED",
      statusCode: 403,
    });
    await expect(assertStorageLimit(prisma, organizationId, 100 * 1024 * 1024 + 1)).rejects.toMatchObject({
      code: "PLAN_LIMIT_REACHED",
      statusCode: 403,
    });
    await expect(assertStorageLimit(prisma, organizationId, 1024)).resolves.toBeUndefined();
    await expect(assertEmployeeLimit(prisma, organizationId)).rejects.toBeInstanceOf(AppError);
  });
});
