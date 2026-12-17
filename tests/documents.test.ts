import { randomBytes } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const cloudinaryMock = vi.hoisted(() => {
  const state = {
    uploads: [] as Array<{ options: Record<string, unknown>; buffer: Buffer }>,
    destroyCalls: [] as Array<{ publicId: string; options: Record<string, unknown> }>,
    privateDownloadCalls: [] as Array<{ publicId: string; format: string; options: Record<string, unknown> }>,
    counter: 0,
  };

  function detectFormat(buffer: Buffer): string {
    if (buffer.subarray(0, 4).toString("utf8") === "%PDF") return "pdf";
    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (buffer.length >= 8 && buffer.subarray(0, 8).equals(pngSignature)) return "png";
    return "bin";
  }

  const uploader = {
    upload_stream: (
      options: Record<string, unknown>,
      callback: (error?: unknown, result?: Record<string, unknown>) => void,
    ) => {
      const chunks: Buffer[] = [];
      let finished = false;
      const finish = (chunk?: Buffer | string): void => {
        if (finished) return;
        finished = true;
        if (chunk !== undefined) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        const buffer = Buffer.concat(chunks);
        state.counter += 1;
        state.uploads.push({ options, buffer });
        const folder = typeof options.folder === "string" ? options.folder : "";
        const requestedId =
          typeof options.public_id === "string" ? options.public_id : `mock-${state.counter}`;
        const publicId = folder.length > 0 ? `${folder}/${requestedId}` : requestedId;
        const resourceType = typeof options.resource_type === "string" ? options.resource_type : "raw";
        const format = detectFormat(buffer);
        const secureUrl = `https://res.cloudinary.com/test-cloud/${resourceType}/upload/v1/${publicId}.${format}`;
        callback(undefined, {
          public_id: publicId,
          resource_type: resourceType,
          format,
          width: resourceType === "image" ? 1 : undefined,
          height: resourceType === "image" ? 1 : undefined,
          bytes: buffer.length,
          secure_url: secureUrl,
        });
      };
      const stream = {
        on: (_event: string, _handler: (...args: unknown[]) => void) => stream,
        end: (chunk?: Buffer | string) => {
          finish(chunk);
          return stream;
        },
      };
      return stream;
    },
    destroy: async (publicId: string, options: Record<string, unknown>) => {
      state.destroyCalls.push({ publicId, options });
      return { result: "ok" };
    },
  };

  const utils = {
    private_download_url: (
      publicId: string,
      format: string,
      options: Record<string, unknown>,
    ): string => {
      state.privateDownloadCalls.push({ publicId, format, options });
      return `https://api.cloudinary.com/v1_1/test-cloud/raw/download?public_id=${encodeURIComponent(publicId)}&format=${format}&expires_at=${String(options.expires_at ?? "")}&signature=mock-signature`;
    },
  };

  return {
    state,
    v2: {
      config: () => undefined,
      uploader,
      utils,
    },
  };
});

vi.mock("cloudinary", () => ({ v2: cloudinaryMock.v2 }));

import { createApp } from "../src/app.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
import { prisma } from "../src/lib/prisma.js";
import { MAX_DOCUMENT_SIZE_BYTES, validateUploadedFile } from "../src/modules/documents/document-file.js";

const app = createApp();
const unique = `${Date.now()}-${randomBytes(4).toString("hex")}`;
const password = "StrongPass123";
const adminEmail = `doc-admin-${unique}@example.test`;
const managerEmail = `doc-manager-${unique}@example.test`;
const employeeAEmail = `doc-emp-a-${unique}@example.test`;
const employeeBEmail = `doc-emp-b-${unique}@example.test`;
const lowLimitPlanCode = `DOCLIMIT_${unique.replace(/[^a-zA-Z0-9]/g, "").toUpperCase()}`;

const SAMPLE_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lzB9WQAAAABJRU5ErkJggg==",
  "base64",
);
const SAMPLE_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n",
  "utf8",
);
const UPDATED_PDF = Buffer.from(
  "%PDF-1.5\n1 0 obj\n<< /Type /Catalog /Updated true >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n",
  "utf8",
);
const LEGACY_DOC = Buffer.concat([
  Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
  Buffer.alloc(32),
]);

let organizationId = "";
let adminUserId = "";
let adminToken = "";
let managerToken = "";
let empAToken = "";
let empBToken = "";
let deptAId = "";
let deptBId = "";
let empAId = "";
let empBId = "";
let applicantId = "";
let privateDocId = "";
let publicDocId = "";
let empADocId = "";
let applicantDocId = "";
let originalPlanId = "";
let lowLimitPlanId = "";

function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

describe("cloudinary documents, validation, scopes and avatar updates", () => {
  beforeEach(() => {
    cloudinaryMock.state.uploads.length = 0;
    cloudinaryMock.state.destroyCalls.length = 0;
    cloudinaryMock.state.privateDownloadCalls.length = 0;
  });

  afterAll(async () => {
    if (organizationId) {
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
    await prisma.user.deleteMany({
      where: {
        email: { in: [adminEmail, managerEmail, employeeAEmail, employeeBEmail] },
      },
    });
    if (lowLimitPlanId) {
      await prisma.plan.deleteMany({ where: { id: lowLimitPlanId } });
    }
    await prisma.$disconnect();
  });

  it("validates file types from magic bytes, MIME and extension", async () => {
    const pdf = await validateUploadedFile({
      originalname: "Employee Handbook.pdf",
      mimetype: "application/pdf",
      size: SAMPLE_PDF.length,
      buffer: SAMPLE_PDF,
    });
    expect(pdf).toMatchObject({
      extension: "pdf",
      mimeType: "application/pdf",
      kind: "document",
      resourceType: "raw",
      baseName: "Employee Handbook",
      sizeBytes: SAMPLE_PDF.length,
    });

    const png = await validateUploadedFile({
      originalname: "avatar.PNG",
      mimetype: "image/png",
      size: SAMPLE_PNG.length,
      buffer: SAMPLE_PNG,
    });
    expect(png).toMatchObject({
      extension: "png",
      mimeType: "image/png",
      kind: "image",
      resourceType: "image",
    });

    const doc = await validateUploadedFile({
      originalname: "legacy.doc",
      mimetype: "application/msword",
      size: LEGACY_DOC.length,
      buffer: LEGACY_DOC,
    });
    expect(doc).toMatchObject({ extension: "doc", mimeType: "application/msword", kind: "document" });

    await expect(
      validateUploadedFile({
        originalname: "fake.pdf",
        mimetype: "application/pdf",
        size: 16,
        buffer: Buffer.from("MZ not a pdf file"),
      }),
    ).rejects.toMatchObject({ code: "INVALID_FILE_TYPE", statusCode: 400 });

    await expect(
      validateUploadedFile({
        originalname: "photo.png",
        mimetype: "application/pdf",
        size: SAMPLE_PNG.length,
        buffer: SAMPLE_PNG,
      }),
    ).rejects.toMatchObject({ code: "INVALID_FILE_TYPE" });

    await expect(
      validateUploadedFile({
        originalname: "empty.pdf",
        mimetype: "application/pdf",
        size: 0,
        buffer: Buffer.alloc(0),
      }),
    ).rejects.toMatchObject({ code: "FILE_REQUIRED" });

    await expect(
      validateUploadedFile({
        originalname: "evil.pdf",
        mimetype: "application/pdf",
        size: 12,
        buffer: Buffer.from("not really a document"),
      }),
    ).rejects.toMatchObject({ code: "INVALID_FILE_TYPE" });
  });

  it("registers an organization, sets up scoped employees and validates uploads", async () => {
    const register = await request(app).post("/api/v1/auth/register").send({
      name: "Doc Admin",
      email: adminEmail,
      password,
      organizationName: `Doc Org ${unique}`,
    });
    expect(register.status).toBe(201);
    adminToken = register.body.data.accessToken as string;
    organizationId = register.body.data.organization.id as string;
    const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: adminEmail } });
    adminUserId = adminUser.id;
    originalPlanId = (await prisma.subscription.findUniqueOrThrow({ where: { organizationId } })).planId;

    const passwordHash = await hashPassword(password);
    const managerUser = await prisma.user.create({
      data: {
        email: managerEmail,
        name: "Doc Manager",
        passwordHash,
        role: "DEPARTMENT_MANAGER",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });
    const empAUser = await prisma.user.create({
      data: {
        email: employeeAEmail,
        name: "Doc Employee A",
        passwordHash,
        role: "EMPLOYEE",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });
    const empBUser = await prisma.user.create({
      data: {
        email: employeeBEmail,
        name: "Doc Employee B",
        passwordHash,
        role: "EMPLOYEE",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });
    managerToken = (
      await signAccessToken({ userId: managerUser.id, organizationId, role: "DEPARTMENT_MANAGER" })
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
        employeeCode: "PD001",
        firstName: "Doc",
        lastName: "Manager",
        dateOfJoining: new Date("2024-01-01"),
        departmentId: deptAId,
      },
    });
    const empA = await prisma.employee.create({
      data: {
        organizationId,
        userId: empAUser.id,
        employeeCode: "PD002",
        firstName: "Doc",
        lastName: "EmployeeA",
        dateOfJoining: new Date("2024-01-01"),
        departmentId: deptAId,
        managerId: managerEmployee.id,
      },
    });
    empAId = empA.id;
    const empB = await prisma.employee.create({
      data: {
        organizationId,
        userId: empBUser.id,
        employeeCode: "PD003",
        firstName: "Doc",
        lastName: "EmployeeB",
        dateOfJoining: new Date("2024-01-01"),
        departmentId: deptBId,
      },
    });
    empBId = empB.id;

    const jobOpening = await prisma.jobOpening.create({
      data: {
        organizationId,
        title: "Backend Engineer",
        description: "Build document APIs",
        openedByUserId: adminUserId,
      },
    });
    const applicant = await prisma.applicant.create({
      data: {
        organizationId,
        jobOpeningId: jobOpening.id,
        firstName: "Doc",
        lastName: "Applicant",
        email: `doc-applicant-${unique}@example.test`,
      },
    });
    applicantId = applicant.id;

    const missingFile = await request(app)
      .post("/api/v1/documents")
      .set(bearer(adminToken));
    expect(missingFile.status).toBe(400);
    expect(missingFile.body.code).toBe("FILE_REQUIRED");

    const fakePdf = await request(app)
      .post("/api/v1/documents")
      .set(bearer(adminToken))
      .field("employeeId", empAId)
      .field("visibility", "PRIVATE")
      .attach("file", Buffer.from("MZ this is not a pdf"), {
        filename: "fake.pdf",
        contentType: "application/pdf",
      });
    expect(fakePdf.status).toBe(400);
    expect(fakePdf.body.code).toBe("INVALID_FILE_TYPE");

    const privateUpload = await request(app)
      .post("/api/v1/documents")
      .set(bearer(adminToken))
      .field("name", "Offer Letter")
      .field("category", "EMPLOYEE_DOCUMENT")
      .field("visibility", "PRIVATE")
      .field("employeeId", empAId)
      .attach("file", SAMPLE_PDF, { filename: "offer.pdf", contentType: "application/pdf" });
    expect(privateUpload.status).toBe(201);
    privateDocId = privateUpload.body.data.id as string;
    expect(privateUpload.body.data).toMatchObject({
      name: "Offer Letter",
      originalName: "offer.pdf",
      mimeType: "application/pdf",
      extension: "pdf",
      sizeBytes: SAMPLE_PDF.length,
      category: "EMPLOYEE_DOCUMENT",
      visibility: "PRIVATE",
      deliveryType: "private",
      resourceType: "raw",
      secureUrl: null,
    });
    expect(privateUpload.body.data.publicId).toBeUndefined();
    expect(privateUpload.body.data.employee.id).toBe(empAId);
    expect(privateUpload.body.data.uploadedBy.email).toBe(adminEmail);
    const privateUploadOptions = cloudinaryMock.state.uploads.at(-1)?.options;
    expect(privateUploadOptions).toMatchObject({
      folder: `hr-cloud/${organizationId}/documents`,
      resource_type: "raw",
      type: "private",
    });

    const publicUpload = await request(app)
      .post("/api/v1/documents")
      .set(bearer(adminToken))
      .field("name", "Policy Image")
      .field("category", "ORGANIZATION_DOCUMENT")
      .field("visibility", "PUBLIC")
      .field("employeeId", empBId)
      .attach("file", SAMPLE_PNG, { filename: "policy.png", contentType: "image/png" });
    expect(publicUpload.status).toBe(201);
    publicDocId = publicUpload.body.data.id as string;
    expect(publicUpload.body.data).toMatchObject({
      visibility: "PUBLIC",
      deliveryType: "upload",
      resourceType: "image",
      format: "png",
      width: 1,
      height: 1,
    });
    expect(publicUpload.body.data.secureUrl).toMatch(/^https:\/\/res\.cloudinary\.com\/test-cloud\/image\/upload\//);
    expect(cloudinaryMock.state.uploads.at(-1)?.options).toMatchObject({
      folder: `hr-cloud/${organizationId}/documents`,
      resource_type: "image",
      type: "upload",
    });

    const invalidMagic = await request(app)
      .post("/api/v1/documents")
      .set(bearer(adminToken))
      .field("employeeId", empAId)
      .attach("file", Buffer.from("not a real png"), {
        filename: "evil.png",
        contentType: "image/png",
      });
    expect(invalidMagic.status).toBe(400);
    expect(invalidMagic.body.code).toBe("INVALID_FILE_TYPE");

    const oversized = await request(app)
      .post("/api/v1/documents")
      .set(bearer(adminToken))
      .attach("file", Buffer.alloc(MAX_DOCUMENT_SIZE_BYTES + 1, 0x25), {
        filename: "too-big.pdf",
        contentType: "application/pdf",
      });
    expect(oversized.status).toBe(413);
    expect(oversized.body.code).toBe("FILE_TOO_LARGE");
  });

  it("enforces employee and manager document scopes with authorized signed downloads", async () => {
    const employeeUpload = await request(app)
      .post("/api/v1/documents")
      .set(bearer(empAToken))
      .field("name", "My Contract")
      .field("visibility", "PRIVATE")
      .field("employeeId", empAId)
      .attach("file", SAMPLE_PDF, { filename: "contract.pdf", contentType: "application/pdf" });
    expect(employeeUpload.status).toBe(201);
    empADocId = employeeUpload.body.data.id as string;
    expect(employeeUpload.body.data.uploadedBy.email).toBe(employeeAEmail);

    const employeeOutOfScope = await request(app)
      .post("/api/v1/documents")
      .set(bearer(empAToken))
      .field("employeeId", empBId)
      .attach("file", SAMPLE_PNG, { filename: "other.png", contentType: "image/png" });
    expect(employeeOutOfScope.status).toBe(403);
    expect(employeeOutOfScope.body.code).toBe("DOCUMENT_SCOPE_FORBIDDEN");

    const managerUpload = await request(app)
      .post("/api/v1/documents")
      .set(bearer(managerToken))
      .field("name", "Manager Note")
      .field("employeeId", empAId)
      .attach("file", SAMPLE_PDF, { filename: "note.pdf", contentType: "application/pdf" });
    expect(managerUpload.status).toBe(201);
    const managerDocId = managerUpload.body.data.id as string;

    const employeeList = await request(app)
      .get("/api/v1/documents")
      .set(bearer(empAToken));
    expect(employeeList.status).toBe(200);
    expect(employeeList.body.meta.total).toBe(3);
    const employeeDocIds = (employeeList.body.data as Array<{ id: string }>).map((item) => item.id);
    expect(employeeDocIds).toEqual(expect.arrayContaining([privateDocId, empADocId, managerDocId]));
    expect(employeeDocIds).not.toContain(publicDocId);

    const managerList = await request(app)
      .get("/api/v1/documents")
      .set(bearer(managerToken));
    expect(managerList.status).toBe(200);
    expect(managerList.body.meta.total).toBe(3);
    expect(
      (managerList.body.data as Array<{ id: string }>).map((item) => item.id),
    ).not.toContain(publicDocId);

    const adminList = await request(app)
      .get("/api/v1/documents")
      .set(bearer(adminToken));
    expect(adminList.status).toBe(200);
    expect(adminList.body.meta.total).toBe(4);

    const searchList = await request(app)
      .get("/api/v1/documents?search=Offer")
      .set(bearer(adminToken));
    expect(searchList.status).toBe(200);
    expect(searchList.body.meta.total).toBe(1);
    expect(searchList.body.data[0].id).toBe(privateDocId);

    const ownDetail = await request(app)
      .get(`/api/v1/documents/${privateDocId}`)
      .set(bearer(empAToken));
    expect(ownDetail.status).toBe(200);
    expect(ownDetail.body.data.secureUrl).toBeNull();
    expect(ownDetail.body.data.deliveryType).toBe("private");

    const foreignDetail = await request(app)
      .get(`/api/v1/documents/${publicDocId}`)
      .set(bearer(empAToken));
    expect(foreignDetail.status).toBe(404);
    expect(foreignDetail.body.code).toBe("DOCUMENT_NOT_FOUND");

    const download = await request(app)
      .get(`/api/v1/documents/${privateDocId}/download`)
      .set(bearer(empAToken));
    expect(download.status).toBe(200);
    expect(download.body.data.url).toContain("signature=mock-signature");
    expect(typeof download.body.data.expiresAt).toBe("string");
    const storedPrivate = await prisma.document.findUniqueOrThrow({
      where: { id: privateDocId },
      select: { publicId: true },
    });
    const lastDownloadCall = cloudinaryMock.state.privateDownloadCalls.at(-1);
    expect(lastDownloadCall?.publicId).toBe(storedPrivate.publicId);
    expect(lastDownloadCall?.format).toBe("pdf");
    expect(lastDownloadCall?.options).toMatchObject({
      resource_type: "raw",
      type: "private",
    });
    expect(typeof lastDownloadCall?.options.expires_at).toBe("number");

    const unauthenticatedDownload = await request(app).get(
      `/api/v1/documents/${privateDocId}/download`,
    );
    expect(unauthenticatedDownload.status).toBe(401);
    expect(unauthenticatedDownload.body.code).toBe("AUTH_REQUIRED");

    const forbiddenDownload = await request(app)
      .get(`/api/v1/documents/${publicDocId}/download`)
      .set(bearer(empAToken));
    expect(forbiddenDownload.status).toBe(404);
    expect(forbiddenDownload.body.code).toBe("DOCUMENT_NOT_FOUND");

    const adminUpdate = await request(app)
      .patch(`/api/v1/documents/${empADocId}`)
      .set(bearer(adminToken))
      .send({ name: "Renamed Contract" });
    expect(adminUpdate.status).toBe(200);
    expect(adminUpdate.body.data.name).toBe("Renamed Contract");

    const invalidUpdate = await request(app)
      .patch(`/api/v1/documents/${empADocId}`)
      .set(bearer(adminToken))
      .send({});
    expect(invalidUpdate.status).toBe(400);
    expect(invalidUpdate.body.code).toBe("VALIDATION_ERROR");
  });

  it("enforces storage limits, validates targets and updates avatars with cleanup", async () => {
    const lowLimitPlan = await prisma.plan.create({
      data: {
        code: lowLimitPlanCode,
        name: "Doc Limit Test",
        description: "Temporary test plan with zero storage",
        maxEmployees: 100,
        maxStorageMb: 0,
        maxAdminSeats: 10,
        features: ["core_hr", "documents"],
        isPublic: false,
        isActive: true,
      },
    });
    lowLimitPlanId = lowLimitPlan.id;
    await prisma.subscription.update({
      where: { organizationId },
      data: { planId: lowLimitPlanId },
    });

    const overLimit = await request(app)
      .post("/api/v1/documents")
      .set(bearer(adminToken))
      .field("employeeId", empAId)
      .attach("file", SAMPLE_PDF, { filename: "blocked.pdf", contentType: "application/pdf" });
    expect(overLimit.status).toBe(403);
    expect(overLimit.body.code).toBe("PLAN_LIMIT_REACHED");
    expect(overLimit.body.errors).toEqual(expect.objectContaining({ limitType: "STORAGE" }));
    expect(cloudinaryMock.state.uploads).toHaveLength(0);

    await prisma.subscription.update({
      where: { organizationId },
      data: { planId: originalPlanId },
    });

    const missingEmployee = await request(app)
      .post("/api/v1/documents")
      .set(bearer(adminToken))
      .field("employeeId", "nonexistent-employee-id")
      .attach("file", SAMPLE_PDF, { filename: "missing.pdf", contentType: "application/pdf" });
    expect(missingEmployee.status).toBe(404);
    expect(missingEmployee.body.code).toBe("EMPLOYEE_NOT_FOUND");

    const bothTargets = await request(app)
      .post("/api/v1/documents")
      .set(bearer(adminToken))
      .field("employeeId", empAId)
      .field("applicantId", applicantId)
      .attach("file", SAMPLE_PDF, { filename: "both.pdf", contentType: "application/pdf" });
    expect(bothTargets.status).toBe(400);
    expect(bothTargets.body.code).toBe("VALIDATION_ERROR");

    const applicantUpload = await request(app)
      .post("/api/v1/documents")
      .set(bearer(adminToken))
      .field("name", "Applicant Resume")
      .field("category", "APPLICANT_RESUME")
      .field("applicantId", applicantId)
      .attach("file", SAMPLE_PDF, { filename: "resume.pdf", contentType: "application/pdf" });
    expect(applicantUpload.status).toBe(201);
    applicantDocId = applicantUpload.body.data.id as string;
    expect(applicantUpload.body.data.applicant.id).toBe(applicantId);
    expect(applicantUpload.body.data.category).toBe("APPLICANT_RESUME");
    expect(applicantUpload.body.data.employee).toBeNull();

    const applicantScopeDenied = await request(app)
      .post("/api/v1/documents")
      .set(bearer(managerToken))
      .field("applicantId", applicantId)
      .attach("file", SAMPLE_PDF, { filename: "resume.pdf", contentType: "application/pdf" });
    expect(applicantScopeDenied.status).toBe(403);
    expect(applicantScopeDenied.body.code).toBe("DOCUMENT_SCOPE_FORBIDDEN");

    const nonImageAvatar = await request(app)
      .post("/api/v1/documents/avatar")
      .set(bearer(empAToken))
      .attach("file", SAMPLE_PDF, { filename: "avatar.pdf", contentType: "application/pdf" });
    expect(nonImageAvatar.status).toBe(400);
    expect(nonImageAvatar.body.code).toBe("INVALID_FILE_TYPE");

    const avatarUpload = await request(app)
      .post("/api/v1/documents/avatar")
      .set(bearer(empAToken))
      .attach("file", SAMPLE_PNG, { filename: "avatar.png", contentType: "image/png" });
    expect(avatarUpload.status).toBe(200);
    const firstAvatarUrl = avatarUpload.body.data.avatarUrl as string;
    expect(firstAvatarUrl).toMatch(/^https:\/\/res\.cloudinary\.com\/test-cloud\/image\/upload\//);
    expect(cloudinaryMock.state.uploads.at(-1)?.options).toMatchObject({
      folder: `hr-cloud/${organizationId}/avatars`,
      resource_type: "image",
      type: "upload",
    });
    const userAfterFirstAvatar = await prisma.user.findUniqueOrThrow({
      where: { email: employeeAEmail },
      select: { avatarUrl: true, avatarPublicId: true },
    });
    expect(userAfterFirstAvatar.avatarUrl).toBe(firstAvatarUrl);
    expect(userAfterFirstAvatar.avatarPublicId).toBeTruthy();
    const firstAvatarPublicId = userAfterFirstAvatar.avatarPublicId as string;

    const avatarReplacement = await request(app)
      .post("/api/v1/documents/avatar")
      .set(bearer(empAToken))
      .attach("file", SAMPLE_PNG, { filename: "avatar-new.png", contentType: "image/png" });
    expect(avatarReplacement.status).toBe(200);
    const userAfterSecondAvatar = await prisma.user.findUniqueOrThrow({
      where: { email: employeeAEmail },
      select: { avatarUrl: true, avatarPublicId: true },
    });
    expect(userAfterSecondAvatar.avatarUrl).toBe(avatarReplacement.body.data.avatarUrl);
    expect(userAfterSecondAvatar.avatarPublicId).not.toBe(firstAvatarPublicId);
    expect(cloudinaryMock.state.destroyCalls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          publicId: firstAvatarPublicId,
          options: expect.objectContaining({ resource_type: "image", type: "upload" }),
        }),
      ]),
    );
    expect(empBToken).toBeTruthy();
    expect(applicantDocId).toBeTruthy();
  });

  it("replaces and deletes documents with Cloudinary cleanup and RBAC checks", async () => {
    const beforeReplace = await prisma.document.findUniqueOrThrow({
      where: { id: privateDocId },
      select: { publicId: true, sizeBytes: true },
    });

    const invalidReplace = await request(app)
      .put(`/api/v1/documents/${privateDocId}/file`)
      .set(bearer(adminToken))
      .attach("file", Buffer.from("not a pdf"), { filename: "bad.pdf", contentType: "application/pdf" });
    expect(invalidReplace.status).toBe(400);
    expect(invalidReplace.body.code).toBe("INVALID_FILE_TYPE");
    expect(cloudinaryMock.state.uploads).toHaveLength(0);

    const replaced = await request(app)
      .put(`/api/v1/documents/${privateDocId}/file`)
      .set(bearer(adminToken))
      .attach("file", UPDATED_PDF, { filename: "offer-v2.pdf", contentType: "application/pdf" });
    expect(replaced.status).toBe(200);
    expect(replaced.body.data.originalName).toBe("offer-v2.pdf");
    expect(replaced.body.data.sizeBytes).toBe(UPDATED_PDF.length);
    expect(replaced.body.data.visibility).toBe("PRIVATE");
    expect(replaced.body.data.secureUrl).toBeNull();
    const afterReplace = await prisma.document.findUniqueOrThrow({
      where: { id: privateDocId },
      select: { publicId: true, resourceType: true, deliveryType: true },
    });
    expect(afterReplace.publicId).not.toBe(beforeReplace.publicId);
    expect(cloudinaryMock.state.uploads.at(-1)?.options).toMatchObject({
      folder: `hr-cloud/${organizationId}/documents`,
      resource_type: "raw",
      type: "private",
    });
    expect(cloudinaryMock.state.destroyCalls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ publicId: beforeReplace.publicId }),
      ]),
    );

    const employeeDelete = await request(app)
      .delete(`/api/v1/documents/${empADocId}`)
      .set(bearer(empAToken));
    expect(employeeDelete.status).toBe(403);
    expect(employeeDelete.body.code).toBe("FORBIDDEN");

    const adminDelete = await request(app)
      .delete(`/api/v1/documents/${privateDocId}`)
      .set(bearer(adminToken));
    expect(adminDelete.status).toBe(200);
    expect(adminDelete.body.data.deleted).toBe(true);
    expect(cloudinaryMock.state.destroyCalls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          publicId: afterReplace.publicId,
          options: expect.objectContaining({
            resource_type: afterReplace.resourceType,
            type: afterReplace.deliveryType,
          }),
        }),
      ]),
    );
    const deletedRow = await prisma.document.findUnique({ where: { id: privateDocId } });
    expect(deletedRow).toBeNull();

    const deletedRead = await request(app)
      .get(`/api/v1/documents/${privateDocId}`)
      .set(bearer(adminToken));
    expect(deletedRead.status).toBe(404);
    expect(deletedRead.body.code).toBe("DOCUMENT_NOT_FOUND");
    expect(empAId).toBeTruthy();
    expect(empBId).toBeTruthy();
    expect(deptAId).toBeTruthy();
    expect(deptBId).toBeTruthy();
  });
});
