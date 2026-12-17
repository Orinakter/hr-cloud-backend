import type { RequestHandler } from "express";
import { getRequestMeta } from "../../lib/request.js";
import { buildPaginationMeta, sendResponse } from "../../lib/response.js";
import * as applicantService from "./applicant.service.js";
import * as jobOpeningService from "./job-opening.service.js";
import type {
  ChangeApplicantStageInput,
  CreateApplicantInput,
  CreateJobOpeningInput,
  ListApplicantsQuery,
  ListJobOpeningsQuery,
  UpdateApplicantInput,
  UpdateJobOpeningInput,
} from "./recruitment.validation.js";

export const listJobOpenings: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListJobOpeningsQuery;
  const result = await jobOpeningService.listJobOpenings(req.auth, query);
  sendResponse(res, {
    message: "Job openings retrieved",
    code: "JOB_OPENINGS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getJobOpening: RequestHandler<{ id: string }> = async (req, res) => {
  const job = await jobOpeningService.getJobOpening(req.auth, req.params.id);
  sendResponse(res, { message: "Job opening retrieved", code: "JOB_OPENING_RETRIEVED", data: job });
};

export const createJobOpening: RequestHandler<Record<string, never>, unknown, CreateJobOpeningInput> =
  async (req, res) => {
    const job = await jobOpeningService.createJobOpening(req.auth, req.body, getRequestMeta(req));
    sendResponse(res, {
      statusCode: 201,
      message: "Job opening created",
      code: "JOB_OPENING_CREATED",
      data: job,
    });
  };

export const updateJobOpening: RequestHandler<{ id: string }, unknown, UpdateJobOpeningInput> = async (
  req,
  res,
) => {
  const job = await jobOpeningService.updateJobOpening(
    req.auth,
    req.params.id,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, { message: "Job opening updated", code: "JOB_OPENING_UPDATED", data: job });
};

export const deleteJobOpening: RequestHandler<{ id: string }> = async (req, res) => {
  await jobOpeningService.deleteJobOpening(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, {
    message: "Job opening deleted",
    code: "JOB_OPENING_DELETED",
    data: { deleted: true },
  });
};

export const getRecruitmentFunnel: RequestHandler<{ id: string }> = async (req, res) => {
  const funnel = await jobOpeningService.getRecruitmentFunnel(req.auth, req.params.id);
  sendResponse(res, {
    message: "Recruitment funnel retrieved",
    code: "RECRUITMENT_FUNNEL_RETRIEVED",
    data: funnel,
  });
};

export const listApplicants: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListApplicantsQuery;
  const result = await applicantService.listApplicants(req.auth, query);
  sendResponse(res, {
    message: "Applicants retrieved",
    code: "APPLICANTS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getApplicant: RequestHandler<{ id: string }> = async (req, res) => {
  const applicant = await applicantService.getApplicant(req.auth, req.params.id);
  sendResponse(res, { message: "Applicant retrieved", code: "APPLICANT_RETRIEVED", data: applicant });
};

export const createApplicant: RequestHandler<Record<string, never>, unknown, CreateApplicantInput> =
  async (req, res) => {
    const applicant = await applicantService.createApplicant(req.auth, req.body, getRequestMeta(req));
    sendResponse(res, {
      statusCode: 201,
      message: "Applicant created",
      code: "APPLICANT_CREATED",
      data: applicant,
    });
  };

export const updateApplicant: RequestHandler<{ id: string }, unknown, UpdateApplicantInput> = async (
  req,
  res,
) => {
  const applicant = await applicantService.updateApplicant(
    req.auth,
    req.params.id,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, { message: "Applicant updated", code: "APPLICANT_UPDATED", data: applicant });
};

export const changeApplicantStage: RequestHandler<
  { id: string },
  unknown,
  ChangeApplicantStageInput
> = async (req, res) => {
  const applicant = await applicantService.changeApplicantStage(
    req.auth,
    req.params.id,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, {
    message: "Applicant stage updated",
    code: "APPLICANT_STAGE_CHANGED",
    data: applicant,
  });
};

export const deleteApplicant: RequestHandler<{ id: string }> = async (req, res) => {
  await applicantService.deleteApplicant(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, {
    message: "Applicant deleted",
    code: "APPLICANT_DELETED",
    data: { deleted: true },
  });
};
