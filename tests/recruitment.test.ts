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
const adminEmail = `recruit-admin-${unique}@example.test`;
const employeeEmail = `recruit-employee-${unique}@example.test`;

let organizationId = "";
let adminToken = "";
let employeeToken = "";
let departmentId = "";
let designationId = "";
let jobOneId = "";
let closedJobId = "";
let applicantOneId = "";
let applicantTwoId = "";
let applicantThreeId = "";

function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

describe("recruitment job openings, applicants, stages and funnel", () => {
  afterAll(async () => {
    if (organizationId) {
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
    await prisma.user.deleteMany({ where: { email: { in: [adminEmail, employeeEmail] } } });
    await prisma.$disconnect();
  });

  it("gates recruitment by plan and manages job openings", async () => {
    const register = await request(app).post("/api/v1/auth/register").send({
      name: "Recruit Admin",
      email: adminEmail,
      password,
      organizationName: `Recruit Org ${unique}`,
    });
    expect(register.status).toBe(201);
    adminToken = register.body.data.accessToken as string;
    organizationId = register.body.data.organization.id as string;

    const freeDenied = await request(app)
      .get("/api/v1/recruitment/jobs")
      .set(bearer(adminToken));
    expect(freeDenied.status).toBe(403);
    expect(freeDenied.body.code).toBe("FEATURE_NOT_AVAILABLE");

    const growthPlan = await prisma.plan.findUniqueOrThrow({ where: { code: "GROWTH" } });
    await prisma.subscription.update({
      where: { organizationId },
      data: { planId: growthPlan.id },
    });

    const passwordHash = await hashPassword(password);
    const employeeUser = await prisma.user.create({
      data: {
        email: employeeEmail,
        name: "Recruit Employee",
        passwordHash,
        role: "EMPLOYEE",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });
    employeeToken = (
      await signAccessToken({ userId: employeeUser.id, organizationId, role: "EMPLOYEE" })
    ).token;

    const department = await prisma.department.create({
      data: { organizationId, name: "Engineering" },
    });
    departmentId = department.id;
    const designation = await prisma.designation.create({
      data: { organizationId, title: "Senior Engineer", level: "L5" },
    });
    designationId = designation.id;

    const employeeListDenied = await request(app)
      .get("/api/v1/recruitment/jobs")
      .set(bearer(employeeToken));
    expect(employeeListDenied.status).toBe(403);
    const employeeCreateDenied = await request(app)
      .post("/api/v1/recruitment/jobs")
      .set(bearer(employeeToken))
      .send({ title: "Nope", description: "Nope" });
    expect(employeeCreateDenied.status).toBe(403);

    const invalidRange = await request(app)
      .post("/api/v1/recruitment/jobs")
      .set(bearer(adminToken))
      .send({
        title: "Broken Salary Job",
        description: "Invalid salary range",
        salaryMinCents: 500000,
        salaryMaxCents: 100000,
      });
    expect(invalidRange.status).toBe(400);
    expect(invalidRange.body.code).toBe("VALIDATION_ERROR");

    const badDepartment = await request(app)
      .post("/api/v1/recruitment/jobs")
      .set(bearer(adminToken))
      .send({ title: "Bad Dept Job", description: "Missing dept", departmentId: "missing-dept" });
    expect(badDepartment.status).toBe(404);
    expect(badDepartment.body.code).toBe("DEPARTMENT_NOT_FOUND");

    const badDesignation = await request(app)
      .post("/api/v1/recruitment/jobs")
      .set(bearer(adminToken))
      .send({ title: "Bad Desig Job", description: "Missing desig", designationId: "missing-desig" });
    expect(badDesignation.status).toBe(404);
    expect(badDesignation.body.code).toBe("DESIGNATION_NOT_FOUND");

    const created = await request(app)
      .post("/api/v1/recruitment/jobs")
      .set(bearer(adminToken))
      .send({
        title: "Senior Backend Engineer",
        departmentId,
        designationId,
        location: "Remote",
        employmentType: "FULL_TIME",
        description: "Build reliable APIs",
        requirements: "Node.js, TypeScript, PostgreSQL",
        salaryMinCents: 8000000,
        salaryMaxCents: 12000000,
        currency: "usd",
        vacancies: 2,
        closingDate: "2026-12-31",
      });
    expect(created.status).toBe(201);
    jobOneId = created.body.data.id as string;
    expect(created.body.data.title).toBe("Senior Backend Engineer");
    expect(created.body.data.currency).toBe("USD");
    expect(created.body.data.status).toBe("OPEN");
    expect(created.body.data.closingDate).toBe("2026-12-31");
    expect(created.body.data.department.name).toBe("Engineering");
    expect(created.body.data.designation.title).toBe("Senior Engineer");
    expect(created.body.data.openedBy.email).toBe(adminEmail);
    expect(created.body.data.applicantCount).toBe(0);

    const updated = await request(app)
      .patch(`/api/v1/recruitment/jobs/${jobOneId}`)
      .set(bearer(adminToken))
      .send({
        title: "Staff Backend Engineer",
        status: "ON_HOLD",
        closingDate: null,
        salaryMaxCents: 11000000,
      });
    expect(updated.status).toBe(200);
    expect(updated.body.data.title).toBe("Staff Backend Engineer");
    expect(updated.body.data.status).toBe("ON_HOLD");
    expect(updated.body.data.closingDate).toBeNull();
    expect(updated.body.data.salaryMaxCents).toBe(11000000);

    const invalidUpdateRange = await request(app)
      .patch(`/api/v1/recruitment/jobs/${jobOneId}`)
      .set(bearer(adminToken))
      .send({ salaryMinCents: 20000000 });
    expect(invalidUpdateRange.status).toBe(400);
    expect(invalidUpdateRange.body.code).toBe("VALIDATION_ERROR");

    const closedJob = await request(app)
      .post("/api/v1/recruitment/jobs")
      .set(bearer(adminToken))
      .send({
        title: "Product Designer",
        description: "Design the product",
        status: "CLOSED",
        vacancies: 1,
      });
    expect(closedJob.status).toBe(201);
    closedJobId = closedJob.body.data.id as string;

    const tempJob = await request(app)
      .post("/api/v1/recruitment/jobs")
      .set(bearer(adminToken))
      .send({ title: "Temporary Role", description: "Will be deleted" });
    expect(tempJob.status).toBe(201);
    const tempJobId = tempJob.body.data.id as string;
    const deleted = await request(app)
      .delete(`/api/v1/recruitment/jobs/${tempJobId}`)
      .set(bearer(adminToken));
    expect(deleted.status).toBe(200);
    const deletedRead = await request(app)
      .get(`/api/v1/recruitment/jobs/${tempJobId}`)
      .set(bearer(adminToken));
    expect(deletedRead.status).toBe(404);

    const filtered = await request(app)
      .get(`/api/v1/recruitment/jobs?search=Backend&status=ON_HOLD&departmentId=${departmentId}`)
      .set(bearer(adminToken));
    expect(filtered.status).toBe(200);
    expect(filtered.body.meta.total).toBe(1);
    expect(filtered.body.data[0].id).toBe(jobOneId);

    const detail = await request(app)
      .get(`/api/v1/recruitment/jobs/${jobOneId}`)
      .set(bearer(adminToken));
    expect(detail.status).toBe(200);
    expect(detail.body.data.vacancies).toBe(2);
  });

  it("manages applicants with validation, updates and search", async () => {
    const createOne = await request(app)
      .post("/api/v1/recruitment/applicants")
      .set(bearer(adminToken))
      .send({
        jobOpeningId: jobOneId,
        firstName: "Alice",
        lastName: "Applicant",
        email: "Alice.Applicant@Example.Test",
        phone: "+10000000001",
        source: "LinkedIn",
        rating: 4,
        notes: "Strong portfolio",
      });
    expect(createOne.status).toBe(201);
    applicantOneId = createOne.body.data.id as string;
    expect(createOne.body.data.email).toBe("alice.applicant@example.test");
    expect(createOne.body.data.stage).toBe("APPLIED");
    expect(createOne.body.data.jobOpening.title).toBe("Staff Backend Engineer");

    const duplicateEmail = await request(app)
      .post("/api/v1/recruitment/applicants")
      .set(bearer(adminToken))
      .send({
        jobOpeningId: jobOneId,
        firstName: "Other",
        lastName: "Alice",
        email: "alice.applicant@example.test",
      });
    expect(duplicateEmail.status).toBe(409);
    expect(duplicateEmail.body.code).toBe("APPLICANT_EMAIL_TAKEN");

    const closedJobApplicant = await request(app)
      .post("/api/v1/recruitment/applicants")
      .set(bearer(adminToken))
      .send({
        jobOpeningId: closedJobId,
        firstName: "Closed",
        lastName: "Job",
        email: "closed@example.test",
      });
    expect(closedJobApplicant.status).toBe(409);
    expect(closedJobApplicant.body.code).toBe("JOB_OPENING_CLOSED");

    const missingJob = await request(app)
      .post("/api/v1/recruitment/applicants")
      .set(bearer(adminToken))
      .send({
        jobOpeningId: "missing-job",
        firstName: "Missing",
        lastName: "Job",
        email: "missing@example.test",
      });
    expect(missingJob.status).toBe(404);
    expect(missingJob.body.code).toBe("JOB_OPENING_NOT_FOUND");

    const createTwo = await request(app)
      .post("/api/v1/recruitment/applicants")
      .set(bearer(adminToken))
      .send({
        jobOpeningId: jobOneId,
        firstName: "Bob",
        lastName: "Builder",
        email: "bob.builder@example.test",
        source: "Referral",
      });
    expect(createTwo.status).toBe(201);
    applicantTwoId = createTwo.body.data.id as string;

    const createThree = await request(app)
      .post("/api/v1/recruitment/applicants")
      .set(bearer(adminToken))
      .send({
        jobOpeningId: jobOneId,
        firstName: "Cara",
        lastName: "Candidate",
        email: "cara.candidate@example.test",
        source: "Website",
      });
    expect(createThree.status).toBe(201);
    applicantThreeId = createThree.body.data.id as string;

    const updated = await request(app)
      .patch(`/api/v1/recruitment/applicants/${applicantOneId}`)
      .set(bearer(adminToken))
      .send({ rating: 5, phone: "+10000000002", notes: "Updated notes" });
    expect(updated.status).toBe(200);
    expect(updated.body.data.rating).toBe(5);
    expect(updated.body.data.notes).toBe("Updated notes");

    const duplicateUpdate = await request(app)
      .patch(`/api/v1/recruitment/applicants/${applicantOneId}`)
      .set(bearer(adminToken))
      .send({ email: "bob.builder@example.test" });
    expect(duplicateUpdate.status).toBe(409);
    expect(duplicateUpdate.body.code).toBe("APPLICANT_EMAIL_TAKEN");

    const search = await request(app)
      .get(`/api/v1/recruitment/applicants?jobOpeningId=${jobOneId}&stage=APPLIED&search=Alice`)
      .set(bearer(adminToken));
    expect(search.status).toBe(200);
    expect(search.body.meta.total).toBe(1);
    expect(search.body.data[0].id).toBe(applicantOneId);

    const detail = await request(app)
      .get(`/api/v1/recruitment/applicants/${applicantOneId}`)
      .set(bearer(adminToken));
    expect(detail.status).toBe(200);
    expect(detail.body.data.jobOpening.id).toBe(jobOneId);
  });

  it("validates stage transitions and computes funnel metrics", async () => {
    const skipped = await request(app)
      .patch(`/api/v1/recruitment/applicants/${applicantOneId}/stage`)
      .set(bearer(adminToken))
      .send({ stage: "INTERVIEW" });
    expect(skipped.status).toBe(409);
    expect(skipped.body.code).toBe("APPLICANT_INVALID_STAGE_TRANSITION");

    const sameStage = await request(app)
      .patch(`/api/v1/recruitment/applicants/${applicantThreeId}/stage`)
      .set(bearer(adminToken))
      .send({ stage: "APPLIED" });
    expect(sameStage.status).toBe(409);
    expect(sameStage.body.code).toBe("APPLICANT_INVALID_STAGE_TRANSITION");

    const screening = await request(app)
      .patch(`/api/v1/recruitment/applicants/${applicantOneId}/stage`)
      .set(bearer(adminToken))
      .send({ stage: "SCREENING", note: "Screening call passed" });
    expect(screening.status).toBe(200);
    expect(screening.body.data.stage).toBe("SCREENING");
    expect(screening.body.data.notes).toContain("Screening call passed");

    const interview = await request(app)
      .patch(`/api/v1/recruitment/applicants/${applicantOneId}/stage`)
      .set(bearer(adminToken))
      .send({ stage: "INTERVIEW" });
    expect(interview.status).toBe(200);
    expect(interview.body.data.stage).toBe("INTERVIEW");

    const offer = await request(app)
      .patch(`/api/v1/recruitment/applicants/${applicantOneId}/stage`)
      .set(bearer(adminToken))
      .send({ stage: "OFFER" });
    expect(offer.status).toBe(200);
    expect(offer.body.data.stage).toBe("OFFER");

    const hired = await request(app)
      .patch(`/api/v1/recruitment/applicants/${applicantOneId}/stage`)
      .set(bearer(adminToken))
      .send({ stage: "HIRED" });
    expect(hired.status).toBe(200);
    expect(hired.body.data.stage).toBe("HIRED");
    expect(hired.body.data.hiredAt).not.toBeNull();

    const terminal = await request(app)
      .patch(`/api/v1/recruitment/applicants/${applicantOneId}/stage`)
      .set(bearer(adminToken))
      .send({ stage: "REJECTED" });
    expect(terminal.status).toBe(409);
    expect(terminal.body.code).toBe("APPLICANT_INVALID_STAGE_TRANSITION");

    const rejected = await request(app)
      .patch(`/api/v1/recruitment/applicants/${applicantTwoId}/stage`)
      .set(bearer(adminToken))
      .send({ stage: "REJECTED" });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.stage).toBe("REJECTED");

    const reopen = await request(app)
      .patch(`/api/v1/recruitment/applicants/${applicantTwoId}/stage`)
      .set(bearer(adminToken))
      .send({ stage: "SCREENING" });
    expect(reopen.status).toBe(409);
    expect(reopen.body.code).toBe("APPLICANT_INVALID_STAGE_TRANSITION");

    const threeScreening = await request(app)
      .patch(`/api/v1/recruitment/applicants/${applicantThreeId}/stage`)
      .set(bearer(adminToken))
      .send({ stage: "SCREENING" });
    expect(threeScreening.status).toBe(200);
    const threeRejected = await request(app)
      .patch(`/api/v1/recruitment/applicants/${applicantThreeId}/stage`)
      .set(bearer(adminToken))
      .send({ stage: "REJECTED" });
    expect(threeRejected.status).toBe(200);

    const employeeFunnelDenied = await request(app)
      .get(`/api/v1/recruitment/jobs/${jobOneId}/funnel`)
      .set(bearer(employeeToken));
    expect(employeeFunnelDenied.status).toBe(403);

    const funnel = await request(app)
      .get(`/api/v1/recruitment/jobs/${jobOneId}/funnel`)
      .set(bearer(adminToken));
    expect(funnel.status).toBe(200);
    expect(funnel.body.data.totalApplicants).toBe(3);
    expect(funnel.body.data.hiredCount).toBe(1);
    expect(funnel.body.data.openVacancies).toBe(1);
    expect(funnel.body.data.stages).toEqual({
      APPLIED: 0,
      SCREENING: 0,
      INTERVIEW: 0,
      OFFER: 0,
      HIRED: 1,
      REJECTED: 2,
    });

    const jobInUse = await request(app)
      .delete(`/api/v1/recruitment/jobs/${jobOneId}`)
      .set(bearer(adminToken));
    expect(jobInUse.status).toBe(409);
    expect(jobInUse.body.code).toBe("JOB_OPENING_IN_USE");

    const tempApplicant = await request(app)
      .post("/api/v1/recruitment/applicants")
      .set(bearer(adminToken))
      .send({
        jobOpeningId: jobOneId,
        firstName: "Temp",
        lastName: "Applicant",
        email: "temp.applicant@example.test",
      });
    expect(tempApplicant.status).toBe(201);
    const tempApplicantId = tempApplicant.body.data.id as string;
    const deletedApplicant = await request(app)
      .delete(`/api/v1/recruitment/applicants/${tempApplicantId}`)
      .set(bearer(adminToken));
    expect(deletedApplicant.status).toBe(200);
    const deletedApplicantRead = await request(app)
      .get(`/api/v1/recruitment/applicants/${tempApplicantId}`)
      .set(bearer(adminToken));
    expect(deletedApplicantRead.status).toBe(404);
  });
});
