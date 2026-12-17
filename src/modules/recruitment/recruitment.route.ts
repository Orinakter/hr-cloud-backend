import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { requireFeature } from "../../middleware/requireFeature.js";
import { validate } from "../../middleware/validate.js";
import * as recruitmentController from "./recruitment.controller.js";
import {
  applicantIdParamsSchema,
  changeApplicantStageSchema,
  createApplicantSchema,
  createJobOpeningSchema,
  jobOpeningIdParamsSchema,
  listApplicantsQuerySchema,
  listJobOpeningsQuerySchema,
  updateApplicantSchema,
  updateJobOpeningSchema,
} from "./recruitment.validation.js";

export const recruitmentRouter = Router();

recruitmentRouter.use(requireAuth, requireOrganization, requireFeature("recruitment"));

// Job openings
recruitmentRouter.get(
  "/jobs",
  authorize(PERMISSIONS.RECRUITMENT_READ),
  validate({ query: listJobOpeningsQuerySchema }),
  recruitmentController.listJobOpenings,
);
recruitmentRouter.get(
  "/jobs/:id/funnel",
  authorize(PERMISSIONS.RECRUITMENT_READ),
  validate({ params: jobOpeningIdParamsSchema }),
  recruitmentController.getRecruitmentFunnel,
);
recruitmentRouter.get(
  "/jobs/:id",
  authorize(PERMISSIONS.RECRUITMENT_READ),
  validate({ params: jobOpeningIdParamsSchema }),
  recruitmentController.getJobOpening,
);
recruitmentRouter.post(
  "/jobs",
  authorize(PERMISSIONS.RECRUITMENT_MANAGE),
  validate({ body: createJobOpeningSchema }),
  recruitmentController.createJobOpening,
);
recruitmentRouter.patch(
  "/jobs/:id",
  authorize(PERMISSIONS.RECRUITMENT_MANAGE),
  validate({ params: jobOpeningIdParamsSchema, body: updateJobOpeningSchema }),
  recruitmentController.updateJobOpening,
);
recruitmentRouter.delete(
  "/jobs/:id",
  authorize(PERMISSIONS.RECRUITMENT_MANAGE),
  validate({ params: jobOpeningIdParamsSchema }),
  recruitmentController.deleteJobOpening,
);

// Applicants
recruitmentRouter.get(
  "/applicants",
  authorize(PERMISSIONS.RECRUITMENT_READ),
  validate({ query: listApplicantsQuerySchema }),
  recruitmentController.listApplicants,
);
recruitmentRouter.post(
  "/applicants",
  authorize(PERMISSIONS.RECRUITMENT_MANAGE),
  validate({ body: createApplicantSchema }),
  recruitmentController.createApplicant,
);
recruitmentRouter.get(
  "/applicants/:id",
  authorize(PERMISSIONS.RECRUITMENT_READ),
  validate({ params: applicantIdParamsSchema }),
  recruitmentController.getApplicant,
);
recruitmentRouter.patch(
  "/applicants/:id",
  authorize(PERMISSIONS.RECRUITMENT_MANAGE),
  validate({ params: applicantIdParamsSchema, body: updateApplicantSchema }),
  recruitmentController.updateApplicant,
);
recruitmentRouter.patch(
  "/applicants/:id/stage",
  authorize(PERMISSIONS.RECRUITMENT_MANAGE),
  validate({ params: applicantIdParamsSchema, body: changeApplicantStageSchema }),
  recruitmentController.changeApplicantStage,
);
recruitmentRouter.delete(
  "/applicants/:id",
  authorize(PERMISSIONS.RECRUITMENT_MANAGE),
  validate({ params: applicantIdParamsSchema }),
  recruitmentController.deleteApplicant,
);
