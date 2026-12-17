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
const adminEmail = `leave-admin-${unique}@example.test`;
const managerEmail = `leave-manager-${unique}@example.test`;
const employeeEmail = `leave-employee-${unique}@example.test`;
const hrEmail = `leave-hr-${unique}@example.test`;
const otherEmail = `leave-other-${unique}@example.test`;

let organizationId = "";
let adminToken = "";
let managerToken = "";
let employeeToken = "";
let hrToken = "";
let employeeUserId = "";
let managerUserId = "";
let employeeOneId = "";
let otherEmployeeId = "";
let departmentAId = "";
let departmentBId = "";
let annualLeaveTypeId = "";
let casualLeaveTypeId = "";
let compLeaveTypeId = "";
let workflowId = "";
let pendingRequestId = "";
let rejectedRequestId = "";
let otherRequestId = "";

function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

describe("leave types, balances, requests and approval workflows", () => {
  afterAll(async () => {
    if (organizationId) {
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
    await prisma.user.deleteMany({
      where: {
        email: { in: [adminEmail, managerEmail, employeeEmail, hrEmail, otherEmail] },
      },
    });
    await prisma.$disconnect();
  });

  it("enforces workflow feature gate and manages leave types and workflows", async () => {
    const register = await request(app).post("/api/v1/auth/register").send({
      name: "Leave Admin",
      email: adminEmail,
      password,
      organizationName: `Leave Org ${unique}`,
    });
    expect(register.status).toBe(201);
    adminToken = register.body.data.accessToken as string;
    organizationId = register.body.data.organization.id as string;

    const freeWorkflow = await request(app)
      .get("/api/v1/workflows")
      .set(bearer(adminToken));
    expect(freeWorkflow.status).toBe(403);
    expect(freeWorkflow.body.code).toBe("FEATURE_NOT_AVAILABLE");

    const growthPlan = await prisma.plan.findUniqueOrThrow({ where: { code: "GROWTH" } });
    await prisma.subscription.update({
      where: { organizationId },
      data: { planId: growthPlan.id },
    });

    const passwordHash = await hashPassword(password);
    const managerUser = await prisma.user.create({
      data: {
        email: managerEmail,
        name: "Leave Manager",
        passwordHash,
        role: "DEPARTMENT_MANAGER",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });
    managerUserId = managerUser.id;
    const employeeUser = await prisma.user.create({
      data: {
        email: employeeEmail,
        name: "Leave Employee",
        passwordHash,
        role: "EMPLOYEE",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });
    employeeUserId = employeeUser.id;
    const hrUser = await prisma.user.create({
      data: {
        email: hrEmail,
        name: "Leave HR",
        passwordHash,
        role: "HR_MANAGER",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });
    const otherUser = await prisma.user.create({
      data: {
        email: otherEmail,
        name: "Leave Other",
        passwordHash,
        role: "EMPLOYEE",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });
    managerToken = (
      await signAccessToken({ userId: managerUser.id, organizationId, role: "DEPARTMENT_MANAGER" })
    ).token;
    employeeToken = (
      await signAccessToken({ userId: employeeUser.id, organizationId, role: "EMPLOYEE" })
    ).token;
    hrToken = (
      await signAccessToken({ userId: hrUser.id, organizationId, role: "HR_MANAGER" })
    ).token;

    const deptA = await prisma.department.create({
      data: { organizationId, name: "Department A" },
    });
    const deptB = await prisma.department.create({
      data: { organizationId, name: "Department B" },
    });
    departmentAId = deptA.id;
    departmentBId = deptB.id;

    const managerEmployee = await prisma.employee.create({
      data: {
        organizationId,
        userId: managerUser.id,
        employeeCode: "L002",
        firstName: "Leave",
        lastName: "Manager",
        dateOfJoining: new Date("2024-01-01"),
        departmentId: departmentAId,
      },
    });
    const employeeOne = await prisma.employee.create({
      data: {
        organizationId,
        userId: employeeUser.id,
        employeeCode: "L001",
        firstName: "Leave",
        lastName: "Employee",
        dateOfJoining: new Date("2024-01-01"),
        departmentId: departmentAId,
        managerId: managerEmployee.id,
      },
    });
    employeeOneId = employeeOne.id;
    await prisma.employee.create({
      data: {
        organizationId,
        userId: hrUser.id,
        employeeCode: "L003",
        firstName: "Leave",
        lastName: "HR",
        dateOfJoining: new Date("2024-01-01"),
        departmentId: departmentAId,
      },
    });
    const otherEmployee = await prisma.employee.create({
      data: {
        organizationId,
        userId: otherUser.id,
        employeeCode: "L004",
        firstName: "Leave",
        lastName: "Other",
        dateOfJoining: new Date("2024-01-01"),
        departmentId: departmentBId,
      },
    });
    otherEmployeeId = otherEmployee.id;

    const holiday = await request(app)
      .post("/api/v1/holidays")
      .set(bearer(adminToken))
      .send({ name: "March Holiday", date: "2026-03-03" });
    expect(holiday.status).toBe(201);

    const types = await request(app)
      .get("/api/v1/leave/types?limit=20")
      .set(bearer(adminToken));
    expect(types.status).toBe(200);
    const typeList = types.body.data as Array<{ id: string; code: string }>;
    const annual = typeList.find((item) => item.code === "ANNUAL");
    const casual = typeList.find((item) => item.code === "CASUAL");
    expect(annual).toBeDefined();
    expect(casual).toBeDefined();
    annualLeaveTypeId = annual?.id ?? "";
    casualLeaveTypeId = casual?.id ?? "";

    const compType = await request(app)
      .post("/api/v1/leave/types")
      .set(bearer(adminToken))
      .send({
        name: "Comp Off",
        code: "comp",
        description: "Time off in lieu",
        defaultAnnualDays: 1,
        isPaid: true,
        requiresApproval: false,
      });
    expect(compType.status).toBe(201);
    compLeaveTypeId = compType.body.data.id as string;
    expect(compType.body.data.code).toBe("COMP");
    expect(compType.body.data.requiresApproval).toBe(false);

    const duplicateType = await request(app)
      .post("/api/v1/leave/types")
      .set(bearer(adminToken))
      .send({ name: "Compensation", code: "COMP" });
    expect(duplicateType.status).toBe(409);
    expect(duplicateType.body.code).toBe("LEAVE_TYPE_CODE_TAKEN");

    const employeeTypeForbidden = await request(app)
      .post("/api/v1/leave/types")
      .set(bearer(employeeToken))
      .send({ name: "Unauthorized", code: "NOPE" });
    expect(employeeTypeForbidden.status).toBe(403);

    const tempType = await request(app)
      .post("/api/v1/leave/types")
      .set(bearer(adminToken))
      .send({ name: "Temp Type", code: "TEMP" });
    expect(tempType.status).toBe(201);
    const tempTypeId = tempType.body.data.id as string;
    const patchedType = await request(app)
      .patch(`/api/v1/leave/types/${tempTypeId}`)
      .set(bearer(adminToken))
      .send({ description: "Temporary", isPaid: false });
    expect(patchedType.status).toBe(200);
    expect(patchedType.body.data.isPaid).toBe(false);
    const deletedType = await request(app)
      .delete(`/api/v1/leave/types/${tempTypeId}`)
      .set(bearer(adminToken));
    expect(deletedType.status).toBe(200);
    const getDeletedType = await request(app)
      .get(`/api/v1/leave/types/${tempTypeId}`)
      .set(bearer(adminToken));
    expect(getDeletedType.status).toBe(404);

    const createdWorkflow = await request(app)
      .post("/api/v1/workflows")
      .set(bearer(adminToken))
      .send({
        name: "Leave Approval",
        steps: [
          { role: "DEPARTMENT_MANAGER", name: "Manager review" },
          { role: "HR_MANAGER", name: "HR review" },
        ],
      });
    expect(createdWorkflow.status).toBe(201);
    workflowId = createdWorkflow.body.data.id as string;
    expect(createdWorkflow.body.data.steps).toHaveLength(2);

    const duplicateWorkflow = await request(app)
      .post("/api/v1/workflows")
      .set(bearer(adminToken))
      .send({ name: "Leave Approval", steps: [{ role: "HR_MANAGER" }] });
    expect(duplicateWorkflow.status).toBe(409);
    expect(duplicateWorkflow.body.code).toBe("WORKFLOW_NAME_TAKEN");

    const employeeWorkflowForbidden = await request(app)
      .get("/api/v1/workflows")
      .set(bearer(employeeToken));
    expect(employeeWorkflowForbidden.status).toBe(403);

    const patchedWorkflow = await request(app)
      .patch(`/api/v1/workflows/${workflowId}`)
      .set(bearer(adminToken))
      .send({ isActive: true });
    expect(patchedWorkflow.status).toBe(200);
    expect(patchedWorkflow.body.data.steps[1].role).toBe("HR_MANAGER");

    const tempWorkflow = await request(app)
      .post("/api/v1/workflows")
      .set(bearer(adminToken))
      .send({ name: "Temp Workflow", steps: [{ role: "HR_MANAGER" }] });
    expect(tempWorkflow.status).toBe(201);
    const tempWorkflowId = tempWorkflow.body.data.id as string;
    const deletedWorkflow = await request(app)
      .delete(`/api/v1/workflows/${tempWorkflowId}`)
      .set(bearer(adminToken));
    expect(deletedWorkflow.status).toBe(200);
    const workflowList = await request(app)
      .get("/api/v1/workflows")
      .set(bearer(adminToken));
    expect(workflowList.status).toBe(200);
    expect(workflowList.body.data).toHaveLength(1);
  });

  it("initializes and manages leave balances", async () => {
    const initialized = await request(app)
      .post("/api/v1/leave/balances/initialize")
      .set(bearer(adminToken))
      .send({ year: 2026 });
    expect(initialized.status).toBe(201);
    expect(initialized.body.data.employeeCount).toBe(4);
    expect(initialized.body.data.leaveTypeCount).toBe(5);
    expect(initialized.body.data.created).toBe(20);

    const initAgain = await request(app)
      .post("/api/v1/leave/balances/initialize")
      .set(bearer(adminToken))
      .send({ year: 2026 });
    expect(initAgain.status).toBe(201);
    expect(initAgain.body.data.created).toBe(0);

    const employeeInitForbidden = await request(app)
      .post("/api/v1/leave/balances/initialize")
      .set(bearer(employeeToken))
      .send({ year: 2026 });
    expect(employeeInitForbidden.status).toBe(403);

    const annualBalance = await prisma.leaveBalance.findUniqueOrThrow({
      where: {
        organizationId_employeeId_leaveTypeId_year: {
          organizationId,
          employeeId: employeeOneId,
          leaveTypeId: annualLeaveTypeId,
          year: 2026,
        },
      },
    });
    expect(Number(annualBalance.allocatedDays)).toBe(20);
    expect(Number(annualBalance.usedDays)).toBe(0);

    const updated = await request(app)
      .post("/api/v1/leave/balances")
      .set(bearer(adminToken))
      .send({
        employeeId: employeeOneId,
        leaveTypeId: annualLeaveTypeId,
        year: 2026,
        allocatedDays: 3,
      });
    expect(updated.status).toBe(200);
    expect(updated.body.data.allocatedDays).toBe(3);
    expect(updated.body.data.remainingDays).toBe(3);

    const myBalances = await request(app)
      .get("/api/v1/leave/balances/me?year=2026")
      .set(bearer(employeeToken));
    expect(myBalances.status).toBe(200);
    expect(myBalances.body.meta.total).toBe(5);
    const myAnnual = (myBalances.body.data as Array<{ leaveTypeId: string; allocatedDays: number }>).find(
      (item) => item.leaveTypeId === annualLeaveTypeId,
    );
    expect(myAnnual?.allocatedDays).toBe(3);

    const filtered = await request(app)
      .get(`/api/v1/leave/balances?year=2026&employeeId=${employeeOneId}&leaveTypeId=${annualLeaveTypeId}`)
      .set(bearer(adminToken));
    expect(filtered.status).toBe(200);
    expect(filtered.body.meta.total).toBe(1);
    expect(filtered.body.data[0].year).toBe(2026);
  });

  it("applies leave with working-day calculation and enforces multi-step approval", async () => {
    const applied = await request(app)
      .post("/api/v1/leave/requests")
      .set(bearer(employeeToken))
      .send({
        leaveTypeId: annualLeaveTypeId,
        startDate: "2026-03-02",
        endDate: "2026-03-04",
        reason: "Family trip",
      });
    expect(applied.status).toBe(201);
    pendingRequestId = applied.body.data.id as string;
    expect(applied.body.data.totalDays).toBe(2);
    expect(applied.body.data.status).toBe("PENDING");
    expect(applied.body.data.workflowId).toBe(workflowId);
    expect(applied.body.data.currentStep).toBe(0);
    expect(applied.body.data.currentStepRole).toBe("DEPARTMENT_MANAGER");

    const overlap = await request(app)
      .post("/api/v1/leave/requests")
      .set(bearer(employeeToken))
      .send({
        leaveTypeId: annualLeaveTypeId,
        startDate: "2026-03-04",
        endDate: "2026-03-05",
      });
    expect(overlap.status).toBe(409);
    expect(overlap.body.code).toBe("LEAVE_OVERLAP");

    const weekend = await request(app)
      .post("/api/v1/leave/requests")
      .set(bearer(employeeToken))
      .send({
        leaveTypeId: annualLeaveTypeId,
        startDate: "2026-03-07",
        endDate: "2026-03-08",
      });
    expect(weekend.status).toBe(400);
    expect(weekend.body.code).toBe("LEAVE_NO_WORKING_DAYS");

    const managerList = await request(app)
      .get("/api/v1/leave/requests?status=PENDING")
      .set(bearer(managerToken));
    expect(managerList.status).toBe(200);
    expect(
      (managerList.body.data as Array<{ id: string }>).some((item) => item.id === pendingRequestId),
    ).toBe(true);

    const stepOne = await request(app)
      .post(`/api/v1/leave/requests/${pendingRequestId}/approve`)
      .set(bearer(managerToken))
      .send({ note: "Approved by manager" });
    expect(stepOne.status).toBe(200);
    expect(stepOne.body.data.status).toBe("PENDING");
    expect(stepOne.body.data.currentStep).toBe(1);
    expect(stepOne.body.data.currentStepRole).toBe("HR_MANAGER");

    const repeatStep = await request(app)
      .post(`/api/v1/leave/requests/${pendingRequestId}/approve`)
      .set(bearer(managerToken))
      .send({});
    expect(repeatStep.status).toBe(403);
    expect(repeatStep.body.code).toBe("LEAVE_STEP_NOT_AUTHORIZED");

    const adminNotStep = await request(app)
      .post(`/api/v1/leave/requests/${pendingRequestId}/approve`)
      .set(bearer(adminToken))
      .send({});
    expect(adminNotStep.status).toBe(403);
    expect(adminNotStep.body.code).toBe("LEAVE_STEP_NOT_AUTHORIZED");

    const finalApproval = await request(app)
      .post(`/api/v1/leave/requests/${pendingRequestId}/approve`)
      .set(bearer(hrToken))
      .send({ note: "Approved by HR" });
    expect(finalApproval.status).toBe(200);
    expect(finalApproval.body.data.status).toBe("APPROVED");
    expect(finalApproval.body.data.reviewNote).toBe("Approved by HR");

    const balanceAfterApproval = await prisma.leaveBalance.findUniqueOrThrow({
      where: {
        organizationId_employeeId_leaveTypeId_year: {
          organizationId,
          employeeId: employeeOneId,
          leaveTypeId: annualLeaveTypeId,
          year: 2026,
        },
      },
    });
    expect(Number(balanceAfterApproval.usedDays)).toBe(2);

    const employeeNotifications = await prisma.notification.count({
      where: { organizationId, userId: employeeUserId, type: "LEAVE_APPROVED" },
    });
    const managerNotifications = await prisma.notification.count({
      where: { organizationId, userId: managerUserId, type: "LEAVE_REQUESTED" },
    });
    expect(employeeNotifications).toBeGreaterThan(0);
    expect(managerNotifications).toBeGreaterThan(0);

    const rejectApproved = await request(app)
      .post(`/api/v1/leave/requests/${pendingRequestId}/reject`)
      .set(bearer(managerToken))
      .send({});
    expect(rejectApproved.status).toBe(409);
    expect(rejectApproved.body.code).toBe("LEAVE_REQUEST_NOT_PENDING");

    const cancelApproved = await request(app)
      .post(`/api/v1/leave/requests/${pendingRequestId}/cancel`)
      .set(bearer(employeeToken));
    expect(cancelApproved.status).toBe(200);
    expect(cancelApproved.body.data.status).toBe("CANCELLED");

    const balanceAfterCancel = await prisma.leaveBalance.findUniqueOrThrow({
      where: {
        organizationId_employeeId_leaveTypeId_year: {
          organizationId,
          employeeId: employeeOneId,
          leaveTypeId: annualLeaveTypeId,
          year: 2026,
        },
      },
    });
    expect(Number(balanceAfterCancel.usedDays)).toBe(0);

    const cancelAgain = await request(app)
      .post(`/api/v1/leave/requests/${pendingRequestId}/cancel`)
      .set(bearer(employeeToken));
    expect(cancelAgain.status).toBe(409);
    expect(cancelAgain.body.code).toBe("LEAVE_REQUEST_NOT_CANCELABLE");

    const insufficient = await request(app)
      .post("/api/v1/leave/requests")
      .set(bearer(employeeToken))
      .send({
        leaveTypeId: annualLeaveTypeId,
        startDate: "2026-04-13",
        endDate: "2026-04-16",
      });
    expect(insufficient.status).toBe(400);
    expect(insufficient.body.code).toBe("LEAVE_BALANCE_INSUFFICIENT");

    const typeInUse = await request(app)
      .delete(`/api/v1/leave/types/${annualLeaveTypeId}`)
      .set(bearer(adminToken));
    expect(typeInUse.status).toBe(409);
    expect(typeInUse.body.code).toBe("LEAVE_TYPE_IN_USE");

    const workflowInUse = await request(app)
      .delete(`/api/v1/workflows/${workflowId}`)
      .set(bearer(adminToken));
    expect(workflowInUse.status).toBe(409);
    expect(workflowInUse.body.code).toBe("WORKFLOW_IN_USE");
  });

  it("handles rejection, auto-approved leave and employee scoping", async () => {
    const casualRequest = await request(app)
      .post("/api/v1/leave/requests")
      .set(bearer(employeeToken))
      .send({
        leaveTypeId: casualLeaveTypeId,
        startDate: "2026-04-06",
        endDate: "2026-04-06",
        reason: "Personal errand",
      });
    expect(casualRequest.status).toBe(201);
    rejectedRequestId = casualRequest.body.data.id as string;
    expect(casualRequest.body.data.totalDays).toBe(1);

    const rejected = await request(app)
      .post(`/api/v1/leave/requests/${rejectedRequestId}/reject`)
      .set(bearer(managerToken))
      .send({ note: "Busy week" });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.status).toBe("REJECTED");
    expect(rejected.body.data.reviewNote).toBe("Busy week");

    const rejectedBalance = await prisma.leaveBalance.findUniqueOrThrow({
      where: {
        organizationId_employeeId_leaveTypeId_year: {
          organizationId,
          employeeId: employeeOneId,
          leaveTypeId: casualLeaveTypeId,
          year: 2026,
        },
      },
    });
    expect(Number(rejectedBalance.usedDays)).toBe(0);

    const cancelRejected = await request(app)
      .post(`/api/v1/leave/requests/${rejectedRequestId}/cancel`)
      .set(bearer(employeeToken));
    expect(cancelRejected.status).toBe(409);
    expect(cancelRejected.body.code).toBe("LEAVE_REQUEST_NOT_CANCELABLE");

    const autoApproved = await request(app)
      .post("/api/v1/leave/requests")
      .set(bearer(employeeToken))
      .send({
        leaveTypeId: compLeaveTypeId,
        startDate: "2026-04-10",
        endDate: "2026-04-10",
      });
    expect(autoApproved.status).toBe(201);
    expect(autoApproved.body.data.status).toBe("APPROVED");
    expect(autoApproved.body.data.workflowId).toBeNull();
    expect(autoApproved.body.data.reviewedAt).not.toBeNull();

    const compBalance = await prisma.leaveBalance.findUniqueOrThrow({
      where: {
        organizationId_employeeId_leaveTypeId_year: {
          organizationId,
          employeeId: employeeOneId,
          leaveTypeId: compLeaveTypeId,
          year: 2026,
        },
      },
    });
    expect(Number(compBalance.usedDays)).toBe(1);

    const autoApprovedId = autoApproved.body.data.id as string;
    const cancelAuto = await request(app)
      .post(`/api/v1/leave/requests/${autoApprovedId}/cancel`)
      .set(bearer(employeeToken));
    expect(cancelAuto.status).toBe(200);
    const compBalanceAfter = await prisma.leaveBalance.findUniqueOrThrow({
      where: { id: compBalance.id },
    });
    expect(Number(compBalanceAfter.usedDays)).toBe(0);

    const otherRequest = await prisma.leaveRequest.create({
      data: {
        organizationId,
        employeeId: otherEmployeeId,
        leaveTypeId: casualLeaveTypeId,
        startDate: new Date("2026-05-04"),
        endDate: new Date("2026-05-04"),
        totalDays: 1,
        reason: "Other department request",
        status: "PENDING",
      },
    });
    otherRequestId = otherRequest.id;

    const myRequests = await request(app)
      .get("/api/v1/leave/requests/me?limit=20")
      .set(bearer(employeeToken));
    expect(myRequests.status).toBe(200);
    expect(
      (myRequests.body.data as Array<{ id: string }>).some((item) => item.id === otherRequestId),
    ).toBe(false);

    const employeeReadOther = await request(app)
      .get(`/api/v1/leave/requests/${otherRequestId}`)
      .set(bearer(employeeToken));
    expect(employeeReadOther.status).toBe(404);

    const managerReadOther = await request(app)
      .get(`/api/v1/leave/requests/${otherRequestId}`)
      .set(bearer(managerToken));
    expect(managerReadOther.status).toBe(404);

    const managerList = await request(app)
      .get("/api/v1/leave/requests?limit=50")
      .set(bearer(managerToken));
    expect(managerList.status).toBe(200);
    const managerItems = managerList.body.data as Array<{ id: string }>;
    expect(managerItems.some((item) => item.id === rejectedRequestId)).toBe(true);
    expect(managerItems.some((item) => item.id === otherRequestId)).toBe(false);

    const adminReadOther = await request(app)
      .get(`/api/v1/leave/requests/${otherRequestId}`)
      .set(bearer(adminToken));
    expect(adminReadOther.status).toBe(200);
    expect(adminReadOther.body.data.employeeId).toBe(otherEmployeeId);
  });
});
