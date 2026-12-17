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
const adminEmail = `att-admin-${unique}@example.test`;
const employeeEmail = `att-employee-${unique}@example.test`;
const managerEmail = `att-manager-${unique}@example.test`;
const otherEmail = `att-other-${unique}@example.test`;
let organizationId = "";
let adminToken = "";
let employeeToken = "";
let managerToken = "";
let shiftId = "";
let departmentAId = "";
let departmentBId = "";
let employeeOneId = "";
let employeeThreeId = "";
let todayRecordId = "";
let manualRecordId = "";
let holidayId = "";

function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

describe("shifts, holidays and attendance", () => {
  afterAll(async () => {
    if (organizationId) {
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
    await prisma.user.deleteMany({
      where: { email: { in: [adminEmail, employeeEmail, managerEmail, otherEmail] } },
    });
    await prisma.$disconnect();
  });

  it("sets up the organization, shifts and holidays", async () => {
    const register = await request(app).post("/api/v1/auth/register").send({
      name: "Attendance Admin",
      email: adminEmail,
      password,
      organizationName: `Attendance Org ${unique}`,
    });
    expect(register.status).toBe(201);
    adminToken = register.body.data.accessToken as string;
    organizationId = register.body.data.organization.id as string;

    const shift = await request(app)
      .post("/api/v1/shifts")
      .set(bearer(adminToken))
      .send({
        name: "Morning",
        startTime: "09:00",
        endTime: "17:00",
        breakMinutes: 30,
        graceMinutes: 5,
        workingDays: [0, 1, 2, 3, 4, 5, 6],
      });
    expect(shift.status).toBe(201);
    shiftId = shift.body.data.id as string;
    expect(shift.body.data.employeeCount).toBe(0);

    const duplicateShift = await request(app)
      .post("/api/v1/shifts")
      .set(bearer(adminToken))
      .send({ name: "Morning", startTime: "10:00", endTime: "18:00" });
    expect(duplicateShift.status).toBe(409);
    expect(duplicateShift.body.code).toBe("SHIFT_NAME_TAKEN");

    const invalidShift = await request(app)
      .post("/api/v1/shifts")
      .set(bearer(adminToken))
      .send({ name: "Night", startTime: "25:00", endTime: "06:00" });
    expect(invalidShift.status).toBe(400);
    expect(invalidShift.body.code).toBe("VALIDATION_ERROR");

    const updatedShift = await request(app)
      .patch(`/api/v1/shifts/${shiftId}`)
      .set(bearer(adminToken))
      .send({ endTime: "17:30" });
    expect(updatedShift.status).toBe(200);
    expect(updatedShift.body.data.endTime).toBe("17:30");

    const holiday = await request(app)
      .post("/api/v1/holidays")
      .set(bearer(adminToken))
      .send({ name: "National Day", date: "2026-12-25", description: "Public holiday" });
    expect(holiday.status).toBe(201);
    holidayId = holiday.body.data.id as string;
    expect(holiday.body.data.date).toBe("2026-12-25");

    const duplicateHoliday = await request(app)
      .post("/api/v1/holidays")
      .set(bearer(adminToken))
      .send({ name: "National Day", date: "2026-12-25" });
    expect(duplicateHoliday.status).toBe(409);
    expect(duplicateHoliday.body.code).toBe("HOLIDAY_EXISTS");

    const holidayList = await request(app)
      .get("/api/v1/holidays?year=2026&sortOrder=desc")
      .set(bearer(adminToken));
    expect(holidayList.status).toBe(200);
    expect(holidayList.body.data.some((item: { id: string }) => item.id === holidayId)).toBe(true);

    const extraHoliday = await request(app)
      .post("/api/v1/holidays")
      .set(bearer(adminToken))
      .send({ name: "Founders Day", date: "2026-08-01" });
    expect(extraHoliday.status).toBe(201);
    const extraHolidayId = extraHoliday.body.data.id as string;
    const patchedHoliday = await request(app)
      .patch(`/api/v1/holidays/${extraHolidayId}`)
      .set(bearer(adminToken))
      .send({ description: "Company anniversary", isOptional: true });
    expect(patchedHoliday.status).toBe(200);
    expect(patchedHoliday.body.data.isOptional).toBe(true);
    const deletedHoliday = await request(app)
      .delete(`/api/v1/holidays/${extraHolidayId}`)
      .set(bearer(adminToken));
    expect(deletedHoliday.status).toBe(200);
    const deletedHolidayRead = await request(app)
      .get(`/api/v1/holidays/${extraHolidayId}`)
      .set(bearer(adminToken));
    expect(deletedHolidayRead.status).toBe(404);

    const passwordHash = await hashPassword(password);
    const employeeUser = await prisma.user.create({
      data: {
        email: employeeEmail,
        name: "Attendance Employee",
        passwordHash,
        role: "EMPLOYEE",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });
    const managerUser = await prisma.user.create({
      data: {
        email: managerEmail,
        name: "Attendance Manager",
        passwordHash,
        role: "DEPARTMENT_MANAGER",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });
    const otherUser = await prisma.user.create({
      data: {
        email: otherEmail,
        name: "Attendance Other",
        passwordHash,
        role: "EMPLOYEE",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });

    const deptA = await prisma.department.create({
      data: { organizationId, name: "Department A" },
    });
    const deptB = await prisma.department.create({
      data: { organizationId, name: "Department B" },
    });
    departmentAId = deptA.id;
    departmentBId = deptB.id;

    const emp2 = await prisma.employee.create({
      data: {
        organizationId,
        userId: managerUser.id,
        employeeCode: "A002",
        firstName: "Attendance",
        lastName: "Manager",
        dateOfJoining: new Date("2024-01-01"),
        departmentId: departmentAId,
        shiftId,
      },
    });
    const emp1 = await prisma.employee.create({
      data: {
        organizationId,
        userId: employeeUser.id,
        employeeCode: "A001",
        firstName: "Attendance",
        lastName: "Employee",
        dateOfJoining: new Date("2024-01-01"),
        departmentId: departmentAId,
        managerId: emp2.id,
        shiftId,
      },
    });
    employeeOneId = emp1.id;
    const emp3 = await prisma.employee.create({
      data: {
        organizationId,
        userId: otherUser.id,
        employeeCode: "A003",
        firstName: "Attendance",
        lastName: "Other",
        dateOfJoining: new Date("2024-01-01"),
        departmentId: departmentBId,
        shiftId,
      },
    });
    employeeThreeId = emp3.id;

    employeeToken = (
      await signAccessToken({ userId: employeeUser.id, organizationId, role: "EMPLOYEE" })
    ).token;
    managerToken = (
      await signAccessToken({ userId: managerUser.id, organizationId, role: "DEPARTMENT_MANAGER" })
    ).token;

    const employeeShiftDelete = await request(app)
      .delete(`/api/v1/shifts/${shiftId}`)
      .set(bearer(employeeToken));
    expect(employeeShiftDelete.status).toBe(403);
  });

  it("handles check-in/out, manual marks, scope and duplicate protection", async () => {
    const checkIn = await request(app).post("/api/v1/attendance/check-in").set(bearer(employeeToken));
    expect(checkIn.status).toBe(201);
    todayRecordId = checkIn.body.data.id as string;
    expect(checkIn.body.data.checkInAt).not.toBeNull();
    expect(checkIn.body.data.checkOutAt).toBeNull();
    expect(checkIn.body.data.shiftId).toBe(shiftId);
    expect(checkIn.body.data.status).toBe(checkIn.body.data.lateMinutes > 0 ? "LATE" : "PRESENT");
    expect(checkIn.body.data.workedMinutes).toBeNull();

    const duplicateCheckIn = await request(app)
      .post("/api/v1/attendance/check-in")
      .set(bearer(employeeToken));
    expect(duplicateCheckIn.status).toBe(409);
    expect(duplicateCheckIn.body.code).toBe("ATTENDANCE_ALREADY_CHECKED_IN");

    const checkOut = await request(app)
      .post("/api/v1/attendance/check-out")
      .set(bearer(employeeToken));
    expect(checkOut.status).toBe(200);
    expect(checkOut.body.data.checkOutAt).not.toBeNull();
    expect(checkOut.body.data.workedMinutes).toBeGreaterThanOrEqual(0);

    const duplicateCheckOut = await request(app)
      .post("/api/v1/attendance/check-out")
      .set(bearer(employeeToken));
    expect(duplicateCheckOut.status).toBe(409);
    expect(duplicateCheckOut.body.code).toBe("ATTENDANCE_ALREADY_CHECKED_OUT");

    const myAttendance = await request(app)
      .get("/api/v1/attendance/me")
      .set(bearer(employeeToken));
    expect(myAttendance.status).toBe(200);
    expect(myAttendance.body.meta.total).toBe(1);
    expect(myAttendance.body.data[0].id).toBe(todayRecordId);

    const employeeListForbidden = await request(app)
      .get("/api/v1/attendance")
      .set(bearer(employeeToken));
    expect(employeeListForbidden.status).toBe(403);

    const employeeMarkForbidden = await request(app)
      .post("/api/v1/attendance/mark")
      .set(bearer(employeeToken))
      .send({ employeeId: employeeThreeId, date: "2026-01-15", status: "ABSENT" });
    expect(employeeMarkForbidden.status).toBe(403);

    const manualAbsent = await request(app)
      .post("/api/v1/attendance/mark")
      .set(bearer(adminToken))
      .send({ employeeId: employeeThreeId, date: "2026-01-15", status: "ABSENT" });
    expect(manualAbsent.status).toBe(200);
    expect(manualAbsent.body.data.workedMinutes).toBeNull();
    expect(manualAbsent.body.data.lateMinutes).toBe(0);

    const manualPresent = await request(app)
      .post("/api/v1/attendance/mark")
      .set(bearer(adminToken))
      .send({
        employeeId: employeeThreeId,
        date: "2026-01-15",
        status: "PRESENT",
        checkInAt: "2026-01-15T09:20:00.000Z",
        checkOutAt: "2026-01-15T17:30:00.000Z",
        notes: "Late arrival approved",
      });
    expect(manualPresent.status).toBe(200);
    manualRecordId = manualPresent.body.data.id as string;
    expect(manualRecordId).toBe(manualAbsent.body.data.id);
    expect(manualPresent.body.data.workedMinutes).toBe(460);
    expect(manualPresent.body.data.lateMinutes).toBe(15);

    const invalidRange = await request(app)
      .post("/api/v1/attendance/mark")
      .set(bearer(adminToken))
      .send({
        employeeId: employeeThreeId,
        date: "2026-01-16",
        status: "PRESENT",
        checkInAt: "2026-01-16T10:00:00.000Z",
        checkOutAt: "2026-01-16T09:00:00.000Z",
      });
    expect(invalidRange.status).toBe(400);
    expect(invalidRange.body.code).toBe("ATTENDANCE_INVALID_TIME_RANGE");

    const managerList = await request(app)
      .get("/api/v1/attendance")
      .set(bearer(managerToken));
    expect(managerList.status).toBe(200);
    expect(managerList.body.data.some((item: { id: string }) => item.id === todayRecordId)).toBe(true);
    expect(managerList.body.data.some((item: { id: string }) => item.id === manualRecordId)).toBe(false);

    const managerOutOfScope = await request(app)
      .get(`/api/v1/attendance/${manualRecordId}`)
      .set(bearer(managerToken));
    expect(managerOutOfScope.status).toBe(404);

    const adminRecord = await request(app)
      .get(`/api/v1/attendance/${manualRecordId}`)
      .set(bearer(adminToken));
    expect(adminRecord.status).toBe(200);
    expect(adminRecord.body.data.notes).toBe("Late arrival approved");
  });

  it("computes scoped summaries and supports updating and deleting records", async () => {
    const adminSummary = await request(app)
      .get("/api/v1/attendance/summary?from=2026-01-01&to=2026-12-31")
      .set(bearer(adminToken));
    expect(adminSummary.status).toBe(200);
    expect(adminSummary.body.data.from).toBe("2026-01-01");
    expect(adminSummary.body.data.to).toBe("2026-12-31");
    expect(adminSummary.body.data.totals.records).toBe(2);
    expect(adminSummary.body.data.totals.workedMinutes).toBe(460);
    expect(adminSummary.body.data.byEmployee).toHaveLength(2);
    const otherEntry = adminSummary.body.data.byEmployee.find(
      (entry: { employeeId: string }) => entry.employeeId === employeeThreeId,
    );
    expect(otherEntry).toEqual(
      expect.objectContaining({
        workedMinutes: 460,
        lateMinutes: 15,
        present: 1,
        records: 1,
      }),
    );

    const managerSummary = await request(app)
      .get("/api/v1/attendance/summary?from=2026-01-01&to=2026-12-31")
      .set(bearer(managerToken));
    expect(managerSummary.status).toBe(200);
    expect(managerSummary.body.data.totals.records).toBe(1);
    expect(
      managerSummary.body.data.byEmployee.some(
        (entry: { employeeId: string }) => entry.employeeId === employeeThreeId,
      ),
    ).toBe(false);
    expect(
      managerSummary.body.data.byEmployee.some(
        (entry: { employeeId: string }) => entry.employeeId === employeeOneId,
      ),
    ).toBe(true);

    const invalidSummaryRange = await request(app)
      .get("/api/v1/attendance/summary?from=2026-12-31&to=2026-01-01")
      .set(bearer(adminToken));
    expect(invalidSummaryRange.status).toBe(400);
    expect(invalidSummaryRange.body.code).toBe("ATTENDANCE_INVALID_DATE_RANGE");

    const extraMark = await request(app)
      .post("/api/v1/attendance/mark")
      .set(bearer(adminToken))
      .send({
        employeeId: employeeOneId,
        date: "2026-02-02",
        status: "ABSENT",
        notes: "Sick",
      });
    expect(extraMark.status).toBe(200);
    const extraId = extraMark.body.data.id as string;

    const patched = await request(app)
      .patch(`/api/v1/attendance/${extraId}`)
      .set(bearer(adminToken))
      .send({
        status: "PRESENT",
        checkInAt: "2026-02-02T09:00:00.000Z",
        checkOutAt: "2026-02-02T13:00:00.000Z",
      });
    expect(patched.status).toBe(200);
    expect(patched.body.data.status).toBe("PRESENT");
    expect(patched.body.data.workedMinutes).toBe(210);
    expect(patched.body.data.lateMinutes).toBe(0);

    const markedLeave = await request(app)
      .patch(`/api/v1/attendance/${extraId}`)
      .set(bearer(adminToken))
      .send({ status: "ON_LEAVE" });
    expect(markedLeave.status).toBe(200);
    expect(markedLeave.body.data.checkInAt).toBeNull();
    expect(markedLeave.body.data.workedMinutes).toBeNull();

    const deleted = await request(app)
      .delete(`/api/v1/attendance/${extraId}`)
      .set(bearer(adminToken));
    expect(deleted.status).toBe(200);
    const afterDelete = await request(app)
      .get(`/api/v1/attendance/${extraId}`)
      .set(bearer(adminToken));
    expect(afterDelete.status).toBe(404);

    const shiftInUse = await request(app)
      .delete(`/api/v1/shifts/${shiftId}`)
      .set(bearer(adminToken));
    expect(shiftInUse.status).toBe(409);
    expect(shiftInUse.body.code).toBe("SHIFT_IN_USE");
  });
});
