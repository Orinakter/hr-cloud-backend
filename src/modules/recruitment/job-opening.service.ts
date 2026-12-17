import type { HiringStage, Prisma } from "../../generated/prisma/client.js";
import { writeAuditLog } from "../../lib/audit.js";
import { badRequest, conflict, notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import type { JobOpeningView, RecruitmentFunnelView } from "./recruitment.interface.js";
import { jobOpeningInclude, toJobOpeningView } from "./recruitment.interface.js";
import type {
  CreateJobOpeningInput,
  ListJobOpeningsQuery,
  UpdateJobOpeningInput,
} from "./recruitment.validation.js";

export interface JobOpeningListResult {
  items: JobOpeningView[];
  total: number;
}

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

async function validateJobRelations(
  tx: Prisma.TransactionClient,
  organizationId: string,
  departmentId: string | null,
  designationId: string | null,
): Promise<void> {
  if (departmentId) {
    const department = await tx.department.findFirst({
      where: { id: departmentId, organizationId },
      select: { id: true },
    });
    if (!department) throw notFound("DEPARTMENT_NOT_FOUND", "Department not found");
  }
  if (designationId) {
    const designation = await tx.designation.findFirst({
      where: { id: designationId, organizationId },
      select: { id: true },
    });
    if (!designation) throw notFound("DESIGNATION_NOT_FOUND", "Designation not found");
  }
}

function assertSalaryRange(
  salaryMinCents: number | null,
  salaryMaxCents: number | null,
): void {
  if (
    salaryMinCents !== null &&
    salaryMaxCents !== null &&
    salaryMaxCents < salaryMinCents
  ) {
    throw badRequest("VALIDATION_ERROR", "Validation failed", [
      {
        path: "body.salaryMaxCents",
        message: "Maximum salary cannot be lower than minimum salary",
      },
    ]);
  }
}

export async function listJobOpenings(
  auth: AuthContext | undefined,
  query: ListJobOpeningsQuery,
): Promise<JobOpeningListResult> {
  const organizationId = requireOrganizationId(auth);
  const where: Prisma.JobOpeningWhereInput = {
    organizationId,
    ...(query.search
      ? {
          OR: [
            { title: { contains: query.search, mode: "insensitive" } },
            { location: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
    ...(query.departmentId ? { departmentId: query.departmentId } : {}),
    ...(query.designationId ? { designationId: query.designationId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.employmentType ? { employmentType: query.employmentType } : {}),
  };
  const orderBy: Prisma.JobOpeningOrderByWithRelationInput[] = [
    { [query.sortBy]: query.sortOrder },
    { createdAt: "desc" },
  ];
  const [jobs, total] = await Promise.all([
    prisma.jobOpening.findMany({
      where,
      include: jobOpeningInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.jobOpening.count({ where }),
  ]);
  return { items: jobs.map(toJobOpeningView), total };
}

export async function getJobOpening(
  auth: AuthContext | undefined,
  jobId: string,
): Promise<JobOpeningView> {
  const organizationId = requireOrganizationId(auth);
  const job = await prisma.jobOpening.findFirst({
    where: { id: jobId, organizationId },
    include: jobOpeningInclude,
  });
  if (!job) throw notFound("JOB_OPENING_NOT_FOUND", "Job opening not found");
  return toJobOpeningView(job);
}

export async function createJobOpening(
  auth: AuthContext | undefined,
  input: CreateJobOpeningInput,
  meta: RequestMeta,
): Promise<JobOpeningView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const departmentId = input.departmentId ?? null;
  const designationId = input.designationId ?? null;
  const salaryMinCents = input.salaryMinCents ?? null;
  const salaryMaxCents = input.salaryMaxCents ?? null;
  assertSalaryRange(salaryMinCents, salaryMaxCents);

  const created = await runTransaction(async (tx) => {
    await validateJobRelations(tx, organizationId, departmentId, designationId);
    const job = await tx.jobOpening.create({
      data: {
        organizationId,
        title: input.title,
        departmentId,
        designationId,
        location: input.location ?? null,
        employmentType: input.employmentType,
        description: input.description,
        requirements: input.requirements ?? null,
        salaryMinCents,
        salaryMaxCents,
        currency: input.currency,
        vacancies: input.vacancies,
        status: input.status,
        closingDate: input.closingDate ?? null,
        openedByUserId: actor.userId,
      },
      include: jobOpeningInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "JOB_OPENING_CREATED",
      entityType: "JobOpening",
      entityId: job.id,
      metadata: { title: job.title, status: job.status, vacancies: job.vacancies },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return job;
  });
  return toJobOpeningView(created);
}

export async function updateJobOpening(
  auth: AuthContext | undefined,
  jobId: string,
  input: UpdateJobOpeningInput,
  meta: RequestMeta,
): Promise<JobOpeningView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const existing = await tx.jobOpening.findFirst({
      where: { id: jobId, organizationId },
      select: {
        id: true,
        title: true,
        departmentId: true,
        designationId: true,
        salaryMinCents: true,
        salaryMaxCents: true,
      },
    });
    if (!existing) throw notFound("JOB_OPENING_NOT_FOUND", "Job opening not found");

    const nextDepartmentId =
      input.departmentId !== undefined ? input.departmentId : existing.departmentId;
    const nextDesignationId =
      input.designationId !== undefined ? input.designationId : existing.designationId;
    await validateJobRelations(tx, organizationId, nextDepartmentId, nextDesignationId);

    const nextMin =
      input.salaryMinCents !== undefined ? input.salaryMinCents : existing.salaryMinCents;
    const nextMax =
      input.salaryMaxCents !== undefined ? input.salaryMaxCents : existing.salaryMaxCents;
    assertSalaryRange(nextMin, nextMax);

    const job = await tx.jobOpening.update({
      where: { id: jobId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
        ...(input.designationId !== undefined ? { designationId: input.designationId } : {}),
        ...(input.location !== undefined ? { location: input.location } : {}),
        ...(input.employmentType !== undefined ? { employmentType: input.employmentType } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.requirements !== undefined ? { requirements: input.requirements } : {}),
        ...(input.salaryMinCents !== undefined ? { salaryMinCents: input.salaryMinCents } : {}),
        ...(input.salaryMaxCents !== undefined ? { salaryMaxCents: input.salaryMaxCents } : {}),
        ...(input.currency !== undefined ? { currency: input.currency } : {}),
        ...(input.vacancies !== undefined ? { vacancies: input.vacancies } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.closingDate !== undefined ? { closingDate: input.closingDate } : {}),
      },
      include: jobOpeningInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "JOB_OPENING_UPDATED",
      entityType: "JobOpening",
      entityId: jobId,
      metadata: { fields: Object.keys(input) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return job;
  });
  return toJobOpeningView(updated);
}

export async function deleteJobOpening(
  auth: AuthContext | undefined,
  jobId: string,
  meta: RequestMeta,
): Promise<void> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  await runTransaction(async (tx) => {
    const existing = await tx.jobOpening.findFirst({
      where: { id: jobId, organizationId },
      select: { id: true, title: true },
    });
    if (!existing) throw notFound("JOB_OPENING_NOT_FOUND", "Job opening not found");
    const applicantCount = await tx.applicant.count({ where: { organizationId, jobOpeningId: jobId } });
    if (applicantCount > 0) {
      throw conflict(
        "JOB_OPENING_IN_USE",
        "Job opening cannot be deleted while applicants reference it",
        { applicantCount },
      );
    }
    await tx.jobOpening.delete({ where: { id: jobId } });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "JOB_OPENING_DELETED",
      entityType: "JobOpening",
      entityId: jobId,
      metadata: { title: existing.title },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
}

export async function getRecruitmentFunnel(
  auth: AuthContext | undefined,
  jobId: string,
): Promise<RecruitmentFunnelView> {
  const organizationId = requireOrganizationId(auth);
  const job = await prisma.jobOpening.findFirst({
    where: { id: jobId, organizationId },
    select: { id: true, title: true, status: true, vacancies: true },
  });
  if (!job) throw notFound("JOB_OPENING_NOT_FOUND", "Job opening not found");
  const groups = await prisma.applicant.groupBy({
    by: ["stage"],
    where: { organizationId, jobOpeningId: jobId },
    _count: { _all: true },
  });
  const stages: Record<HiringStage, number> = {
    APPLIED: 0,
    SCREENING: 0,
    INTERVIEW: 0,
    OFFER: 0,
    HIRED: 0,
    REJECTED: 0,
  };
  let totalApplicants = 0;
  for (const group of groups) {
    stages[group.stage] = group._count._all;
    totalApplicants += group._count._all;
  }
  return {
    jobOpeningId: job.id,
    title: job.title,
    status: job.status,
    vacancies: job.vacancies,
    totalApplicants,
    hiredCount: stages.HIRED,
    openVacancies: Math.max(0, job.vacancies - stages.HIRED),
    stages,
  };
}
