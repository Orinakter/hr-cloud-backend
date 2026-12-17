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
const adminEmail = `hr-admin-${unique}@example.test`;
const managerEmail = `hr-manager-${unique}@example.test`;
const employeeEmail = `hr-employee-${unique}@example.test`;
const otherEmail = `hr-other-${unique}@example.test`;
let organizationId = "";
let adminToken = "";
let managerToken = "";
let employeeToken = "";
let engineeringId = "";
let salesId = "";
let engineerDesignationId = "";
let emp1Id = "";
let emp2Id = "";
let emp3Id = "";
let emp4Id = "";
let emp6Id = "";
let managerUserId = "";
let employeeUserId = "";
let otherUserId = "";

function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

describe("departments, designations, employees and employment history", () => {
  afterAll(async () => {
    if (organizationId) {
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
    await prisma.user.deleteMany({
      where: { email: { in: [adminEmail, managerEmail, employeeEmail, otherEmail] } },
    });
    await prisma.$disconnect();
  });

  it("sets up organization users and department/designation CRUD with tenant validation", async () => {
    const register = await request(app).post("/api/v1/auth/register").send({
      name: "HR Admin",
      email: adminEmail,
      password,
      organizationName: `HR Org ${unique}`,
    });
    expect(register.status).toBe(201);
    adminToken = register.body.data.accessToken as string;
    organizationId = register.body.data.organization.id as string;

    const passwordHash = await hashPassword(password);
    const managerUser = await prisma.user.create({
      data: {
        email: managerEmail,
        name: "Dept Manager",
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
        name: "Employee One",
        passwordHash,
        role: "EMPLOYEE",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });
    employeeUserId = employeeUser.id;
    const otherUser = await prisma.user.create({
      data: {
        email: otherEmail,
        name: "Employee Three",
        passwordHash,
        role: "EMPLOYEE",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });
    otherUserId = otherUser.id;
    managerToken = (
      await signAccessToken({ userId: managerUser.id, organizationId, role: "DEPARTMENT_MANAGER" })
    ).token;
    employeeToken = (
      await signAccessToken({ userId: employeeUser.id, organizationId, role: "EMPLOYEE" })
    ).token;

    const eng = await request(app)
      .post("/api/v1/departments")
      .set(bearer(adminToken))
      .send({ name: "Engineering", description: "Builds the product" });
    expect(eng.status).toBe(201);
    engineeringId = eng.body.data.id as string;
    expect(eng.body.data.employeeCount).toBe(0);

    const sales = await request(app)
      .post("/api/v1/departments")
      .set(bearer(adminToken))
      .send({ name: "Sales" });
    expect(sales.status).toBe(201);
    salesId = sales.body.data.id as string;

    const duplicateDept = await request(app)
      .post("/api/v1/departments")
      .set(bearer(adminToken))
      .send({ name: "Engineering" });
    expect(duplicateDept.status).toBe(409);
    expect(duplicateDept.body.code).toBe("DEPARTMENT_NAME_TAKEN");

    const forbiddenDept = await request(app)
      .post("/api/v1/departments")
      .set(bearer(employeeToken))
      .send({ name: "Shadow" });
    expect(forbiddenDept.status).toBe(403);

    const deptList = await request(app)
      .get("/api/v1/departments?search=eng&sortBy=name&sortOrder=asc")
      .set(bearer(employeeToken));
    expect(deptList.status).toBe(200);
    expect(deptList.body.data).toHaveLength(1);
    expect(deptList.body.meta.total).toBe(1);

    const designation = await request(app)
      .post("/api/v1/designations")
      .set(bearer(adminToken))
      .send({ title: "Software Engineer", level: "L3" });
    expect(designation.status).toBe(201);
    engineerDesignationId = designation.body.data.id as string;

    const duplicateDesignation = await request(app)
      .post("/api/v1/designations")
      .set(bearer(adminToken))
      .send({ title: "Software Engineer" });
    expect(duplicateDesignation.status).toBe(409);
    expect(duplicateDesignation.body.code).toBe("DESIGNATION_TITLE_TAKEN");

    const updateDesignation = await request(app)
      .patch(`/api/v1/designations/${engineerDesignationId}`)
      .set(bearer(adminToken))
      .send({ description: "Individual contributor", level: "L4" });
    expect(updateDesignation.status).toBe(200);
    expect(updateDesignation.body.data.level).toBe("L4");
  });

  it("manages employees, auto-generates employment history and enforces scopes", async () => {
    const createEmp2 = await request(app)
      .post("/api/v1/employees")
      .set(bearer(adminToken))
      .send({
        employeeCode: "E002",
        firstName: "Dept",
        lastName: "Manager",
        dateOfJoining: "2024-01-10",
        departmentId: engineeringId,
        designationId: engineerDesignationId,
        userId: managerUserId,
      });
    expect(createEmp2.status).toBe(201);
    emp2Id = createEmp2.body.data.id as string;
    expect(createEmp2.body.data.fullName).toBe("Dept Manager");

    const createEmp1 = await request(app)
      .post("/api/v1/employees")
      .set(bearer(adminToken))
      .send({
        employeeCode: "E001",
        firstName: "Employee",
        lastName: "One",
        email: employeeEmail,
        dateOfJoining: "2024-02-01",
        departmentId: engineeringId,
        designationId: engineerDesignationId,
        managerId: emp2Id,
        userId: employeeUserId,
      });
    expect(createEmp1.status).toBe(201);
    emp1Id = createEmp1.body.data.id as string;
    expect(createEmp1.body.data.managerId).toBe(emp2Id);

    const createEmp3 = await request(app)
      .post("/api/v1/employees")
      .set(bearer(adminToken))
      .send({
        employeeCode: "E003",
        firstName: "Employee",
        lastName: "Three",
        dateOfJoining: "2024-03-01",
        departmentId: salesId,
        userId: otherUserId,
      });
    expect(createEmp3.status).toBe(201);
    emp3Id = createEmp3.body.data.id as string;

    const duplicateCode = await request(app)
      .post("/api/v1/employees")
      .set(bearer(adminToken))
      .send({
        employeeCode: "E001",
        firstName: "Duplicate",
        lastName: "Code",
        dateOfJoining: "2024-03-01",
      });
    expect(duplicateCode.status).toBe(409);
    expect(duplicateCode.body.code).toBe("EMPLOYEE_CODE_TAKEN");

    const takenUser = await request(app)
      .post("/api/v1/employees")
      .set(bearer(adminToken))
      .send({
        employeeCode: "E900",
        firstName: "Taken",
        lastName: "User",
        dateOfJoining: "2024-03-01",
        userId: employeeUserId,
      });
    expect(takenUser.status).toBe(409);
    expect(takenUser.body.code).toBe("EMPLOYEE_USER_TAKEN");

    const selfManager = await request(app)
      .patch(`/api/v1/employees/${emp1Id}`)
      .set(bearer(adminToken))
      .send({ managerId: emp1Id });
    expect(selfManager.status).toBe(400);
    expect(selfManager.body.code).toBe("EMPLOYEE_INVALID_MANAGER");

    const cycle = await request(app)
      .patch(`/api/v1/employees/${emp2Id}`)
      .set(bearer(adminToken))
      .send({ managerId: emp1Id });
    expect(cycle.status).toBe(400);
    expect(cycle.body.code).toBe("EMPLOYEE_INVALID_MANAGER");

    const badDates = await request(app)
      .post("/api/v1/employees")
      .set(bearer(adminToken))
      .send({
        employeeCode: "E901",
        firstName: "Bad",
        lastName: "Dates",
        dateOfJoining: "2024-03-01",
        dateOfLeaving: "2024-01-01",
      });
    expect(badDates.status).toBe(400);
    expect(badDates.body.code).toBe("VALIDATION_ERROR");

    const hiredHistory = await request(app)
      .get(`/api/v1/employees/${emp1Id}/history`)
      .set(bearer(adminToken));
    expect(hiredHistory.status).toBe(200);
    expect(hiredHistory.body.data.some((entry: { eventType: string }) => entry.eventType === "HIRED")).toBe(true);

    const managerListBeforeTransfer = await request(app)
      .get("/api/v1/employees")
      .set(bearer(managerToken));
    expect(managerListBeforeTransfer.status).toBe(200);
    expect(managerListBeforeTransfer.body.data).toHaveLength(2);
    expect(
      managerListBeforeTransfer.body.data.some((employee: { id: string }) => employee.id === emp3Id),
    ).toBe(false);

    const managerReadsSelf = await request(app)
      .get(`/api/v1/employees/${emp2Id}`)
      .set(bearer(managerToken));
    expect(managerReadsSelf.status).toBe(200);

    const managerOutOfScope = await request(app)
      .get(`/api/v1/employees/${emp3Id}`)
      .set(bearer(managerToken));
    expect(managerOutOfScope.status).toBe(404);
    expect(managerOutOfScope.body.code).toBe("EMPLOYEE_NOT_FOUND");

    const updateEmp3 = await request(app)
      .patch(`/api/v1/employees/${emp3Id}`)
      .set(bearer(adminToken))
      .send({
        departmentId: engineeringId,
        designationId: engineerDesignationId,
        employmentStatus: "TERMINATED",
        effectiveDate: "2024-06-01",
      });
    expect(updateEmp3.status).toBe(200);
    expect(updateEmp3.body.data.employmentStatus).toBe("TERMINATED");
    expect(updateEmp3.body.data.dateOfLeaving).toBe("2024-06-01");

    const rehire = await request(app)
      .patch(`/api/v1/employees/${emp3Id}`)
      .set(bearer(adminToken))
      .send({ employmentStatus: "ACTIVE" });
    expect(rehire.status).toBe(200);
    expect(rehire.body.data.dateOfLeaving).toBeNull();

    const history = await request(app)
      .get(`/api/v1/employees/${emp3Id}/history`)
      .set(bearer(adminToken));
    expect(history.status).toBe(200);
    const eventTypes = history.body.data.map((entry: { eventType: string }) => entry.eventType);
    expect(eventTypes).toEqual(
      expect.arrayContaining([
        "HIRED",
        "DEPARTMENT_CHANGE",
        "DESIGNATION_CHANGE",
        "TERMINATED",
        "REHIRED",
      ]),
    );

    const manualHistory = await request(app)
      .post(`/api/v1/employees/${emp3Id}/history`)
      .set(bearer(adminToken))
      .send({
        eventType: "PROMOTED",
        title: "Promoted to Senior",
        effectiveDate: "2025-01-01",
        newValue: { designation: "Senior" },
      });
    expect(manualHistory.status).toBe(201);

    const employeeList = await request(app)
      .get("/api/v1/employees?search=Employee&sortBy=employeeCode&sortOrder=asc")
      .set(bearer(adminToken));
    expect(employeeList.status).toBe(200);
    expect(employeeList.body.meta.total).toBe(2);

    const managerListAfterTransfer = await request(app)
      .get("/api/v1/employees")
      .set(bearer(managerToken));
    expect(managerListAfterTransfer.status).toBe(200);
    expect(managerListAfterTransfer.body.data).toHaveLength(3);
    expect(
      managerListAfterTransfer.body.data.some(
        (employee: { id: string }) => employee.id === emp3Id,
      ),
    ).toBe(true);

    const selfProfile = await request(app).get("/api/v1/employees/me").set(bearer(employeeToken));
    expect(selfProfile.status).toBe(200);
    expect(selfProfile.body.data.id).toBe(emp1Id);

    const selfListForbidden = await request(app).get("/api/v1/employees").set(bearer(employeeToken));
    expect(selfListForbidden.status).toBe(403);

    const deptInUse = await request(app)
      .delete(`/api/v1/departments/${engineeringId}`)
      .set(bearer(adminToken));
    expect(deptInUse.status).toBe(409);
    expect(deptInUse.body.code).toBe("DEPARTMENT_IN_USE");

    const designationInUse = await request(app)
      .delete(`/api/v1/designations/${engineerDesignationId}`)
      .set(bearer(adminToken));
    expect(designationInUse.status).toBe(409);
    expect(designationInUse.body.code).toBe("DESIGNATION_IN_USE");
  });

  it("enforces active employee plan limits and soft delete", async () => {
    const createEmp4 = await request(app)
      .post("/api/v1/employees")
      .set(bearer(adminToken))
      .send({
        employeeCode: "E004",
        firstName: "Employee",
        lastName: "Four",
        dateOfJoining: "2024-04-01",
        departmentId: salesId,
      });
    expect(createEmp4.status).toBe(201);
    emp4Id = createEmp4.body.data.id as string;

    const createEmp5 = await request(app)
      .post("/api/v1/employees")
      .set(bearer(adminToken))
      .send({
        employeeCode: "E005",
        firstName: "Employee",
        lastName: "Five",
        dateOfJoining: "2024-05-01",
        departmentId: salesId,
      });
    expect(createEmp5.status).toBe(201);

    const overLimit = await request(app)
      .post("/api/v1/employees")
      .set(bearer(adminToken))
      .send({
        employeeCode: "E006",
        firstName: "Employee",
        lastName: "Six",
        dateOfJoining: "2024-06-01",
        departmentId: salesId,
      });
    expect(overLimit.status).toBe(403);
    expect(overLimit.body.code).toBe("PLAN_LIMIT_REACHED");
    expect(overLimit.body.errors).toEqual(
      expect.objectContaining({ limitType: "EMPLOYEES", current: 5, limit: 5 }),
    );

    const inactiveAllowed = await request(app)
      .post("/api/v1/employees")
      .set(bearer(adminToken))
      .send({
        employeeCode: "E006",
        firstName: "Employee",
        lastName: "Six",
        dateOfJoining: "2024-06-01",
        employmentStatus: "TERMINATED",
        dateOfLeaving: "2024-06-02",
        departmentId: salesId,
      });
    expect(inactiveAllowed.status).toBe(201);
    emp6Id = inactiveAllowed.body.data.id as string;

    const reactivateOverLimit = await request(app)
      .patch(`/api/v1/employees/${emp6Id}`)
      .set(bearer(adminToken))
      .send({ employmentStatus: "ACTIVE" });
    expect(reactivateOverLimit.status).toBe(403);
    expect(reactivateOverLimit.body.code).toBe("PLAN_LIMIT_REACHED");

    const softDelete = await request(app)
      .delete(`/api/v1/employees/${emp4Id}`)
      .set(bearer(adminToken));
    expect(softDelete.status).toBe(200);
    expect(softDelete.body.data).toEqual({ deleted: true });

    const deletedRow = await prisma.employee.findUniqueOrThrow({ where: { id: emp4Id } });
    expect(deletedRow.deletedAt).not.toBeNull();

    const getDeleted = await request(app)
      .get(`/api/v1/employees/${emp4Id}`)
      .set(bearer(adminToken));
    expect(getDeleted.status).toBe(404);
    expect(getDeleted.body.code).toBe("EMPLOYEE_NOT_FOUND");

    const reactivateAfterDelete = await request(app)
      .patch(`/api/v1/employees/${emp6Id}`)
      .set(bearer(adminToken))
      .send({ employmentStatus: "ACTIVE" });
    expect(reactivateAfterDelete.status).toBe(200);
    expect(reactivateAfterDelete.body.data.employmentStatus).toBe("ACTIVE");

    const listAfterDelete = await request(app)
      .get("/api/v1/employees?departmentId=" + salesId)
      .set(bearer(adminToken));
    expect(listAfterDelete.status).toBe(200);
    expect(
      listAfterDelete.body.data.some((employee: { id: string }) => employee.id === emp4Id),
    ).toBe(false);

    const listByCode = await request(app)
      .get("/api/v1/employees?search=E004")
      .set(bearer(adminToken));
    expect(listByCode.body.meta.total).toBe(0);
  });
});
