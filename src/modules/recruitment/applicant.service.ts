import type { HiringStage, Prisma } from "../../generated/prisma/client.js";
import { writeAuditLog } from "../../lib/audit.js";
import { conflict, notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import type { ApplicantView } from "./recruitment.interface.js";
import { applicantInclude, toApplicantView } from "./recruitment.interface.js";
import type {
  ChangeApplicantStageInput,
  CreateApplicantInput,
  ListApplicantsQuery,
  UpdateApplicantInput,
} from "./recruitment.validation.js";

export interface ApplicantListResult {
  items: ApplicantView[];
  total: number;
}

const STAGE_TRANSITIONS: Record<HiringStage, readonly HiringStage[]> = {
  APPLIED: ["SCREENING", "REJECTED"],
  SCREENING: ["INTERVIEW", "REJECTED"],
  INTERVIEW: ["OFFER", "REJECTED"],
  OFFER: ["HIRED", "REJECTED"],
  HIRED: [],
  REJECTED: [],
};

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

export async function listApplicants(
  auth: AuthContext | undefined,
  query: ListApplicantsQuery,
): Promise<ApplicantListResult> {
  const organizationId = requireOrganizationId(auth);
  const where: Prisma.ApplicantWhereInput = {
    organizationId,
    ...(query.jobOpeningId ? { jobOpeningId: query.jobOpeningId } : {}),
    ...(query.stage ? { stage: query.stage } : {}),
    ...(query.source ? { source: { contains: query.source, mode: "insensitive" } } : {}),
    ...(query.search
      ? {
          OR: [
            { firstName: { contains: query.search, mode: "insensitive" } },
            { lastName: { contains: query.search, mode: "insensitive" } },
            { email: { contains: query.search, mode: "insensitive" } },
            { phone: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const orderBy: Prisma.ApplicantOrderByWithRelationInput[] = [
    { [query.sortBy]: query.sortOrder },
    { createdAt: "desc" },
  ];
  const [applicants, total] = await Promise.all([
    prisma.applicant.findMany({
      where,
      include: applicantInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.applicant.count({ where }),
  ]);
  return { items: applicants.map(toApplicantView), total };
}

export async function getApplicant(
  auth: AuthContext | undefined,
  applicantId: string,
): Promise<ApplicantView> {
  const organizationId = requireOrganizationId(auth);
  const applicant = await prisma.applicant.findFirst({
    where: { id: applicantId, organizationId },
    include: applicantInclude,
  });
  if (!applicant) throw notFound("APPLICANT_NOT_FOUND", "Applicant not found");
  return toApplicantView(applicant);
}

export async function createApplicant(
  auth: AuthContext | undefined,
  input: CreateApplicantInput,
  meta: RequestMeta,
): Promise<ApplicantView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const created = await runTransaction(async (tx) => {
    const job = await tx.jobOpening.findFirst({
      where: { id: input.jobOpeningId, organizationId },
      select: { id: true, title: true, status: true },
    });
    if (!job) throw notFound("JOB_OPENING_NOT_FOUND", "Job opening not found");
    if (job.status === "CLOSED") {
      throw conflict("JOB_OPENING_CLOSED", "Applicants cannot be added to a closed job opening");
    }
    const duplicate = await tx.applicant.findUnique({
      where: {
        jobOpeningId_email: { jobOpeningId: job.id, email: input.email },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw conflict("APPLICANT_EMAIL_TAKEN", "An applicant with this email already exists for this job");
    }
    const applicant = await tx.applicant.create({
      data: {
        organizationId,
        jobOpeningId: job.id,
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        phone: input.phone ?? null,
        source: input.source ?? null,
        rating: input.rating ?? null,
        notes: input.notes ?? null,
        ...(input.appliedAt ? { appliedAt: input.appliedAt } : {}),
      },
      include: applicantInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "APPLICANT_CREATED",
      entityType: "Applicant",
      entityId: applicant.id,
      metadata: {
        jobOpeningId: job.id,
        email: applicant.email,
        stage: applicant.stage,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return applicant;
  });
  return toApplicantView(created);
}

export async function updateApplicant(
  auth: AuthContext | undefined,
  applicantId: string,
  input: UpdateApplicantInput,
  meta: RequestMeta,
): Promise<ApplicantView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const existing = await tx.applicant.findFirst({
      where: { id: applicantId, organizationId },
      select: { id: true, jobOpeningId: true, email: true },
    });
    if (!existing) throw notFound("APPLICANT_NOT_FOUND", "Applicant not found");
    if (input.email !== undefined && input.email !== existing.email) {
      const duplicate = await tx.applicant.findFirst({
        where: {
          organizationId,
          jobOpeningId: existing.jobOpeningId,
          email: input.email,
          id: { not: applicantId },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw conflict("APPLICANT_EMAIL_TAKEN", "An applicant with this email already exists for this job");
      }
    }
    const applicant = await tx.applicant.update({
      where: { id: applicantId },
      data: {
        ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
        ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.source !== undefined ? { source: input.source } : {}),
        ...(input.rating !== undefined ? { rating: input.rating } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
      include: applicantInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "APPLICANT_UPDATED",
      entityType: "Applicant",
      entityId: applicantId,
      metadata: { fields: Object.keys(input) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return applicant;
  });
  return toApplicantView(updated);
}

export async function changeApplicantStage(
  auth: AuthContext | undefined,
  applicantId: string,
  input: ChangeApplicantStageInput,
  meta: RequestMeta,
): Promise<ApplicantView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const existing = await tx.applicant.findFirst({
      where: { id: applicantId, organizationId },
      select: { id: true, stage: true, notes: true, jobOpeningId: true },
    });
    if (!existing) throw notFound("APPLICANT_NOT_FOUND", "Applicant not found");

    const allowed = STAGE_TRANSITIONS[existing.stage];
    if (input.stage === existing.stage || !allowed.includes(input.stage)) {
      throw conflict(
        "APPLICANT_INVALID_STAGE_TRANSITION",
        `Cannot move applicant from ${existing.stage} to ${input.stage}`,
        { from: existing.stage, to: input.stage, allowed },
      );
    }
    const note = input.note?.trim();
    const nextNotes =
      note && note.length > 0
        ? existing.notes
          ? `${existing.notes}\n${note}`
          : note
        : existing.notes;
    const now = new Date();
    const applicant = await tx.applicant.update({
      where: { id: applicantId },
      data: {
        stage: input.stage,
        notes: nextNotes,
        ...(input.stage === "HIRED" ? { hiredAt: now } : {}),
      },
      include: applicantInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "APPLICANT_STAGE_CHANGED",
      entityType: "Applicant",
      entityId: applicantId,
      metadata: {
        jobOpeningId: existing.jobOpeningId,
        from: existing.stage,
        to: input.stage,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return applicant;
  });
  return toApplicantView(updated);
}

export async function deleteApplicant(
  auth: AuthContext | undefined,
  applicantId: string,
  meta: RequestMeta,
): Promise<void> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  await runTransaction(async (tx) => {
    const existing = await tx.applicant.findFirst({
      where: { id: applicantId, organizationId },
      select: { id: true, email: true, jobOpeningId: true },
    });
    if (!existing) throw notFound("APPLICANT_NOT_FOUND", "Applicant not found");
    const documentCount = await tx.document.count({ where: { organizationId, applicantId } });
    if (documentCount > 0) {
      throw conflict(
        "APPLICANT_HAS_DOCUMENTS",
        "Applicant cannot be deleted while documents are attached",
        { documentCount },
      );
    }
    await tx.applicant.delete({ where: { id: applicantId } });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "APPLICANT_DELETED",
      entityType: "Applicant",
      entityId: applicantId,
      metadata: { email: existing.email, jobOpeningId: existing.jobOpeningId },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
}
