import type {
  Applicant,
  HiringStage,
  JobOpening,
  Prisma,
} from "../../generated/prisma/client.js";
import { formatDateOnly } from "../../lib/date.js";

export const jobOpeningInclude = {
  department: { select: { id: true, name: true } },
  designation: { select: { id: true, title: true } },
  openedBy: { select: { id: true, name: true, email: true } },
  _count: { select: { applicants: true } },
} satisfies Prisma.JobOpeningInclude;

export type JobOpeningWithRelations = Prisma.JobOpeningGetPayload<{
  include: typeof jobOpeningInclude;
}>;

export interface JobOpeningView {
  id: string;
  title: string;
  departmentId: string | null;
  department: { id: string; name: string } | null;
  designationId: string | null;
  designation: { id: string; title: string } | null;
  location: string | null;
  employmentType: string;
  description: string;
  requirements: string | null;
  salaryMinCents: number | null;
  salaryMaxCents: number | null;
  currency: string;
  vacancies: number;
  status: string;
  closingDate: string | null;
  openedByUserId: string | null;
  openedBy: { id: string; name: string; email: string } | null;
  applicantCount: number;
  createdAt: string;
  updatedAt: string;
}

export function toJobOpeningView(job: JobOpeningWithRelations): JobOpeningView {
  return {
    id: job.id,
    title: job.title,
    departmentId: job.departmentId,
    department: job.department,
    designationId: job.designationId,
    designation: job.designation,
    location: job.location,
    employmentType: job.employmentType,
    description: job.description,
    requirements: job.requirements,
    salaryMinCents: job.salaryMinCents,
    salaryMaxCents: job.salaryMaxCents,
    currency: job.currency,
    vacancies: job.vacancies,
    status: job.status,
    closingDate: formatDateOnly(job.closingDate),
    openedByUserId: job.openedByUserId,
    openedBy: job.openedBy,
    applicantCount: job._count.applicants,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
  };
}

export const applicantInclude = {
  jobOpening: {
    select: {
      id: true,
      title: true,
      status: true,
      departmentId: true,
      department: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.ApplicantInclude;

export type ApplicantWithRelations = Prisma.ApplicantGetPayload<{
  include: typeof applicantInclude;
}>;

export interface ApplicantView {
  id: string;
  jobOpeningId: string;
  jobOpening: {
    id: string;
    title: string;
    status: string;
    departmentId: string | null;
    department: { id: string; name: string } | null;
  };
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string | null;
  stage: string;
  source: string | null;
  rating: number | null;
  notes: string | null;
  appliedAt: string;
  hiredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toApplicantView(applicant: ApplicantWithRelations): ApplicantView {
  return {
    id: applicant.id,
    jobOpeningId: applicant.jobOpeningId,
    jobOpening: applicant.jobOpening,
    firstName: applicant.firstName,
    lastName: applicant.lastName,
    fullName: `${applicant.firstName} ${applicant.lastName}`.trim(),
    email: applicant.email,
    phone: applicant.phone,
    stage: applicant.stage,
    source: applicant.source,
    rating: applicant.rating,
    notes: applicant.notes,
    appliedAt: applicant.appliedAt.toISOString(),
    hiredAt: applicant.hiredAt?.toISOString() ?? null,
    createdAt: applicant.createdAt.toISOString(),
    updatedAt: applicant.updatedAt.toISOString(),
  };
}

export interface RecruitmentFunnelView {
  jobOpeningId: string;
  title: string;
  status: string;
  vacancies: number;
  totalApplicants: number;
  hiredCount: number;
  openVacancies: number;
  stages: Record<HiringStage, number>;
}

export type { Applicant, JobOpening };
