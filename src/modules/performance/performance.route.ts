import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { requireFeature } from "../../middleware/requireFeature.js";
import { validate } from "../../middleware/validate.js";
import * as performanceController from "./performance.controller.js";
import {
  createFeedbackSchema,
  createGoalSchema,
  createReviewSchema,
  feedbackIdParamsSchema,
  goalIdParamsSchema,
  listFeedbackQuerySchema,
  listGoalsQuerySchema,
  listReviewsQuerySchema,
  myFeedbackQuerySchema,
  myGoalsQuerySchema,
  myReviewsQuerySchema,
  reviewIdParamsSchema,
  updateFeedbackSchema,
  updateGoalProgressSchema,
  updateGoalSchema,
  updateReviewSchema,
} from "./performance.validation.js";

export const performanceRouter = Router();

performanceRouter.use(requireAuth, requireOrganization, requireFeature("performance"));

// Performance reviews
performanceRouter.get(
  "/reviews/me",
  authorize(PERMISSIONS.PERFORMANCE_SELF),
  validate({ query: myReviewsQuerySchema }),
  performanceController.listMyReviews,
);
performanceRouter.get(
  "/reviews",
  authorize(PERMISSIONS.PERFORMANCE_READ),
  validate({ query: listReviewsQuerySchema }),
  performanceController.listReviews,
);
performanceRouter.post(
  "/reviews",
  authorize(PERMISSIONS.PERFORMANCE_MANAGE),
  validate({ body: createReviewSchema }),
  performanceController.createReview,
);
performanceRouter.get(
  "/reviews/:id",
  authorize(PERMISSIONS.PERFORMANCE_SELF),
  validate({ params: reviewIdParamsSchema }),
  performanceController.getReview,
);
performanceRouter.patch(
  "/reviews/:id",
  authorize(PERMISSIONS.PERFORMANCE_MANAGE),
  validate({ params: reviewIdParamsSchema, body: updateReviewSchema }),
  performanceController.updateReview,
);
performanceRouter.post(
  "/reviews/:id/submit",
  authorize(PERMISSIONS.PERFORMANCE_MANAGE),
  validate({ params: reviewIdParamsSchema }),
  performanceController.submitReview,
);
performanceRouter.post(
  "/reviews/:id/complete",
  authorize(PERMISSIONS.PERFORMANCE_MANAGE),
  validate({ params: reviewIdParamsSchema }),
  performanceController.completeReview,
);
performanceRouter.delete(
  "/reviews/:id",
  authorize(PERMISSIONS.PERFORMANCE_MANAGE),
  validate({ params: reviewIdParamsSchema }),
  performanceController.deleteReview,
);

// Goals
performanceRouter.get(
  "/goals/me",
  authorize(PERMISSIONS.PERFORMANCE_SELF),
  validate({ query: myGoalsQuerySchema }),
  performanceController.listMyGoals,
);
performanceRouter.get(
  "/goals",
  authorize(PERMISSIONS.PERFORMANCE_READ),
  validate({ query: listGoalsQuerySchema }),
  performanceController.listGoals,
);
performanceRouter.post(
  "/goals",
  authorize(PERMISSIONS.PERFORMANCE_MANAGE),
  validate({ body: createGoalSchema }),
  performanceController.createGoal,
);
performanceRouter.get(
  "/goals/:id",
  authorize(PERMISSIONS.PERFORMANCE_SELF),
  validate({ params: goalIdParamsSchema }),
  performanceController.getGoal,
);
performanceRouter.patch(
  "/goals/:id/progress",
  authorize(PERMISSIONS.PERFORMANCE_SELF),
  validate({ params: goalIdParamsSchema, body: updateGoalProgressSchema }),
  performanceController.updateGoalProgress,
);
performanceRouter.patch(
  "/goals/:id",
  authorize(PERMISSIONS.PERFORMANCE_MANAGE),
  validate({ params: goalIdParamsSchema, body: updateGoalSchema }),
  performanceController.updateGoal,
);
performanceRouter.delete(
  "/goals/:id",
  authorize(PERMISSIONS.PERFORMANCE_MANAGE),
  validate({ params: goalIdParamsSchema }),
  performanceController.deleteGoal,
);

// Feedback
performanceRouter.get(
  "/feedback/me",
  authorize(PERMISSIONS.PERFORMANCE_SELF),
  validate({ query: myFeedbackQuerySchema }),
  performanceController.listMyFeedback,
);
performanceRouter.get(
  "/feedback",
  authorize(PERMISSIONS.PERFORMANCE_READ),
  validate({ query: listFeedbackQuerySchema }),
  performanceController.listFeedback,
);
performanceRouter.post(
  "/feedback",
  authorize(PERMISSIONS.PERFORMANCE_MANAGE),
  validate({ body: createFeedbackSchema }),
  performanceController.createFeedback,
);
performanceRouter.get(
  "/feedback/:id",
  authorize(PERMISSIONS.PERFORMANCE_SELF),
  validate({ params: feedbackIdParamsSchema }),
  performanceController.getFeedback,
);
performanceRouter.patch(
  "/feedback/:id",
  authorize(PERMISSIONS.PERFORMANCE_MANAGE),
  validate({ params: feedbackIdParamsSchema, body: updateFeedbackSchema }),
  performanceController.updateFeedback,
);
performanceRouter.delete(
  "/feedback/:id",
  authorize(PERMISSIONS.PERFORMANCE_MANAGE),
  validate({ params: feedbackIdParamsSchema }),
  performanceController.deleteFeedback,
);
