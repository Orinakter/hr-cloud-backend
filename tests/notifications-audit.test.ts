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
const adminEmail = `notif-admin-${unique}@example.test`;
const managerEmail = `notif-manager-${unique}@example.test`;
const employeeEmail = `notif-employee-${unique}@example.test`;
const hrEmail = `notif-hr-${unique}@example.test`;
const otherOrgUserEmail = `notif-other-${unique}@example.test`;

let organizationId = "";
let otherOrganizationId = "";
let adminUserId = "";
let managerUserId = "";
let employeeUserId = "";
let hrUserId = "";
let otherOrgUserId = "";
let adminToken = "";
let managerToken = "";
let employeeToken = "";
let hrToken = "";

const adminNotificationIds = {
  n1: `notif-admin-1-${unique}`,
  n2: `notif-admin-2-${unique}`,
  n3: `notif-admin-3-${unique}`,
  n4: `notif-admin-4-${unique}`,
};
const employeeNotificationId = `notif-employee-1-${unique}`;
const otherOrgNotificationId = `notif-other-1-${unique}`;

const auditLogIds = {
  document: `audit-doc-${unique}`,
  leave: `audit-leave-${unique}`,
  review: `audit-review-${unique}`,
  subscription: `audit-sub-${unique}`,
  otherOrg: `audit-other-${unique}`,
};

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  data: unknown;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

interface AuditLogItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: unknown;
  ip: string | null;
  userAgent: string | null;
  actorUserId: string | null;
  actor: { id: string; name: string; email: string; role: string } | null;
  createdAt: string;
}

let businessPlanId = "";
let growthPlanId = "";

function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

describe("notifications and audit logs with plan gating and tenant isolation", () => {
  afterAll(async () => {
    if (organizationId) {
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
    if (otherOrganizationId) {
      await prisma.organization.deleteMany({ where: { id: otherOrganizationId } });
    }
    await prisma.user.deleteMany({
      where: {
        email: {
          in: [adminEmail, managerEmail, employeeEmail, hrEmail, otherOrgUserEmail],
        },
      },
    });
    await prisma.$disconnect();
  });

  it("lists only the current user's notifications with pagination, filters and unread counts", async () => {
    const register = await request(app).post("/api/v1/auth/register").send({
      name: "Notif Admin",
      email: adminEmail,
      password,
      organizationName: `Notif Org ${unique}`,
    });
    expect(register.status).toBe(201);
    adminToken = register.body.data.accessToken as string;
    organizationId = register.body.data.organization.id as string;
    const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: adminEmail } });
    adminUserId = adminUser.id;

    const [businessPlan, growthPlan] = await Promise.all([
      prisma.plan.findUniqueOrThrow({ where: { code: "BUSINESS" } }),
      prisma.plan.findUniqueOrThrow({ where: { code: "GROWTH" } }),
    ]);
    businessPlanId = businessPlan.id;
    growthPlanId = growthPlan.id;
    await prisma.subscription.update({
      where: { organizationId },
      data: { planId: businessPlanId },
    });

    const passwordHash = await hashPassword(password);
    const otherOrganization = await prisma.organization.create({
      data: { name: `Other Notif Org ${unique}`, slug: `other-notif-org-${unique}` },
    });
    otherOrganizationId = otherOrganization.id;
    const [managerUser, employeeUser, hrUser, otherOrgUser] = await Promise.all([
      prisma.user.create({
        data: {
          email: managerEmail,
          name: "Notif Manager",
          passwordHash,
          role: "DEPARTMENT_MANAGER",
          organizationId,
          emailVerifiedAt: new Date(),
        },
      }),
      prisma.user.create({
        data: {
          email: employeeEmail,
          name: "Notif Employee",
          passwordHash,
          role: "EMPLOYEE",
          organizationId,
          emailVerifiedAt: new Date(),
        },
      }),
      prisma.user.create({
        data: {
          email: hrEmail,
          name: "Notif HR",
          passwordHash,
          role: "HR_MANAGER",
          organizationId,
          emailVerifiedAt: new Date(),
        },
      }),
      prisma.user.create({
        data: {
          email: otherOrgUserEmail,
          name: "Other Org User",
          passwordHash,
          role: "EMPLOYEE",
          organizationId: otherOrganizationId,
          emailVerifiedAt: new Date(),
        },
      }),
    ]);
    managerUserId = managerUser.id;
    employeeUserId = employeeUser.id;
    hrUserId = hrUser.id;
    otherOrgUserId = otherOrgUser.id;
    managerToken = (
      await signAccessToken({ userId: managerUserId, organizationId, role: "DEPARTMENT_MANAGER" })
    ).token;
    employeeToken = (
      await signAccessToken({ userId: employeeUserId, organizationId, role: "EMPLOYEE" })
    ).token;
    hrToken = (await signAccessToken({ userId: hrUserId, organizationId, role: "HR_MANAGER" })).token;

    await prisma.notification.createMany({
      data: [
        {
          id: adminNotificationIds.n1,
          organizationId,
          userId: adminUserId,
          type: "LEAVE_REQUEST_SUBMITTED",
          title: "New leave request",
          message: "An employee submitted a leave request",
          data: { leaveRequestId: "leave-1" },
          createdAt: new Date("2026-01-10T09:00:00.000Z"),
        },
        {
          id: adminNotificationIds.n2,
          organizationId,
          userId: adminUserId,
          type: "PAYROLL_PROCESSED",
          title: "Payslip processed",
          message: "The monthly payroll run finished",
          data: { payrollRunId: "run-2" },
          readAt: new Date("2026-02-11T08:00:00.000Z"),
          createdAt: new Date("2026-02-10T09:00:00.000Z"),
        },
        {
          id: adminNotificationIds.n3,
          organizationId,
          userId: adminUserId,
          type: "DOCUMENT_UPLOADED",
          title: "Employee handbook updated",
          message: "A new handbook revision was uploaded",
          createdAt: new Date("2026-03-10T09:00:00.000Z"),
        },
        {
          id: adminNotificationIds.n4,
          organizationId,
          userId: adminUserId,
          type: "PERFORMANCE_REVIEW_ASSIGNED",
          title: "Performance review assigned",
          message: "A new performance review needs your attention",
          createdAt: new Date("2026-04-10T09:00:00.000Z"),
        },
        {
          id: employeeNotificationId,
          organizationId,
          userId: employeeUserId,
          type: "LEAVE_REQUEST_APPROVED",
          title: "Leave request approved",
          message: "Your leave request was approved",
          data: { leaveRequestId: "leave-9" },
          createdAt: new Date("2026-05-01T09:00:00.000Z"),
        },
        {
          id: otherOrgNotificationId,
          organizationId: otherOrganizationId,
          userId: otherOrgUserId,
          type: "LEAVE_REQUEST_SUBMITTED",
          title: "New leave request",
          message: "A leave request was submitted in another organization",
          createdAt: new Date("2026-05-02T09:00:00.000Z"),
        },
      ],
    });

    const list = await request(app).get("/api/v1/notifications").set(bearer(adminToken));
    expect(list.status).toBe(200);
    expect(list.body.code).toBe("NOTIFICATIONS_RETRIEVED");
    expect(list.body.meta).toEqual({ page: 1, limit: 20, total: 4, totalPages: 1 });
    const items = list.body.data as NotificationItem[];
    expect(items.map((item) => item.id)).toEqual([
      adminNotificationIds.n4,
      adminNotificationIds.n3,
      adminNotificationIds.n2,
      adminNotificationIds.n1,
    ]);
    expect(items[0]).toMatchObject({
      type: "PERFORMANCE_REVIEW_ASSIGNED",
      title: "Performance review assigned",
      isRead: false,
      readAt: null,
    });
    expect(items[2]).toMatchObject({
      type: "PAYROLL_PROCESSED",
      isRead: true,
      data: { payrollRunId: "run-2" },
    });
    expect(items[2].readAt).toBe("2026-02-11T08:00:00.000Z");
    expect(items.map((item) => item.id)).not.toContain(employeeNotificationId);
    expect(items.map((item) => item.id)).not.toContain(otherOrgNotificationId);

    const pageTwo = await request(app)
      .get("/api/v1/notifications?limit=2&page=2")
      .set(bearer(adminToken));
    expect(pageTwo.status).toBe(200);
    const pageTwoItems = pageTwo.body.data as NotificationItem[];
    expect(pageTwoItems.map((item) => item.id)).toEqual([
      adminNotificationIds.n2,
      adminNotificationIds.n1,
    ]);
    expect(pageTwo.body.meta).toEqual({ page: 2, limit: 2, total: 4, totalPages: 2 });

    const unreadOnly = await request(app)
      .get("/api/v1/notifications?unreadOnly=true")
      .set(bearer(adminToken));
    expect(unreadOnly.status).toBe(200);
    const unreadItems = unreadOnly.body.data as NotificationItem[];
    expect(unreadOnly.body.meta.total).toBe(3);
    expect(unreadItems.map((item) => item.id)).toEqual([
      adminNotificationIds.n4,
      adminNotificationIds.n3,
      adminNotificationIds.n1,
    ]);
    expect(unreadItems.every((item) => !item.isRead)).toBe(true);

    const byType = await request(app)
      .get("/api/v1/notifications?type=PAYROLL_PROCESSED")
      .set(bearer(adminToken));
    expect(byType.status).toBe(200);
    expect(byType.body.meta.total).toBe(1);
    expect((byType.body.data as NotificationItem[])[0].id).toBe(adminNotificationIds.n2);

    const bySearch = await request(app)
      .get("/api/v1/notifications?search=handbook")
      .set(bearer(adminToken));
    expect(bySearch.status).toBe(200);
    expect(bySearch.body.meta.total).toBe(1);
    expect((bySearch.body.data as NotificationItem[])[0].id).toBe(adminNotificationIds.n3);

    const byDate = await request(app)
      .get("/api/v1/notifications?from=2026-02-01&to=2026-02-28")
      .set(bearer(adminToken));
    expect(byDate.status).toBe(200);
    expect(byDate.body.meta.total).toBe(1);
    expect((byDate.body.data as NotificationItem[])[0].id).toBe(adminNotificationIds.n2);

    const unreadCount = await request(app)
      .get("/api/v1/notifications/unread-count")
      .set(bearer(adminToken));
    expect(unreadCount.status).toBe(200);
    expect(unreadCount.body.data).toEqual({ unreadCount: 3 });

    const employeeList = await request(app).get("/api/v1/notifications").set(bearer(employeeToken));
    expect(employeeList.status).toBe(200);
    expect(employeeList.body.meta.total).toBe(1);
    const employeeItems = employeeList.body.data as NotificationItem[];
    expect(employeeItems[0].id).toBe(employeeNotificationId);
    expect(employeeItems[0].title).toBe("Leave request approved");
  });

  it("marks notifications read, deletes own notifications and protects other users' records", async () => {
    const markRead = await request(app)
      .patch(`/api/v1/notifications/${adminNotificationIds.n1}/read`)
      .set(bearer(adminToken));
    expect(markRead.status).toBe(200);
    expect(markRead.body.code).toBe("NOTIFICATION_MARKED_READ");
    const marked = markRead.body.data as NotificationItem;
    expect(marked.isRead).toBe(true);
    expect(typeof marked.readAt).toBe("string");
    const storedMarked = await prisma.notification.findUniqueOrThrow({
      where: { id: adminNotificationIds.n1 },
      select: { readAt: true },
    });
    expect(storedMarked.readAt).not.toBeNull();

    const foreignMark = await request(app)
      .patch(`/api/v1/notifications/${employeeNotificationId}/read`)
      .set(bearer(adminToken));
    expect(foreignMark.status).toBe(404);
    expect(foreignMark.body.code).toBe("NOTIFICATION_NOT_FOUND");

    const foreignDelete = await request(app)
      .delete(`/api/v1/notifications/${employeeNotificationId}`)
      .set(bearer(adminToken));
    expect(foreignDelete.status).toBe(404);
    expect(foreignDelete.body.code).toBe("NOTIFICATION_NOT_FOUND");
    const employeeNotificationRow = await prisma.notification.findUniqueOrThrow({
      where: { id: employeeNotificationId },
      select: { readAt: true },
    });
    expect(employeeNotificationRow.readAt).toBeNull();

    const ownDelete = await request(app)
      .delete(`/api/v1/notifications/${adminNotificationIds.n3}`)
      .set(bearer(adminToken));
    expect(ownDelete.status).toBe(200);
    expect(ownDelete.body).toMatchObject({
      code: "NOTIFICATION_DELETED",
      data: { deleted: true },
    });
    const deletedRow = await prisma.notification.findUnique({
      where: { id: adminNotificationIds.n3 },
    });
    expect(deletedRow).toBeNull();

    const unreadCount = await request(app)
      .get("/api/v1/notifications/unread-count")
      .set(bearer(adminToken));
    expect(unreadCount.status).toBe(200);
    expect(unreadCount.body.data).toEqual({ unreadCount: 1 });

    const markAll = await request(app)
      .patch("/api/v1/notifications/read-all")
      .set(bearer(adminToken));
    expect(markAll.status).toBe(200);
    expect(markAll.body).toMatchObject({
      code: "NOTIFICATIONS_MARKED_READ",
      data: { updatedCount: 1 },
    });
    const remainingUnread = await prisma.notification.count({
      where: { organizationId, userId: adminUserId, readAt: null },
    });
    expect(remainingUnread).toBe(0);

    const employeeMark = await request(app)
      .patch(`/api/v1/notifications/${employeeNotificationId}/read`)
      .set(bearer(employeeToken));
    expect(employeeMark.status).toBe(200);
    expect(employeeMark.body.data.isRead).toBe(true);

    const otherOrgNotification = await prisma.notification.findUniqueOrThrow({
      where: { id: otherOrgNotificationId },
      select: { readAt: true },
    });
    expect(otherOrgNotification.readAt).toBeNull();

    const unauthenticated = await request(app).get("/api/v1/notifications");
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.body.code).toBe("AUTH_REQUIRED");
  });

  it("gates audit logs to Business+ and lists only tenant logs with filters and pagination", async () => {
    await prisma.auditLog.deleteMany({ where: { organizationId } });
    await prisma.auditLog.createMany({
      data: [
        {
          id: auditLogIds.document,
          organizationId,
          actorUserId: adminUserId,
          action: "DOCUMENT_UPLOADED",
          entityType: "Document",
          entityId: "doc-1",
          metadata: { name: "Handbook", sizeBytes: 128 },
          ip: "127.0.0.1",
          userAgent: "vitest",
          createdAt: new Date("2026-01-10T09:00:00.000Z"),
        },
        {
          id: auditLogIds.leave,
          organizationId,
          actorUserId: adminUserId,
          action: "LEAVE_REQUEST_APPROVED",
          entityType: "LeaveRequest",
          entityId: "leave-123",
          metadata: { days: 2 },
          ip: "127.0.0.2",
          userAgent: "vitest",
          createdAt: new Date("2026-02-10T09:00:00.000Z"),
        },
        {
          id: auditLogIds.review,
          organizationId,
          actorUserId: hrUserId,
          action: "PERFORMANCE_REVIEW_CREATED",
          entityType: "PerformanceReview",
          entityId: "review-9",
          metadata: { cycleName: "2026 H1" },
          createdAt: new Date("2026-03-10T09:00:00.000Z"),
        },
        {
          id: auditLogIds.subscription,
          organizationId,
          actorUserId: null,
          action: "SUBSCRIPTION_SYNCED",
          entityType: "Subscription",
          entityId: "sub-1",
          metadata: { status: "ACTIVE" },
          createdAt: new Date("2026-04-10T09:00:00.000Z"),
        },
        {
          id: auditLogIds.otherOrg,
          organizationId: otherOrganizationId,
          actorUserId: otherOrgUserId,
          action: "DOCUMENT_UPLOADED",
          entityType: "Document",
          entityId: "other-doc",
          metadata: { name: "Other tenant" },
          createdAt: new Date("2026-03-15T09:00:00.000Z"),
        },
      ],
    });

    await prisma.subscription.update({
      where: { organizationId },
      data: { planId: growthPlanId },
    });
    const growthDenied = await request(app).get("/api/v1/audit-logs").set(bearer(adminToken));
    expect(growthDenied.status).toBe(403);
    expect(growthDenied.body.code).toBe("FEATURE_NOT_AVAILABLE");
    expect(growthDenied.body.errors).toEqual(expect.objectContaining({ feature: "audit_logs" }));

    await prisma.subscription.update({
      where: { organizationId },
      data: { planId: businessPlanId },
    });

    const list = await request(app).get("/api/v1/audit-logs").set(bearer(adminToken));
    expect(list.status).toBe(200);
    expect(list.body.code).toBe("AUDIT_LOGS_RETRIEVED");
    expect(list.body.meta).toEqual({ page: 1, limit: 20, total: 4, totalPages: 1 });
    const items = list.body.data as AuditLogItem[];
    expect(items.map((item) => item.id)).toEqual([
      auditLogIds.subscription,
      auditLogIds.review,
      auditLogIds.leave,
      auditLogIds.document,
    ]);
    expect(items.map((item) => item.id)).not.toContain(auditLogIds.otherOrg);
    expect(items[0]).toMatchObject({
      action: "SUBSCRIPTION_SYNCED",
      entityType: "Subscription",
      entityId: "sub-1",
      metadata: { status: "ACTIVE" },
      actorUserId: null,
      actor: null,
    });
    expect(items[1].actor).toMatchObject({ id: hrUserId, email: hrEmail, role: "HR_MANAGER" });
    expect(items[3]).toMatchObject({
      action: "DOCUMENT_UPLOADED",
      entityType: "Document",
      entityId: "doc-1",
      metadata: { name: "Handbook", sizeBytes: 128 },
      ip: "127.0.0.1",
      userAgent: "vitest",
      actorUserId: adminUserId,
    });
    expect(items[3].createdAt).toBe("2026-01-10T09:00:00.000Z");

    const pageTwo = await request(app)
      .get("/api/v1/audit-logs?limit=2&page=2")
      .set(bearer(adminToken));
    expect(pageTwo.status).toBe(200);
    expect(pageTwo.body.meta).toEqual({ page: 2, limit: 2, total: 4, totalPages: 2 });
    expect((pageTwo.body.data as AuditLogItem[]).map((item) => item.id)).toEqual([
      auditLogIds.leave,
      auditLogIds.document,
    ]);

    const byAction = await request(app)
      .get("/api/v1/audit-logs?action=DOCUMENT_UPLOADED")
      .set(bearer(adminToken));
    expect(byAction.status).toBe(200);
    expect(byAction.body.meta.total).toBe(1);
    expect((byAction.body.data as AuditLogItem[])[0].id).toBe(auditLogIds.document);

    const byEntity = await request(app)
      .get("/api/v1/audit-logs?entityType=LeaveRequest&entityId=leave-123")
      .set(bearer(adminToken));
    expect(byEntity.status).toBe(200);
    expect(byEntity.body.meta.total).toBe(1);
    expect((byEntity.body.data as AuditLogItem[])[0].id).toBe(auditLogIds.leave);

    const byDate = await request(app)
      .get("/api/v1/audit-logs?from=2026-02-01&to=2026-02-28")
      .set(bearer(adminToken));
    expect(byDate.status).toBe(200);
    expect(byDate.body.meta.total).toBe(1);
    expect((byDate.body.data as AuditLogItem[])[0].id).toBe(auditLogIds.leave);

    const bySearch = await request(app)
      .get(`/api/v1/audit-logs?search=${encodeURIComponent(adminEmail)}`)
      .set(bearer(adminToken));
    expect(bySearch.status).toBe(200);
    expect(bySearch.body.meta.total).toBe(2);
    expect((bySearch.body.data as AuditLogItem[]).map((item) => item.id)).toEqual([
      auditLogIds.leave,
      auditLogIds.document,
    ]);
  });

  it("protects audit log detail by permission and tenant, and allows HR managers on Business", async () => {
    const detail = await request(app)
      .get(`/api/v1/audit-logs/${auditLogIds.document}`)
      .set(bearer(adminToken));
    expect(detail.status).toBe(200);
    expect(detail.body.code).toBe("AUDIT_LOG_RETRIEVED");
    expect(detail.body.data).toMatchObject({
      id: auditLogIds.document,
      action: "DOCUMENT_UPLOADED",
      actor: { id: adminUserId, email: adminEmail, role: "COMPANY_ADMIN" },
    });

    const foreignDetail = await request(app)
      .get(`/api/v1/audit-logs/${auditLogIds.otherOrg}`)
      .set(bearer(adminToken));
    expect(foreignDetail.status).toBe(404);
    expect(foreignDetail.body.code).toBe("AUDIT_LOG_NOT_FOUND");

    const missingDetail = await request(app)
      .get("/api/v1/audit-logs/nonexistent-audit-log")
      .set(bearer(adminToken));
    expect(missingDetail.status).toBe(404);
    expect(missingDetail.body.code).toBe("AUDIT_LOG_NOT_FOUND");

    const managerList = await request(app).get("/api/v1/audit-logs").set(bearer(managerToken));
    expect(managerList.status).toBe(403);
    expect(managerList.body.code).toBe("FORBIDDEN");

    const employeeList = await request(app).get("/api/v1/audit-logs").set(bearer(employeeToken));
    expect(employeeList.status).toBe(403);
    expect(employeeList.body.code).toBe("FORBIDDEN");

    const managerDetail = await request(app)
      .get(`/api/v1/audit-logs/${auditLogIds.document}`)
      .set(bearer(managerToken));
    expect(managerDetail.status).toBe(403);
    expect(managerDetail.body.code).toBe("FORBIDDEN");

    const hrList = await request(app).get("/api/v1/audit-logs").set(bearer(hrToken));
    expect(hrList.status).toBe(200);
    expect(hrList.body.meta.total).toBe(4);

    const unauthenticated = await request(app).get("/api/v1/audit-logs");
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.body.code).toBe("AUTH_REQUIRED");

    const invalidRange = await request(app)
      .get("/api/v1/audit-logs?from=2026-03-01&to=2026-02-01")
      .set(bearer(adminToken));
    expect(invalidRange.status).toBe(400);
    expect(invalidRange.body.code).toBe("VALIDATION_ERROR");
  });
});
