import { randomBytes } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
import { prisma } from "../src/lib/prisma.js";

const app = createApp();
const unique = `${Date.now()}-${randomBytes(4).toString("hex")}`;
const password = "StrongPass123";
const adminEmail = `payroll-admin-${unique}@example.test`;
const employeeOneEmail = `payroll-emp1-${unique}@example.test`;
const employeeTwoEmail = `payroll-emp2-${unique}@example.test`;

let organizationId = "";
let adminToken = "";
let employeeOneToken = "";
let employeeTwoToken = "";
let departmentId = "";
let employeeOneId = "";
let employeeTwoId = "";
let employeeThreeId = "";
let hraComponentId = "";
let bonusComponentId = "";
let healthComponentId = "";
let taxComponentId = "";
let runOneId = "";
let runTwoId = "";
let employeeOnePayslipId = "";
let employeeTwoPayslipId = "";

function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

describe("payroll components, salaries, runs, payslips and summaries", () => {
  afterAll(async () => {
    if (organizationId) {
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
    await prisma.user.deleteMany({
      where: { email: { in: [adminEmail, employeeOneEmail, employeeTwoEmail] } },
    });
    await prisma.$disconnect();
  });

  it("gates payroll by plan and manages salary components", async () => {
    const register = await request(app).post("/api/v1/auth/register").send({
      name: "Payroll Admin",
      email: adminEmail,
      password,
      organizationName: `Payroll Org ${unique}`,
    });
    expect(register.status).toBe(201);
    adminToken = register.body.data.accessToken as string;
    organizationId = register.body.data.organization.id as string;

    const freeDenied = await request(app)
      .get("/api/v1/payroll/runs")
      .set(bearer(adminToken));
    expect(freeDenied.status).toBe(403);
    expect(freeDenied.body.code).toBe("FEATURE_NOT_AVAILABLE");

    const starterPlan = await prisma.plan.findUniqueOrThrow({ where: { code: "STARTER" } });
    await prisma.subscription.update({
      where: { organizationId },
      data: { planId: starterPlan.id },
    });
    const starterDenied = await request(app)
      .get("/api/v1/payroll/runs")
      .set(bearer(adminToken));
    expect(starterDenied.status).toBe(403);
    expect(starterDenied.body.code).toBe("FEATURE_NOT_AVAILABLE");

    const growthPlan = await prisma.plan.findUniqueOrThrow({ where: { code: "GROWTH" } });
    await prisma.subscription.update({
      where: { organizationId },
      data: { planId: growthPlan.id },
    });

    const passwordHash = await hashPassword(password);
    const employeeOneUser = await prisma.user.create({
      data: {
        email: employeeOneEmail,
        name: "Payroll Employee One",
        passwordHash,
        role: "EMPLOYEE",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });
    const employeeTwoUser = await prisma.user.create({
      data: {
        email: employeeTwoEmail,
        name: "Payroll Employee Two",
        passwordHash,
        role: "EMPLOYEE",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });
    employeeOneToken = (
      await signAccessToken({ userId: employeeOneUser.id, organizationId, role: "EMPLOYEE" })
    ).token;
    employeeTwoToken = (
      await signAccessToken({ userId: employeeTwoUser.id, organizationId, role: "EMPLOYEE" })
    ).token;

    const department = await prisma.department.create({
      data: { organizationId, name: "Finance" },
    });
    departmentId = department.id;
    const empOne = await prisma.employee.create({
      data: {
        organizationId,
        userId: employeeOneUser.id,
        employeeCode: "P001",
        firstName: "Payroll",
        lastName: "One",
        dateOfJoining: new Date("2024-01-01"),
        departmentId,
      },
    });
    employeeOneId = empOne.id;
    const empTwo = await prisma.employee.create({
      data: {
        organizationId,
        userId: employeeTwoUser.id,
        employeeCode: "P002",
        firstName: "Payroll",
        lastName: "Two",
        dateOfJoining: new Date("2024-01-01"),
        departmentId,
      },
    });
    employeeTwoId = empTwo.id;
    const empThree = await prisma.employee.create({
      data: {
        organizationId,
        employeeCode: "P003",
        firstName: "Payroll",
        lastName: "Three",
        dateOfJoining: new Date("2024-01-01"),
        departmentId,
        employmentStatus: "TERMINATED",
      },
    });
    employeeThreeId = empThree.id;

    const hra = await request(app)
      .post("/api/v1/payroll/components")
      .set(bearer(adminToken))
      .send({
        name: "House Rent Allowance",
        type: "EARNING",
        calculationType: "FIXED",
        fixedAmountCents: 50000,
      });
    expect(hra.status).toBe(201);
    hraComponentId = hra.body.data.id as string;
    expect(hra.body.data.percentage).toBeNull();

    const bonus = await request(app)
      .post("/api/v1/payroll/components")
      .set(bearer(adminToken))
      .send({
        name: "Performance Bonus",
        type: "EARNING",
        calculationType: "PERCENTAGE",
        percentage: 10,
      });
    expect(bonus.status).toBe(201);
    bonusComponentId = bonus.body.data.id as string;
    expect(bonus.body.data.fixedAmountCents).toBe(0);

    const health = await request(app)
      .post("/api/v1/payroll/components")
      .set(bearer(adminToken))
      .send({
        name: "Health Insurance",
        type: "DEDUCTION",
        calculationType: "FIXED",
        fixedAmountCents: 2000,
      });
    expect(health.status).toBe(201);
    healthComponentId = health.body.data.id as string;

    const tax = await request(app)
      .post("/api/v1/payroll/components")
      .set(bearer(adminToken))
      .send({
        name: "Income Tax",
        type: "DEDUCTION",
        calculationType: "PERCENTAGE",
        percentage: 5,
      });
    expect(tax.status).toBe(201);
    taxComponentId = tax.body.data.id as string;

    const duplicate = await request(app)
      .post("/api/v1/payroll/components")
      .set(bearer(adminToken))
      .send({
        name: "House Rent Allowance",
        type: "EARNING",
        calculationType: "FIXED",
        fixedAmountCents: 1000,
      });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.code).toBe("SALARY_COMPONENT_NAME_TAKEN");

    const invalidFixed = await request(app)
      .post("/api/v1/payroll/components")
      .set(bearer(adminToken))
      .send({
        name: "Broken Fixed",
        type: "EARNING",
        calculationType: "FIXED",
        fixedAmountCents: 1000,
        percentage: 5,
      });
    expect(invalidFixed.status).toBe(400);
    expect(invalidFixed.body.code).toBe("VALIDATION_ERROR");

    const invalidPercentage = await request(app)
      .post("/api/v1/payroll/components")
      .set(bearer(adminToken))
      .send({
        name: "Broken Percent",
        type: "DEDUCTION",
        calculationType: "PERCENTAGE",
      });
    expect(invalidPercentage.status).toBe(400);
    expect(invalidPercentage.body.code).toBe("VALIDATION_ERROR");

    const employeeForbidden = await request(app)
      .post("/api/v1/payroll/components")
      .set(bearer(employeeOneToken))
      .send({
        name: "Unauthorized",
        type: "EARNING",
        calculationType: "FIXED",
        fixedAmountCents: 100,
      });
    expect(employeeForbidden.status).toBe(403);

    const temp = await request(app)
      .post("/api/v1/payroll/components")
      .set(bearer(adminToken))
      .send({ name: "Temp Component", type: "EARNING", fixedAmountCents: 1000 });
    expect(temp.status).toBe(201);
    const tempId = temp.body.data.id as string;
    const patched = await request(app)
      .patch(`/api/v1/payroll/components/${tempId}`)
      .set(bearer(adminToken))
      .send({ fixedAmountCents: 2000, isActive: false });
    expect(patched.status).toBe(200);
    expect(patched.body.data.fixedAmountCents).toBe(2000);
    expect(patched.body.data.isActive).toBe(false);
    const deleted = await request(app)
      .delete(`/api/v1/payroll/components/${tempId}`)
      .set(bearer(adminToken));
    expect(deleted.status).toBe(200);
    const deletedRead = await request(app)
      .get(`/api/v1/payroll/components/${tempId}`)
      .set(bearer(adminToken));
    expect(deletedRead.status).toBe(404);

    const earningList = await request(app)
      .get("/api/v1/payroll/components?type=EARNING&search=House")
      .set(bearer(adminToken));
    expect(earningList.status).toBe(200);
    expect(earningList.body.meta.total).toBe(1);
    expect(earningList.body.data[0].id).toBe(hraComponentId);
    expect(bonusComponentId).toBeTruthy();
    expect(healthComponentId).toBeTruthy();
    expect(taxComponentId).toBeTruthy();
  });

  it("assigns employee salaries with validation and self access", async () => {
    const forbidden = await request(app)
      .put(`/api/v1/payroll/salaries/${employeeOneId}`)
      .set(bearer(employeeOneToken))
      .send({ baseSalaryCents: 1000000, effectiveFrom: "2026-01-01" });
    expect(forbidden.status).toBe(403);

    const invalidSalary = await request(app)
      .put(`/api/v1/payroll/salaries/${employeeOneId}`)
      .set(bearer(adminToken))
      .send({ baseSalaryCents: 0, effectiveFrom: "2026-01-01" });
    expect(invalidSalary.status).toBe(400);
    expect(invalidSalary.body.code).toBe("VALIDATION_ERROR");

    const missingEmployee = await request(app)
      .put("/api/v1/payroll/salaries/missing-employee")
      .set(bearer(adminToken))
      .send({ baseSalaryCents: 100000, effectiveFrom: "2026-01-01" });
    expect(missingEmployee.status).toBe(404);
    expect(missingEmployee.body.code).toBe("EMPLOYEE_NOT_FOUND");

    const salaryOne = await request(app)
      .put(`/api/v1/payroll/salaries/${employeeOneId}`)
      .set(bearer(adminToken))
      .send({ baseSalaryCents: 1000000, currency: "usd", effectiveFrom: "2026-01-01" });
    expect(salaryOne.status).toBe(200);
    expect(salaryOne.body.data.baseSalaryCents).toBe(1000000);
    expect(salaryOne.body.data.currency).toBe("USD");
    expect(salaryOne.body.data.effectiveFrom).toBe("2026-01-01");

    const salaryTwo = await request(app)
      .put(`/api/v1/payroll/salaries/${employeeTwoId}`)
      .set(bearer(adminToken))
      .send({ baseSalaryCents: 500000, effectiveFrom: "2026-01-01" });
    expect(salaryTwo.status).toBe(200);

    const salaryThree = await request(app)
      .put(`/api/v1/payroll/salaries/${employeeThreeId}`)
      .set(bearer(adminToken))
      .send({ baseSalaryCents: 700000, effectiveFrom: "2026-01-01" });
    expect(salaryThree.status).toBe(200);

    const mySalary = await request(app)
      .get("/api/v1/payroll/salaries/me")
      .set(bearer(employeeOneToken));
    expect(mySalary.status).toBe(200);
    expect(mySalary.body.data.baseSalaryCents).toBe(1000000);
    expect(mySalary.body.data.employeeId).toBe(employeeOneId);

    const employeeReadAdmin = await request(app)
      .get(`/api/v1/payroll/salaries/${employeeTwoId}`)
      .set(bearer(employeeOneToken));
    expect(employeeReadAdmin.status).toBe(403);

    const list = await request(app)
      .get(`/api/v1/payroll/salaries?departmentId=${departmentId}`)
      .set(bearer(adminToken));
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBe(3);

    const single = await request(app)
      .get(`/api/v1/payroll/salaries/${employeeOneId}`)
      .set(bearer(adminToken));
    expect(single.status).toBe(200);
    expect(single.body.data.employee.fullName).toBe("Payroll One");

    const update = await request(app)
      .put(`/api/v1/payroll/salaries/${employeeOneId}`)
      .set(bearer(adminToken))
      .send({ baseSalaryCents: 1000000, currency: "USD", effectiveFrom: "2026-01-01" });
    expect(update.status).toBe(200);
    expect(update.body.data.id).toBe(salaryOne.body.data.id);
  });

  it("generates payroll runs from components and blocks duplicate periods", async () => {
    const employeeForbidden = await request(app)
      .post("/api/v1/payroll/runs")
      .set(bearer(employeeOneToken))
      .send({ month: 1, year: 2026 });
    expect(employeeForbidden.status).toBe(403);

    const invalidPeriod = await request(app)
      .post("/api/v1/payroll/runs")
      .set(bearer(adminToken))
      .send({ month: 13, year: 2026 });
    expect(invalidPeriod.status).toBe(400);
    expect(invalidPeriod.body.code).toBe("VALIDATION_ERROR");

    const created = await request(app)
      .post("/api/v1/payroll/runs")
      .set(bearer(adminToken))
      .send({ month: 1, year: 2026 });
    expect(created.status).toBe(201);
    runOneId = created.body.data.id as string;
    expect(created.body.data.status).toBe("DRAFT");
    expect(created.body.data.currency).toBe("USD");
    expect(created.body.data.employeeCount).toBe(2);
    expect(created.body.data.totalGrossCents).toBe(1750000);
    expect(created.body.data.totalDeductionsCents).toBe(79000);
    expect(created.body.data.totalNetCents).toBe(1671000);
    expect(created.body.data.payslips).toHaveLength(2);

    const slips = created.body.data.payslips as Array<{
      id: string;
      employeeId: string;
      basicSalaryCents: number;
      grossSalaryCents: number;
      deductionsCents: number;
      netSalaryCents: number;
      status: string;
      breakdown: {
        earnings: Array<{ name: string; amountCents: number }>;
        deductions: Array<{ name: string; amountCents: number }>;
      };
    }>;
    const slipOne = slips.find((slip) => slip.employeeId === employeeOneId);
    const slipTwo = slips.find((slip) => slip.employeeId === employeeTwoId);
    expect(slipOne).toBeDefined();
    expect(slipTwo).toBeDefined();
    expect(slipOne?.basicSalaryCents).toBe(1000000);
    expect(slipOne?.grossSalaryCents).toBe(1150000);
    expect(slipOne?.deductionsCents).toBe(52000);
    expect(slipOne?.netSalaryCents).toBe(1098000);
    expect(slipOne?.status).toBe("DRAFT");
    expect(slipOne?.breakdown.earnings).toHaveLength(2);
    expect(slipOne?.breakdown.earnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "House Rent Allowance", amountCents: 50000 }),
        expect.objectContaining({ name: "Performance Bonus", amountCents: 100000 }),
      ]),
    );
    expect(slipOne?.breakdown.deductions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "Health Insurance", amountCents: 2000 }),
        expect.objectContaining({ name: "Income Tax", amountCents: 50000 }),
      ]),
    );
    expect(slipTwo?.grossSalaryCents).toBe(600000);
    expect(slipTwo?.deductionsCents).toBe(27000);
    expect(slipTwo?.netSalaryCents).toBe(573000);
    employeeOnePayslipId = slipOne?.id ?? "";
    employeeTwoPayslipId = slipTwo?.id ?? "";

    const duplicate = await request(app)
      .post("/api/v1/payroll/runs")
      .set(bearer(adminToken))
      .send({ month: 1, year: 2026 });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.code).toBe("PAYROLL_PERIOD_EXISTS");

    const draftHidden = await request(app)
      .get("/api/v1/payroll/payslips/me")
      .set(bearer(employeeOneToken));
    expect(draftHidden.status).toBe(200);
    expect(draftHidden.body.meta.total).toBe(0);

    const detail = await request(app)
      .get(`/api/v1/payroll/runs/${runOneId}`)
      .set(bearer(adminToken));
    expect(detail.status).toBe(200);
    expect(detail.body.data.payslips).toHaveLength(2);

    const listed = await request(app)
      .get("/api/v1/payroll/runs?year=2026&status=DRAFT")
      .set(bearer(adminToken));
    expect(listed.status).toBe(200);
    expect(listed.body.meta.total).toBe(1);
  });

  it("processes and pays runs, enforces payslip ownership and summarizes", async () => {
    const processForbidden = await request(app)
      .post(`/api/v1/payroll/runs/${runOneId}/process`)
      .set(bearer(employeeOneToken));
    expect(processForbidden.status).toBe(403);

    const processed = await request(app)
      .post(`/api/v1/payroll/runs/${runOneId}/process`)
      .set(bearer(adminToken));
    expect(processed.status).toBe(200);
    expect(processed.body.data.status).toBe("PROCESSED");
    expect(processed.body.data.processedAt).not.toBeNull();
    expect(processed.body.data.processedBy.email).toBe(adminEmail);
    expect(
      (processed.body.data.payslips as Array<{ status: string; issuedAt: string | null }>).every(
        (slip) => slip.status === "ISSUED" && slip.issuedAt !== null,
      ),
    ).toBe(true);

    const processAgain = await request(app)
      .post(`/api/v1/payroll/runs/${runOneId}/process`)
      .set(bearer(adminToken));
    expect(processAgain.status).toBe(409);
    expect(processAgain.body.code).toBe("PAYROLL_RUN_INVALID_STATE");

    const mySlips = await request(app)
      .get("/api/v1/payroll/payslips/me?year=2026&month=1")
      .set(bearer(employeeOneToken));
    expect(mySlips.status).toBe(200);
    expect(mySlips.body.meta.total).toBe(1);
    expect(mySlips.body.data[0].employeeId).toBe(employeeOneId);
    expect(mySlips.body.data[0].netSalaryCents).toBe(1098000);
    expect(mySlips.body.data[0].payrollRun.status).toBe("PROCESSED");

    const otherSlips = await request(app)
      .get("/api/v1/payroll/payslips/me")
      .set(bearer(employeeTwoToken));
    expect(otherSlips.status).toBe(200);
    expect(otherSlips.body.meta.total).toBe(1);
    expect(otherSlips.body.data[0].employeeId).toBe(employeeTwoId);

    const foreignDetail = await request(app)
      .get(`/api/v1/payroll/payslips/${employeeOnePayslipId}`)
      .set(bearer(employeeTwoToken));
    expect(foreignDetail.status).toBe(404);
    expect(foreignDetail.body.code).toBe("PAYSLIP_NOT_FOUND");

    const ownDetail = await request(app)
      .get(`/api/v1/payroll/payslips/${employeeOnePayslipId}`)
      .set(bearer(employeeOneToken));
    expect(ownDetail.status).toBe(200);
    expect(ownDetail.body.data.employeeId).toBe(employeeOneId);

    const adminDetail = await request(app)
      .get(`/api/v1/payroll/payslips/${employeeTwoPayslipId}`)
      .set(bearer(adminToken));
    expect(adminDetail.status).toBe(200);

    const adminList = await request(app)
      .get(`/api/v1/payroll/payslips?employeeId=${employeeOneId}&year=2026&month=1`)
      .set(bearer(adminToken));
    expect(adminList.status).toBe(200);
    expect(adminList.body.meta.total).toBe(1);

    const paid = await request(app)
      .post(`/api/v1/payroll/runs/${runOneId}/pay`)
      .set(bearer(adminToken));
    expect(paid.status).toBe(200);
    expect(paid.body.data.status).toBe("PAID");
    expect(paid.body.data.paidAt).not.toBeNull();
    expect(
      (paid.body.data.payslips as Array<{ status: string; paidAt: string | null }>).every(
        (slip) => slip.status === "PAID" && slip.paidAt !== null,
      ),
    ).toBe(true);

    const payAgain = await request(app)
      .post(`/api/v1/payroll/runs/${runOneId}/pay`)
      .set(bearer(adminToken));
    expect(payAgain.status).toBe(409);

    const cancelPaid = await request(app)
      .post(`/api/v1/payroll/runs/${runOneId}/cancel`)
      .set(bearer(adminToken));
    expect(cancelPaid.status).toBe(409);

    const paidSlips = await request(app)
      .get("/api/v1/payroll/payslips/me?year=2026&month=1")
      .set(bearer(employeeOneToken));
    expect(paidSlips.status).toBe(200);
    expect(paidSlips.body.data[0].status).toBe("PAID");

    const summary = await request(app)
      .get("/api/v1/payroll/summary?year=2026")
      .set(bearer(adminToken));
    expect(summary.status).toBe(200);
    expect(summary.body.data.totals).toEqual({
      grossCents: 1750000,
      deductionsCents: 79000,
      netCents: 1671000,
      employeeCount: 2,
      runs: 1,
    });
    expect(summary.body.data.byStatus.PAID).toBe(1);

    const secondRun = await request(app)
      .post("/api/v1/payroll/runs")
      .set(bearer(adminToken))
      .send({ month: 2, year: 2026 });
    expect(secondRun.status).toBe(201);
    runTwoId = secondRun.body.data.id as string;

    const cancelled = await request(app)
      .post(`/api/v1/payroll/runs/${runTwoId}/cancel`)
      .set(bearer(adminToken));
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe("CANCELLED");

    const afterCancelSlips = await request(app)
      .get("/api/v1/payroll/payslips/me")
      .set(bearer(employeeOneToken));
    expect(afterCancelSlips.status).toBe(200);
    expect(afterCancelSlips.body.meta.total).toBe(1);

    const summaryAfter = await request(app)
      .get("/api/v1/payroll/summary?year=2026")
      .set(bearer(adminToken));
    expect(summaryAfter.status).toBe(200);
    expect(summaryAfter.body.data.totals.runs).toBe(1);
    expect(summaryAfter.body.data.byStatus.PAID).toBe(1);
    expect(summaryAfter.body.data.byStatus.CANCELLED).toBe(1);

    const allRuns = await request(app)
      .get("/api/v1/payroll/runs?year=2026")
      .set(bearer(adminToken));
    expect(allRuns.status).toBe(200);
    expect(allRuns.body.meta.total).toBe(2);
  });
});
