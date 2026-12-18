import { randomBytes } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { prisma } from "../src/lib/prisma.js";

const app = createApp();
const unique = `${Date.now()}-${randomBytes(4).toString("hex")}`;
const password = "StrongPass123";
const adminEmail = `analytics-admin-${unique}@example.test`;
const managerEmail = `analytics-manager-${unique}@example.test`;
const employeeEmail = `analytics-employee-${unique}@example.test`;

const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
const yesterday = new Date(today.getTime() - 86_400_000);
const tenDaysAgo = new Date(today.getTime() - 10 * 86_400_000);
const fiveDaysAgo = new Date(today.getTime() - 5 * 86_400_000);
const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
const currentYear = today.getUTCFullYear();
const currentMonth = today.getUTCMonth() + 1;

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

const todayLabel = dateOnly(today);
const yesterdayLabel = dateOnly(yesterday);
const rangeFromLabel = dateOnly(monthStart);
const recruitmentFromLabel = dateOnly(tenDaysAgo);

let organizationId = "";
let otherOrganizationId = "";
let adminToken = "";
let managerToken = "";
let employeeToken = "";
let adminUserId = "";

let starterPlanId = "";
let businessPlanId = "";

function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

describe("analytics and reports with plan gates, roles and tenant isolation", () => {
  afterAll(async () => {
    if (organizationId) {
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
    if (otherOrganizationId) {
      await prisma.organization.deleteMany({ where: { id: otherOrganizationId } });
    }
    await prisma.user.deleteMany({
      where: { email: { in: [adminEmail, managerEmail, employeeEmail] } },
    });
    await prisma.$disconnect();
  });

  it("builds tenant-scoped fixtures", async () => {
    const register = await request(app).post("/api/v1/auth/register").send({
      name: "Analytics Admin",
      email: adminEmail,
      password,
      organizationName: `Analytics Org ${unique}`,
    });
    expect(register.status).toBe(201);
    adminToken = register.body.data.accessToken as string;
    organizationId = register.body.data.organization.id as string;
    const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: adminEmail } });
    adminUserId = adminUser.id;

    const [starterPlan, businessPlan] = await Promise.all([
      prisma.plan.findUniqueOrThrow({ where: { code: "STARTER" } }),
      prisma.plan.findUniqueOrThrow({ where: { code: "BUSINESS" } }),
    ]);
    starterPlanId = starterPlan.id;
    businessPlanId = businessPlan.id;
    await prisma.subscription.update({
      where: { organizationId },
      data: { planId: starterPlanId },
    });

    const [engineering, sales, engineerDesignation] = await Promise.all([
      prisma.department.create({
        data: { organizationId, name: `Engineering ${unique}` },
      }),
      prisma.department.create({
        data: { organizationId, name: `Sales ${unique}` },
      }),
      prisma.designation.create({
        data: { organizationId, title: `Engineer ${unique}` },
      }),
    ]);

    const [managerUser, employeeUser] = await Promise.all([
      prisma.user.create({
        data: {
          email: managerEmail,
          name: "Analytics Manager",
          role: "DEPARTMENT_MANAGER",
          organizationId,
          emailVerifiedAt: new Date(),
        },
      }),
      prisma.user.create({
        data: {
          email: employeeEmail,
          name: "Analytics Employee",
          role: "EMPLOYEE",
          organizationId,
          emailVerifiedAt: new Date(),
        },
      }),
    ]);

    const [alice, bob, cara, dave] = await Promise.all([
      prisma.employee.create({
        data: {
          organizationId,
          userId: managerUser.id,
          employeeCode: `ANA-${unique}-1`,
          firstName: "Alice",
          lastName: "Admin",
          dateOfJoining: new Date("2020-01-15T00:00:00.000Z"),
          employmentStatus: "ACTIVE",
          employmentType: "FULL_TIME",
          departmentId: engineering.id,
          designationId: engineerDesignation.id,
        },
      }),
      prisma.employee.create({
        data: {
          organizationId,
          employeeCode: `ANA-${unique}-2`,
          firstName: "Bob",
          lastName: "New",
          dateOfJoining: monthStart,
          employmentStatus: "ACTIVE",
          employmentType: "FULL_TIME",
          departmentId: engineering.id,
        },
      }),
      prisma.employee.create({
        data: {
          organizationId,
          employeeCode: `ANA-${unique}-3`,
          firstName: "Cara",
          lastName: "Leaver",
          dateOfJoining: new Date("2021-03-01T00:00:00.000Z"),
          dateOfLeaving: today,
          employmentStatus: "TERMINATED",
          employmentType: "FULL_TIME",
          departmentId: engineering.id,
        },
      }),
      prisma.employee.create({
        data: {
          organizationId,
          userId: employeeUser.id,
          employeeCode: `ANA-${unique}-4`,
          firstName: "Dave",
          lastName: "Sales",
          dateOfJoining: new Date("2022-05-01T00:00:00.000Z"),
          employmentStatus: "ACTIVE",
          employmentType: "FULL_TIME",
          departmentId: sales.id,
        },
      }),
    ]);

    managerToken = (
      await signAccessToken({
        userId: managerUser.id,
        organizationId,
        role: "DEPARTMENT_MANAGER",
      })
    ).token;
    employeeToken = (
      await signAccessToken({ userId: employeeUser.id, organizationId, role: "EMPLOYEE" })
    ).token;

    const [annualLeave, sickLeave] = await Promise.all([
      prisma.leaveType.findUniqueOrThrow({
        where: { organizationId_code: { organizationId, code: "ANNUAL" } },
      }),
      prisma.leaveType.findUniqueOrThrow({
        where: { organizationId_code: { organizationId, code: "SICK" } },
      }),
    ]);

    await prisma.attendanceRecord.createMany({
      data: [
        {
          organizationId,
          employeeId: alice.id,
          date: today,
          status: "PRESENT",
          workedMinutes: 480,
          lateMinutes: 0,
        },
        {
          organizationId,
          employeeId: bob.id,
          date: today,
          status: "LATE",
          workedMinutes: 450,
          lateMinutes: 15,
        },
        {
          organizationId,
          employeeId: cara.id,
          date: today,
          status: "ABSENT",
          workedMinutes: null,
          lateMinutes: 0,
        },
        {
          organizationId,
          employeeId: dave.id,
          date: today,
          status: "PRESENT",
          workedMinutes: 480,
          lateMinutes: 0,
        },
        {
          organizationId,
          employeeId: alice.id,
          date: yesterday,
          status: "PRESENT",
          workedMinutes: 480,
          lateMinutes: 0,
        },
      ],
    });

    await prisma.leaveBalance.create({
      data: {
        organizationId,
        employeeId: alice.id,
        leaveTypeId: annualLeave.id,
        year: currentYear,
        allocatedDays: 20,
        usedDays: 5,
      },
    });
    await prisma.leaveRequest.createMany({
      data: [
        {
          organizationId,
          employeeId: alice.id,
          leaveTypeId: annualLeave.id,
          startDate: today,
          endDate: today,
          totalDays: 1,
          status: "APPROVED",
          reviewedByUserId: adminUserId,
          reviewedAt: new Date(),
        },
        {
          organizationId,
          employeeId: bob.id,
          leaveTypeId: sickLeave.id,
          startDate: today,
          endDate: today,
          totalDays: 1,
          status: "PENDING",
        },
      ],
    });

    await prisma.payrollRun.create({
      data: {
        organizationId,
        month: currentMonth,
        year: currentYear,
        status: "PAID",
        currency: "USD",
        totalGrossCents: 100_000,
        totalDeductionsCents: 20_000,
        totalNetCents: 80_000,
        employeeCount: 2,
        processedByUserId: adminUserId,
        processedAt: new Date(),
        paidAt: new Date(),
      },
    });

    const jobOpening = await prisma.jobOpening.create({
      data: {
        organizationId,
        title: `Backend Engineer ${unique}`,
        description: "Build APIs",
        status: "OPEN",
        vacancies: 2,
      },
    });
    await prisma.applicant.createMany({
      data: [
        {
          organizationId,
          jobOpeningId: jobOpening.id,
          firstName: "App",
          lastName: "One",
          email: `app1-${unique}@example.test`,
          stage: "APPLIED",
          appliedAt: fiveDaysAgo,
        },
        {
          organizationId,
          jobOpeningId: jobOpening.id,
          firstName: "App",
          lastName: "Two",
          email: `app2-${unique}@example.test`,
          stage: "HIRED",
          appliedAt: fiveDaysAgo,
          hiredAt: today,
        },
        {
          organizationId,
          jobOpeningId: jobOpening.id,
          firstName: "App",
          lastName: "Three",
          email: `app3-${unique}@example.test`,
          stage: "REJECTED",
          appliedAt: new Date(today.getTime() - 3 * 86_400_000),
        },
      ],
    });

    await prisma.performanceReview.createMany({
      data: [
        {
          organizationId,
          employeeId: alice.id,
          cycleName: `Cycle ${unique}`,
          periodStart: today,
          periodEnd: today,
          overallRating: 4,
          status: "COMPLETED",
          completedAt: new Date(),
          reviewerUserId: adminUserId,
        },
        {
          organizationId,
          employeeId: bob.id,
          cycleName: `Cycle ${unique}`,
          periodStart: today,
          periodEnd: today,
          overallRating: 3,
          status: "SUBMITTED",
          submittedAt: new Date(),
          reviewerUserId: adminUserId,
        },
      ],
    });
    await prisma.goal.createMany({
      data: [
        {
          organizationId,
          employeeId: alice.id,
          title: "Ship API",
          status: "IN_PROGRESS",
          progress: 50,
          createdByUserId: adminUserId,
        },
        {
          organizationId,
          employeeId: alice.id,
          title: "Write docs",
          status: "COMPLETED",
          progress: 100,
          createdByUserId: adminUserId,
        },
        {
          organizationId,
          employeeId: bob.id,
          title: "Onboard",
          status: "NOT_STARTED",
          progress: 0,
          createdByUserId: adminUserId,
        },
      ],
    });
    await prisma.feedback.createMany({
      data: [
        {
          organizationId,
          employeeId: alice.id,
          authorUserId: adminUserId,
          type: "PRAISE",
          content: "Great work",
        },
        {
          organizationId,
          employeeId: bob.id,
          authorUserId: adminUserId,
          type: "GENERAL",
          content: "Welcome aboard",
        },
      ],
    });

    const otherOrganization = await prisma.organization.create({
      data: { name: `Other Analytics Org ${unique}`, slug: `other-analytics-${unique}` },
    });
    otherOrganizationId = otherOrganization.id;
    const otherEmployee = await prisma.employee.create({
      data: {
        organizationId: otherOrganizationId,
        employeeCode: `OTHER-${unique}-1`,
        firstName: "Other",
        lastName: "Employee",
        dateOfJoining: new Date("2020-01-01T00:00:00.000Z"),
        employmentStatus: "ACTIVE",
      },
    });
    const otherLeaveType = await prisma.leaveType.create({
      data: {
        organizationId: otherOrganizationId,
        name: "Annual Leave",
        code: "ANNUAL",
      },
    });
    await prisma.attendanceRecord.create({
      data: {
        organizationId: otherOrganizationId,
        employeeId: otherEmployee.id,
        date: today,
        status: "PRESENT",
        workedMinutes: 480,
        lateMinutes: 0,
      },
    });
    await prisma.leaveRequest.create({
      data: {
        organizationId: otherOrganizationId,
        employeeId: otherEmployee.id,
        leaveTypeId: otherLeaveType.id,
        startDate: today,
        endDate: today,
        totalDays: 1,
        status: "APPROVED",
      },
    });
    await prisma.payrollRun.create({
      data: {
        organizationId: otherOrganizationId,
        month: currentMonth,
        year: currentYear,
        status: "PAID",
        totalGrossCents: 999_999,
        totalDeductionsCents: 0,
        totalNetCents: 999_999,
        employeeCount: 1,
      },
    });
    const otherOpening = await prisma.jobOpening.create({
      data: {
        organizationId: otherOrganizationId,
        title: `Other Role ${unique}`,
        description: "Other",
        status: "OPEN",
        vacancies: 1,
      },
    });
    await prisma.applicant.create({
      data: {
        organizationId: otherOrganizationId,
        jobOpeningId: otherOpening.id,
        firstName: "Other",
        lastName: "Applicant",
        email: `other-app-${unique}@example.test`,
        stage: "APPLIED",
        appliedAt: today,
      },
    });
    await prisma.performanceReview.create({
      data: {
        organizationId: otherOrganizationId,
        employeeId: otherEmployee.id,
        cycleName: `Other Cycle ${unique}`,
        periodStart: today,
        periodEnd: today,
        overallRating: 1,
        status: "COMPLETED",
      },
    });
    await prisma.goal.create({
      data: {
        organizationId: otherOrganizationId,
        employeeId: otherEmployee.id,
        title: "Other goal",
        status: "IN_PROGRESS",
        progress: 10,
      },
    });
  });

  it("serves dashboard and basic reports on Starter while denying advanced analytics", async () => {
    const dashboard = await request(app).get("/api/v1/analytics/dashboard").set(bearer(adminToken));
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.code).toBe("DASHBOARD_METRICS_RETRIEVED");
    expect(dashboard.body.data.asOf).toBe(todayLabel);
    expect(dashboard.body.data.headcount).toEqual({
      totalEmployees: 4,
      activeOnDate: 3,
      byStatus: { ACTIVE: 3, INACTIVE: 0, TERMINATED: 1, ON_LEAVE: 0 },
      newHiresThisMonth: 1,
      exitsThisMonth: 1,
    });
    expect(dashboard.body.data.attendanceToday).toMatchObject({
      records: 4,
      scheduledRecords: 4,
      present: 2,
      late: 1,
      absent: 1,
      attendanceRate: 75,
      absenceRate: 25,
      punctualityRate: 66.67,
    });
    expect(dashboard.body.data.pendingLeaveRequests).toBe(1);
    expect(dashboard.body.data.openJobOpenings).toBeNull();
    expect(dashboard.body.data.totalApplicants).toBeNull();
    expect(dashboard.body.data.payrollCurrentMonth).toBeNull();
    expect(dashboard.body.data.performance).toBeNull();

    const advancedDenied = await request(app)
      .get("/api/v1/analytics/advanced/headcount-growth")
      .set(bearer(adminToken));
    expect(advancedDenied.status).toBe(403);
    expect(advancedDenied.body.code).toBe("FEATURE_NOT_AVAILABLE");
    expect(advancedDenied.body.errors).toEqual(
      expect.objectContaining({ feature: "advanced_analytics" }),
    );

    const headcountReport = await request(app)
      .get(`/api/v1/reports/headcount?asOf=${todayLabel}`)
      .set(bearer(adminToken));
    expect(headcountReport.status).toBe(200);
    expect(headcountReport.body.code).toBe("HEADCOUNT_REPORT_RETRIEVED");
    expect(headcountReport.body.data).toMatchObject({
      asOf: todayLabel,
      totalEmployees: 3,
      byStatus: { ACTIVE: 3, INACTIVE: 0, TERMINATED: 0, ON_LEAVE: 0 },
      byEmploymentType: { FULL_TIME: 3, PART_TIME: 0, CONTRACT: 0, INTERN: 0 },
    });
    const reportDepartments = headcountReport.body.data.byDepartment as Array<{
      departmentName: string;
      count: number;
    }>;
    expect(reportDepartments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ departmentName: `Engineering ${unique}`, count: 2 }),
        expect.objectContaining({ departmentName: `Sales ${unique}`, count: 1 }),
      ]),
    );

    const attendanceReport = await request(app)
      .get(`/api/v1/reports/attendance?from=${yesterdayLabel}&to=${todayLabel}`)
      .set(bearer(adminToken));
    expect(attendanceReport.status).toBe(200);
    expect(attendanceReport.body.code).toBe("ATTENDANCE_REPORT_RETRIEVED");
    expect(attendanceReport.body.data.totals).toMatchObject({
      records: 5,
      scheduledRecords: 5,
      present: 3,
      late: 1,
      absent: 1,
      workedMinutes: 1890,
      lateMinutes: 15,
      attendanceRate: 80,
      absenceRate: 20,
      punctualityRate: 75,
    });
    const reportDays = attendanceReport.body.data.byDay as Array<{
      date: string;
      records: number;
    }>;
    expect(reportDays.map((day) => day.date)).toEqual([yesterdayLabel, todayLabel]);
    expect(reportDays[0]).toMatchObject({ records: 1, present: 1, attendanceRate: 100 });
    expect(reportDays[1]).toMatchObject({
      records: 4,
      present: 2,
      late: 1,
      absent: 1,
      attendanceRate: 75,
    });

    const leaveReport = await request(app)
      .get(`/api/v1/reports/leave?from=${rangeFromLabel}&to=${todayLabel}`)
      .set(bearer(adminToken));
    expect(leaveReport.status).toBe(200);
    expect(leaveReport.body.code).toBe("LEAVE_REPORT_RETRIEVED");
    expect(leaveReport.body.data.requests).toEqual({
      total: 2,
      pending: 1,
      approved: 1,
      rejected: 0,
      cancelled: 0,
      totalDays: 2,
    });
    expect(leaveReport.body.data.utilization).toHaveLength(1);
    expect(leaveReport.body.data.utilization[0]).toMatchObject({
      leaveTypeCode: "ANNUAL",
      allocatedDays: 20,
      usedDays: 5,
      remainingDays: 15,
      utilizationRate: 25,
      approvedDays: 1,
      requests: 1,
    });
    expect(leaveReport.body.data.byDepartment).toEqual([
      expect.objectContaining({
        departmentName: `Engineering ${unique}`,
        requests: 1,
        approvedDays: 1,
      }),
    ]);
  });

  it("returns advanced analytics on Business with correct date-filtered aggregates", async () => {
    await prisma.subscription.update({
      where: { organizationId },
      data: { planId: businessPlanId },
    });

    const dashboard = await request(app).get("/api/v1/analytics/dashboard").set(bearer(adminToken));
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.data.openJobOpenings).toBe(1);
    expect(dashboard.body.data.totalApplicants).toBe(3);
    expect(dashboard.body.data.payrollCurrentMonth).toMatchObject({
      year: currentYear,
      month: currentMonth,
      status: "PAID",
      grossCents: 100_000,
      deductionsCents: 20_000,
      netCents: 80_000,
      employeeCount: 2,
    });
    expect(dashboard.body.data.performance).toEqual({ pendingReviews: 1, activeGoals: 2 });

    const growth = await request(app)
      .get(`/api/v1/analytics/advanced/headcount-growth?from=${rangeFromLabel}&to=${todayLabel}`)
      .set(bearer(adminToken));
    expect(growth.status).toBe(200);
    expect(growth.body.code).toBe("HEADCOUNT_GROWTH_RETRIEVED");
    expect(growth.body.data).toMatchObject({
      from: rangeFromLabel,
      to: todayLabel,
      openingHeadcount: 3,
      closingHeadcount: 3,
      totalHires: 1,
      totalExits: 1,
    });
    expect(growth.body.data.series).toHaveLength(1);
    expect(growth.body.data.series[0]).toMatchObject({
      hires: 1,
      exits: 1,
      headcount: 3,
    });

    const attendance = await request(app)
      .get(`/api/v1/analytics/advanced/attendance?from=${yesterdayLabel}&to=${todayLabel}`)
      .set(bearer(adminToken));
    expect(attendance.status).toBe(200);
    expect(attendance.body.code).toBe("ATTENDANCE_ANALYTICS_RETRIEVED");
    expect(attendance.body.data.totals).toMatchObject({
      records: 5,
      present: 3,
      late: 1,
      absent: 1,
      workedMinutes: 1890,
      lateMinutes: 15,
      attendanceRate: 80,
      absenceRate: 20,
      punctualityRate: 75,
    });
    const attendanceDepartments = attendance.body.data.byDepartment as Array<{
      departmentName: string;
      records: number;
      present: number;
      late: number;
      absent: number;
    }>;
    expect(attendanceDepartments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          departmentName: `Engineering ${unique}`,
          records: 4,
          present: 2,
          late: 1,
          absent: 1,
        }),
        expect.objectContaining({
          departmentName: `Sales ${unique}`,
          records: 1,
          present: 1,
        }),
      ]),
    );

    const leave = await request(app)
      .get(`/api/v1/analytics/advanced/leave?from=${rangeFromLabel}&to=${todayLabel}`)
      .set(bearer(adminToken));
    expect(leave.status).toBe(200);
    expect(leave.body.code).toBe("LEAVE_ANALYTICS_RETRIEVED");
    expect(leave.body.data.requests).toMatchObject({
      total: 2,
      pending: 1,
      approved: 1,
      totalDays: 2,
    });
    expect(leave.body.data.utilization[0]).toMatchObject({
      leaveTypeCode: "ANNUAL",
      allocatedDays: 20,
      usedDays: 5,
      remainingDays: 15,
      utilizationRate: 25,
    });

    const payroll = await request(app)
      .get(`/api/v1/analytics/advanced/payroll?from=${rangeFromLabel}&to=${todayLabel}`)
      .set(bearer(adminToken));
    expect(payroll.status).toBe(200);
    expect(payroll.body.code).toBe("PAYROLL_ANALYTICS_RETRIEVED");
    expect(payroll.body.data.totals).toEqual({
      grossCents: 100_000,
      deductionsCents: 20_000,
      netCents: 80_000,
      employeeCount: 2,
      runs: 1,
    });
    expect(payroll.body.data.byStatus).toEqual({
      DRAFT: 0,
      PROCESSED: 0,
      PAID: 1,
      CANCELLED: 0,
    });
    expect(payroll.body.data.series).toHaveLength(1);
    expect(payroll.body.data.series[0]).toMatchObject({
      year: currentYear,
      month: currentMonth,
      status: "PAID",
      grossCents: 100_000,
      netCents: 80_000,
    });

    const recruitment = await request(app)
      .get(
        `/api/v1/analytics/advanced/recruitment?from=${recruitmentFromLabel}&to=${todayLabel}`,
      )
      .set(bearer(adminToken));
    expect(recruitment.status).toBe(200);
    expect(recruitment.body.code).toBe("RECRUITMENT_ANALYTICS_RETRIEVED");
    expect(recruitment.body.data).toMatchObject({
      openings: { total: 1, open: 1, closed: 0, onHold: 0 },
      applicants: {
        total: 3,
        stages: {
          APPLIED: 1,
          SCREENING: 0,
          INTERVIEW: 0,
          OFFER: 0,
          HIRED: 1,
          REJECTED: 1,
        },
      },
      hires: 1,
      hireRate: 33.33,
      averageTimeToHireDays: 5,
    });
    expect(recruitment.body.data.byOpening).toHaveLength(1);
    expect(recruitment.body.data.byOpening[0]).toMatchObject({
      totalApplicants: 3,
      hiredCount: 1,
      openVacancies: 1,
    });

    const performance = await request(app)
      .get(
        `/api/v1/analytics/advanced/performance?from=${rangeFromLabel}&to=${todayLabel}`,
      )
      .set(bearer(adminToken));
    expect(performance.status).toBe(200);
    expect(performance.body.code).toBe("PERFORMANCE_ANALYTICS_RETRIEVED");
    expect(performance.body.data.reviews).toEqual({
      total: 2,
      byStatus: { DRAFT: 0, SUBMITTED: 1, COMPLETED: 1 },
      completionRate: 50,
      averageRating: 3.5,
    });
    expect(performance.body.data.goals).toEqual({
      total: 3,
      byStatus: { NOT_STARTED: 1, IN_PROGRESS: 1, COMPLETED: 1, CANCELLED: 0 },
      averageProgress: 50,
    });
    expect(performance.body.data.feedback).toEqual({
      total: 2,
      byType: { PRAISE: 1, CONSTRUCTIVE: 0, GENERAL: 1 },
    });
  });

  it("enforces role scopes, permissions, validation and authentication", async () => {
    const managerDashboard = await request(app)
      .get("/api/v1/analytics/dashboard")
      .set(bearer(managerToken));
    expect(managerDashboard.status).toBe(200);
    expect(managerDashboard.body.data.headcount).toEqual({
      totalEmployees: 3,
      activeOnDate: 2,
      byStatus: { ACTIVE: 2, INACTIVE: 0, TERMINATED: 1, ON_LEAVE: 0 },
      newHiresThisMonth: 1,
      exitsThisMonth: 1,
    });
    expect(managerDashboard.body.data.attendanceToday).toMatchObject({
      records: 3,
      present: 1,
      late: 1,
      absent: 1,
      attendanceRate: 66.67,
      absenceRate: 33.33,
      punctualityRate: 50,
    });
    expect(managerDashboard.body.data.payrollCurrentMonth).toBeNull();
    expect(managerDashboard.body.data.openJobOpenings).toBeNull();
    expect(managerDashboard.body.data.performance).toEqual({ pendingReviews: 1, activeGoals: 2 });

    const managerReport = await request(app)
      .get(`/api/v1/reports/headcount?asOf=${todayLabel}`)
      .set(bearer(managerToken));
    expect(managerReport.status).toBe(200);
    expect(managerReport.body.data.totalEmployees).toBe(2);
    expect(managerReport.body.data.byDepartment).toEqual([
      expect.objectContaining({
        departmentName: `Engineering ${unique}`,
        count: 2,
      }),
    ]);

    const managerAdvanced = await request(app)
      .get("/api/v1/analytics/advanced/headcount-growth")
      .set(bearer(managerToken));
    expect(managerAdvanced.status).toBe(403);
    expect(managerAdvanced.body.code).toBe("FORBIDDEN");

    const employeeDashboard = await request(app)
      .get("/api/v1/analytics/dashboard")
      .set(bearer(employeeToken));
    expect(employeeDashboard.status).toBe(403);
    expect(employeeDashboard.body.code).toBe("FORBIDDEN");

    const employeeReport = await request(app)
      .get("/api/v1/reports/headcount")
      .set(bearer(employeeToken));
    expect(employeeReport.status).toBe(403);
    expect(employeeReport.body.code).toBe("FORBIDDEN");

    const unauthenticated = await request(app).get("/api/v1/analytics/dashboard");
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.body.code).toBe("AUTH_REQUIRED");

    const invalidRange = await request(app)
      .get("/api/v1/reports/attendance?from=2026-05-01&to=2026-04-01")
      .set(bearer(adminToken));
    expect(invalidRange.status).toBe(400);
    expect(invalidRange.body.code).toBe("VALIDATION_ERROR");

    const tooWide = await request(app)
      .get(`/api/v1/analytics/advanced/attendance?from=2020-01-01&to=${todayLabel}`)
      .set(bearer(adminToken));
    expect(tooWide.status).toBe(400);
    expect(tooWide.body.code).toBe("REPORTING_INVALID_DATE_RANGE");
  });
});
