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
const adminEmail = `perf-admin-${unique}@example.test`;
const managerEmail = `perf-manager-${unique}@example.test`;
const employeeAEmail = `perf-emp-a-${unique}@example.test`;
const employeeBEmail = `perf-emp-b-${unique}@example.test`;

let organizationId = "";
let adminToken = "";
let managerToken = "";
let empAToken = "";
let empBToken = "";
let deptAId = "";
let deptBId = "";
let managerEmployeeId = "";
let empAId = "";
let empBId = "";
let reviewAId = "";
let reviewBId = "";
let goalAId = "";
let goalBId = "";
let feedbackAId = "";
let feedbackBId = "";

function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

describe("performance reviews, goals and feedback with scopes", () => {
  afterAll(async () => {
    if (organizationId) {
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
    await prisma.user.deleteMany({
      where: {
        email: { in: [adminEmail, managerEmail, employeeAEmail, employeeBEmail] },
      },
    });
    await prisma.$disconnect();
  });

  it("gates performance by plan and creates draft reviews with validation", async () => {
    const register = await request(app).post("/api/v1/auth/register").send({
      name: "Perf Admin",
      email: adminEmail,
      password,
      organizationName: `Perf Org ${unique}`,
    });
    expect(register.status).toBe(201);
    adminToken = register.body.data.accessToken as string;
    organizationId = register.body.data.organization.id as string;

    const freeDenied = await request(app)
      .get("/api/v1/performance/reviews")
      .set(bearer(adminToken));
    expect(freeDenied.status).toBe(403);
    expect(freeDenied.body.code).toBe("FEATURE_NOT_AVAILABLE");

    const growthPlan = await prisma.plan.findUniqueOrThrow({ where: { code: "GROWTH" } });
    await prisma.subscription.update({
      where: { organizationId },
      data: { planId: growthPlan.id },
    });

    const passwordHash = await hashPassword(password);
    const managerUser = await prisma.user.create({
      data: {
        email: managerEmail,
        name: "Perf Manager",
        passwordHash,
        role: "DEPARTMENT_MANAGER",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });
    const empAUser = await prisma.user.create({
      data: {
        email: employeeAEmail,
        name: "Perf Employee A",
        passwordHash,
        role: "EMPLOYEE",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });
    const empBUser = await prisma.user.create({
      data: {
        email: employeeBEmail,
        name: "Perf Employee B",
        passwordHash,
        role: "EMPLOYEE",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });
    managerToken = (
      await signAccessToken({
        userId: managerUser.id,
        organizationId,
        role: "DEPARTMENT_MANAGER",
      })
    ).token;
    empAToken = (
      await signAccessToken({ userId: empAUser.id, organizationId, role: "EMPLOYEE" })
    ).token;
    empBToken = (
      await signAccessToken({ userId: empBUser.id, organizationId, role: "EMPLOYEE" })
    ).token;

    const deptA = await prisma.department.create({
      data: { organizationId, name: "Engineering" },
    });
    deptAId = deptA.id;
    const deptB = await prisma.department.create({
      data: { organizationId, name: "Sales" },
    });
    deptBId = deptB.id;

    const managerEmployee = await prisma.employee.create({
      data: {
        organizationId,
        userId: managerUser.id,
        employeeCode: "PM001",
        firstName: "Perf",
        lastName: "Manager",
        dateOfJoining: new Date("2024-01-01"),
        departmentId: deptAId,
      },
    });
    managerEmployeeId = managerEmployee.id;
    const empA = await prisma.employee.create({
      data: {
        organizationId,
        userId: empAUser.id,
        employeeCode: "PE001",
        firstName: "Perf",
        lastName: "EmployeeA",
        dateOfJoining: new Date("2024-01-01"),
        departmentId: deptAId,
        managerId: managerEmployeeId,
      },
    });
    empAId = empA.id;
    const empB = await prisma.employee.create({
      data: {
        organizationId,
        userId: empBUser.id,
        employeeCode: "PE002",
        firstName: "Perf",
        lastName: "EmployeeB",
        dateOfJoining: new Date("2024-01-01"),
        departmentId: deptBId,
      },
    });
    empBId = empB.id;

    const employeeListDenied = await request(app)
      .get("/api/v1/performance/reviews")
      .set(bearer(empAToken));
    expect(employeeListDenied.status).toBe(403);

    const employeeCreateDenied = await request(app)
      .post("/api/v1/performance/reviews")
      .set(bearer(empAToken))
      .send({
        employeeId: empAId,
        cycleName: "2026 H1",
        periodStart: "2026-01-01",
        periodEnd: "2026-06-30",
      });
    expect(employeeCreateDenied.status).toBe(403);

    const invalidRange = await request(app)
      .post("/api/v1/performance/reviews")
      .set(bearer(adminToken))
      .send({
        employeeId: empAId,
        cycleName: "2026 H1",
        periodStart: "2026-06-30",
        periodEnd: "2026-01-01",
      });
    expect(invalidRange.status).toBe(400);
    expect(invalidRange.body.code).toBe("VALIDATION_ERROR");

    const createA = await request(app)
      .post("/api/v1/performance/reviews")
      .set(bearer(adminToken))
      .send({
        employeeId: empAId,
        cycleName: "2026 H1",
        periodStart: "2026-01-01",
        periodEnd: "2026-06-30",
        overallRating: 4,
        strengths: "Strong delivery",
        areasForImprovement: "Documentation",
      });
    expect(createA.status).toBe(201);
    reviewAId = createA.body.data.id as string;
    expect(createA.body.data.status).toBe("DRAFT");
    expect(createA.body.data.periodStart).toBe("2026-01-01");
    expect(createA.body.data.employee.fullName).toBe("Perf EmployeeA");
    expect(createA.body.data.reviewer.email).toBe(adminEmail);

    const draftHiddenList = await request(app)
      .get("/api/v1/performance/reviews/me")
      .set(bearer(empAToken));
    expect(draftHiddenList.status).toBe(200);
    expect(draftHiddenList.body.meta.total).toBe(0);

    const draftHiddenDetail = await request(app)
      .get(`/api/v1/performance/reviews/${reviewAId}`)
      .set(bearer(empAToken));
    expect(draftHiddenDetail.status).toBe(404);
    expect(draftHiddenDetail.body.code).toBe("PERFORMANCE_REVIEW_NOT_FOUND");

    const createB = await request(app)
      .post("/api/v1/performance/reviews")
      .set(bearer(adminToken))
      .send({
        employeeId: empBId,
        cycleName: "2026 H1",
        periodStart: "2026-01-01",
        periodEnd: "2026-06-30",
      });
    expect(createB.status).toBe(201);
    reviewBId = createB.body.data.id as string;
  });

  it("applies manager scope and enforces the review lifecycle", async () => {
    const managerList = await request(app)
      .get("/api/v1/performance/reviews")
      .set(bearer(managerToken));
    expect(managerList.status).toBe(200);
    expect(managerList.body.meta.total).toBe(1);
    expect(managerList.body.data[0].id).toBe(reviewAId);

    const managerOutOfScopeCreate = await request(app)
      .post("/api/v1/performance/reviews")
      .set(bearer(managerToken))
      .send({
        employeeId: empBId,
        cycleName: "2026 H1",
        periodStart: "2026-01-01",
        periodEnd: "2026-06-30",
      });
    expect(managerOutOfScopeCreate.status).toBe(403);
    expect(managerOutOfScopeCreate.body.code).toBe("PERFORMANCE_SCOPE_FORBIDDEN");

    const managerOutOfScopeGet = await request(app)
      .get(`/api/v1/performance/reviews/${reviewBId}`)
      .set(bearer(managerToken));
    expect(managerOutOfScopeGet.status).toBe(404);

    const updated = await request(app)
      .patch(`/api/v1/performance/reviews/${reviewAId}`)
      .set(bearer(managerToken))
      .send({ overallRating: 5, comments: "Updated comments" });
    expect(updated.status).toBe(200);
    expect(updated.body.data.overallRating).toBe(5);
    expect(updated.body.data.comments).toBe("Updated comments");

    const submitted = await request(app)
      .post(`/api/v1/performance/reviews/${reviewAId}/submit`)
      .set(bearer(managerToken));
    expect(submitted.status).toBe(200);
    expect(submitted.body.data.status).toBe("SUBMITTED");
    expect(submitted.body.data.submittedAt).not.toBeNull();

    const editSubmitted = await request(app)
      .patch(`/api/v1/performance/reviews/${reviewAId}`)
      .set(bearer(managerToken))
      .send({ comments: "Should fail" });
    expect(editSubmitted.status).toBe(409);
    expect(editSubmitted.body.code).toBe("PERFORMANCE_REVIEW_INVALID_STATE");

    const completed = await request(app)
      .post(`/api/v1/performance/reviews/${reviewAId}/complete`)
      .set(bearer(managerToken));
    expect(completed.status).toBe(200);
    expect(completed.body.data.status).toBe("COMPLETED");
    expect(completed.body.data.completedAt).not.toBeNull();

    const completeAgain = await request(app)
      .post(`/api/v1/performance/reviews/${reviewAId}/complete`)
      .set(bearer(managerToken));
    expect(completeAgain.status).toBe(409);
    expect(completeAgain.body.code).toBe("PERFORMANCE_REVIEW_INVALID_STATE");

    const selfList = await request(app)
      .get("/api/v1/performance/reviews/me")
      .set(bearer(empAToken));
    expect(selfList.status).toBe(200);
    expect(selfList.body.meta.total).toBe(1);
    expect(selfList.body.data[0].id).toBe(reviewAId);

    const selfDetail = await request(app)
      .get(`/api/v1/performance/reviews/${reviewAId}`)
      .set(bearer(empAToken));
    expect(selfDetail.status).toBe(200);
    expect(selfDetail.body.data.status).toBe("COMPLETED");

    const otherSelfList = await request(app)
      .get("/api/v1/performance/reviews/me")
      .set(bearer(empBToken));
    expect(otherSelfList.status).toBe(200);
    expect(otherSelfList.body.meta.total).toBe(0);

    const deleteDraft = await request(app)
      .delete(`/api/v1/performance/reviews/${reviewBId}`)
      .set(bearer(adminToken));
    expect(deleteDraft.status).toBe(200);

    const deleteCompleted = await request(app)
      .delete(`/api/v1/performance/reviews/${reviewAId}`)
      .set(bearer(adminToken));
    expect(deleteCompleted.status).toBe(409);
    expect(deleteCompleted.body.code).toBe("PERFORMANCE_REVIEW_INVALID_STATE");
  });

  it("creates goals within scope and lets employees update only their own progress", async () => {
    const invalidProgress = await request(app)
      .post("/api/v1/performance/goals")
      .set(bearer(managerToken))
      .send({ employeeId: empAId, title: "Broken Goal", progress: 150 });
    expect(invalidProgress.status).toBe(400);
    expect(invalidProgress.body.code).toBe("VALIDATION_ERROR");

    const employeeCreateDenied = await request(app)
      .post("/api/v1/performance/goals")
      .set(bearer(empAToken))
      .send({ employeeId: empAId, title: "Self Goal" });
    expect(employeeCreateDenied.status).toBe(403);

    const createdA = await request(app)
      .post("/api/v1/performance/goals")
      .set(bearer(managerToken))
      .send({
        employeeId: empAId,
        title: "Ship performance module",
        description: "Complete backend endpoints",
        dueDate: "2026-12-31",
      });
    expect(createdA.status).toBe(201);
    goalAId = createdA.body.data.id as string;
    expect(createdA.body.data.status).toBe("NOT_STARTED");
    expect(createdA.body.data.progress).toBe(0);
    expect(createdA.body.data.dueDate).toBe("2026-12-31");
    expect(createdA.body.data.createdBy.email).toBe(managerEmail);
    expect(createdA.body.data.employee.department.id).toBe(deptAId);

    const managerOutOfScope = await request(app)
      .post("/api/v1/performance/goals")
      .set(bearer(managerToken))
      .send({ employeeId: empBId, title: "Out of scope goal" });
    expect(managerOutOfScope.status).toBe(403);
    expect(managerOutOfScope.body.code).toBe("PERFORMANCE_SCOPE_FORBIDDEN");

    const createdB = await request(app)
      .post("/api/v1/performance/goals")
      .set(bearer(adminToken))
      .send({
        employeeId: empBId,
        title: "Close sales deals",
        progress: 100,
        dueDate: "2026-09-30",
      });
    expect(createdB.status).toBe(201);
    goalBId = createdB.body.data.id as string;
    expect(createdB.body.data.status).toBe("COMPLETED");
    expect(createdB.body.data.progress).toBe(100);

    const selfGoals = await request(app)
      .get("/api/v1/performance/goals/me")
      .set(bearer(empAToken));
    expect(selfGoals.status).toBe(200);
    expect(selfGoals.body.meta.total).toBe(1);
    expect(selfGoals.body.data[0].id).toBe(goalAId);

    const progressHalf = await request(app)
      .patch(`/api/v1/performance/goals/${goalAId}/progress`)
      .set(bearer(empAToken))
      .send({ progress: 50 });
    expect(progressHalf.status).toBe(200);
    expect(progressHalf.body.data.progress).toBe(50);
    expect(progressHalf.body.data.status).toBe("IN_PROGRESS");

    const progressInvalid = await request(app)
      .patch(`/api/v1/performance/goals/${goalAId}/progress`)
      .set(bearer(empAToken))
      .send({ progress: 101 });
    expect(progressInvalid.status).toBe(400);
    expect(progressInvalid.body.code).toBe("VALIDATION_ERROR");

    const foreignProgress = await request(app)
      .patch(`/api/v1/performance/goals/${goalBId}/progress`)
      .set(bearer(empAToken))
      .send({ progress: 20 });
    expect(foreignProgress.status).toBe(404);
    expect(foreignProgress.body.code).toBe("PERFORMANCE_GOAL_NOT_FOUND");

    const foreignGet = await request(app)
      .get(`/api/v1/performance/goals/${goalBId}`)
      .set(bearer(empAToken));
    expect(foreignGet.status).toBe(404);

    const ownGet = await request(app)
      .get(`/api/v1/performance/goals/${goalAId}`)
      .set(bearer(empAToken));
    expect(ownGet.status).toBe(200);
    expect(ownGet.body.data.progress).toBe(50);
  });

  it("scopes manager goal management and restricts cancelled goal updates", async () => {
    const managerList = await request(app)
      .get("/api/v1/performance/goals")
      .set(bearer(managerToken));
    expect(managerList.status).toBe(200);
    expect(managerList.body.meta.total).toBe(1);
    expect(managerList.body.data[0].id).toBe(goalAId);

    const managerOutOfScopeGet = await request(app)
      .get(`/api/v1/performance/goals/${goalBId}`)
      .set(bearer(managerToken));
    expect(managerOutOfScopeGet.status).toBe(404);

    const cancelled = await request(app)
      .patch(`/api/v1/performance/goals/${goalAId}`)
      .set(bearer(managerToken))
      .send({ status: "CANCELLED", description: "No longer needed" });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe("CANCELLED");
    expect(cancelled.body.data.description).toBe("No longer needed");

    const cancelledProgress = await request(app)
      .patch(`/api/v1/performance/goals/${goalAId}/progress`)
      .set(bearer(empAToken))
      .send({ progress: 75 });
    expect(cancelledProgress.status).toBe(409);
    expect(cancelledProgress.body.code).toBe("PERFORMANCE_GOAL_INVALID_STATE");

    const completedProgress = await request(app)
      .patch(`/api/v1/performance/goals/${goalAId}`)
      .set(bearer(adminToken))
      .send({ progress: 100 });
    expect(completedProgress.status).toBe(200);
    expect(completedProgress.body.data.status).toBe("COMPLETED");
    expect(completedProgress.body.data.progress).toBe(100);

    const adminReopen = await request(app)
      .patch(`/api/v1/performance/goals/${goalBId}`)
      .set(bearer(adminToken))
      .send({ progress: 25 });
    expect(adminReopen.status).toBe(200);
    expect(adminReopen.body.data.status).toBe("IN_PROGRESS");
    expect(adminReopen.body.data.progress).toBe(25);

    const deptFiltered = await request(app)
      .get(`/api/v1/performance/goals?departmentId=${deptBId}`)
      .set(bearer(adminToken));
    expect(deptFiltered.status).toBe(200);
    expect(deptFiltered.body.meta.total).toBe(1);
    expect(deptFiltered.body.data[0].id).toBe(goalBId);

    const tempGoal = await request(app)
      .post("/api/v1/performance/goals")
      .set(bearer(adminToken))
      .send({ employeeId: empBId, title: "Temporary goal" });
    expect(tempGoal.status).toBe(201);
    const tempGoalId = tempGoal.body.data.id as string;
    const deleted = await request(app)
      .delete(`/api/v1/performance/goals/${tempGoalId}`)
      .set(bearer(adminToken));
    expect(deleted.status).toBe(200);
    const deletedGet = await request(app)
      .get(`/api/v1/performance/goals/${tempGoalId}`)
      .set(bearer(adminToken));
    expect(deletedGet.status).toBe(404);
  });

  it("creates feedback within scope with validation and self visibility", async () => {
    const invalidContent = await request(app)
      .post("/api/v1/performance/feedback")
      .set(bearer(managerToken))
      .send({ employeeId: empAId, content: "   " });
    expect(invalidContent.status).toBe(400);
    expect(invalidContent.body.code).toBe("VALIDATION_ERROR");

    const employeeCreateDenied = await request(app)
      .post("/api/v1/performance/feedback")
      .set(bearer(empAToken))
      .send({ employeeId: empAId, content: "Cannot create" });
    expect(employeeCreateDenied.status).toBe(403);

    const createA = await request(app)
      .post("/api/v1/performance/feedback")
      .set(bearer(managerToken))
      .send({
        employeeId: empAId,
        reviewId: reviewAId,
        type: "PRAISE",
        content: "Excellent ownership during the cycle",
      });
    expect(createA.status).toBe(201);
    feedbackAId = createA.body.data.id as string;
    expect(createA.body.data.type).toBe("PRAISE");
    expect(createA.body.data.author.email).toBe(managerEmail);
    expect(createA.body.data.review.id).toBe(reviewAId);

    const managerOutOfScope = await request(app)
      .post("/api/v1/performance/feedback")
      .set(bearer(managerToken))
      .send({ employeeId: empBId, content: "Out of scope feedback" });
    expect(managerOutOfScope.status).toBe(403);
    expect(managerOutOfScope.body.code).toBe("PERFORMANCE_SCOPE_FORBIDDEN");

    const mismatchedReview = await request(app)
      .post("/api/v1/performance/feedback")
      .set(bearer(adminToken))
      .send({ employeeId: empBId, reviewId: reviewAId, content: "Wrong review" });
    expect(mismatchedReview.status).toBe(404);
    expect(mismatchedReview.body.code).toBe("PERFORMANCE_REVIEW_NOT_FOUND");

    const createB = await request(app)
      .post("/api/v1/performance/feedback")
      .set(bearer(adminToken))
      .send({ employeeId: empBId, type: "CONSTRUCTIVE", content: "Improve pipeline hygiene" });
    expect(createB.status).toBe(201);
    feedbackBId = createB.body.data.id as string;

    const selfList = await request(app)
      .get("/api/v1/performance/feedback/me")
      .set(bearer(empAToken));
    expect(selfList.status).toBe(200);
    expect(selfList.body.meta.total).toBe(1);
    expect(selfList.body.data[0].id).toBe(feedbackAId);

    const ownDetail = await request(app)
      .get(`/api/v1/performance/feedback/${feedbackAId}`)
      .set(bearer(empAToken));
    expect(ownDetail.status).toBe(200);
    expect(ownDetail.body.data.content).toBe("Excellent ownership during the cycle");

    const foreignDetail = await request(app)
      .get(`/api/v1/performance/feedback/${feedbackBId}`)
      .set(bearer(empAToken));
    expect(foreignDetail.status).toBe(404);
    expect(foreignDetail.body.code).toBe("PERFORMANCE_FEEDBACK_NOT_FOUND");

    const employeeListDenied = await request(app)
      .get("/api/v1/performance/feedback")
      .set(bearer(empAToken));
    expect(employeeListDenied.status).toBe(403);

    const managerList = await request(app)
      .get("/api/v1/performance/feedback")
      .set(bearer(managerToken));
    expect(managerList.status).toBe(200);
    expect(managerList.body.meta.total).toBe(1);
    expect(managerList.body.data[0].id).toBe(feedbackAId);

    const filtered = await request(app)
      .get("/api/v1/performance/feedback?type=CONSTRUCTIVE")
      .set(bearer(adminToken));
    expect(filtered.status).toBe(200);
    expect(filtered.body.meta.total).toBe(1);
    expect(filtered.body.data[0].id).toBe(feedbackBId);
  });

  it("updates and deletes feedback within scope", async () => {
    const updated = await request(app)
      .patch(`/api/v1/performance/feedback/${feedbackAId}`)
      .set(bearer(managerToken))
      .send({ type: "GENERAL", content: "Updated feedback content" });
    expect(updated.status).toBe(200);
    expect(updated.body.data.type).toBe("GENERAL");
    expect(updated.body.data.content).toBe("Updated feedback content");

    const outOfScopeUpdate = await request(app)
      .patch(`/api/v1/performance/feedback/${feedbackBId}`)
      .set(bearer(managerToken))
      .send({ content: "Should fail" });
    expect(outOfScopeUpdate.status).toBe(403);
    expect(outOfScopeUpdate.body.code).toBe("PERFORMANCE_SCOPE_FORBIDDEN");

    const deleted = await request(app)
      .delete(`/api/v1/performance/feedback/${feedbackAId}`)
      .set(bearer(managerToken));
    expect(deleted.status).toBe(200);

    const selfList = await request(app)
      .get("/api/v1/performance/feedback/me")
      .set(bearer(empAToken));
    expect(selfList.status).toBe(200);
    expect(selfList.body.meta.total).toBe(0);

    const deletedRead = await request(app)
      .get(`/api/v1/performance/feedback/${feedbackAId}`)
      .set(bearer(adminToken));
    expect(deletedRead.status).toBe(404);

    const adminDeleted = await request(app)
      .delete(`/api/v1/performance/feedback/${feedbackBId}`)
      .set(bearer(adminToken));
    expect(adminDeleted.status).toBe(200);

    const reviewDetail = await request(app)
      .get(`/api/v1/performance/reviews/${reviewAId}`)
      .set(bearer(adminToken));
    expect(reviewDetail.status).toBe(200);
    expect(reviewDetail.body.data.feedbackCount).toBe(0);
    expect(deptAId).toBeTruthy();
    expect(deptBId).toBeTruthy();
    expect(managerEmployeeId).toBeTruthy();
  });
});
