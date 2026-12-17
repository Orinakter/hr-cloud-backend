import type { RequestHandler } from "express";
import { getRequestMeta } from "../../lib/request.js";
import { buildPaginationMeta, sendResponse } from "../../lib/response.js";
import * as feedbackService from "./feedback.service.js";
import * as goalService from "./goal.service.js";
import * as reviewService from "./performance-review.service.js";
import type {
  CreateFeedbackInput,
  CreateGoalInput,
  CreateReviewInput,
  ListFeedbackQuery,
  ListGoalsQuery,
  ListReviewsQuery,
  MyFeedbackQuery,
  MyGoalsQuery,
  MyReviewsQuery,
  UpdateFeedbackInput,
  UpdateGoalInput,
  UpdateGoalProgressInput,
  UpdateReviewInput,
} from "./performance.validation.js";

export const listReviews: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListReviewsQuery;
  const result = await reviewService.listReviews(req.auth, query);
  sendResponse(res, {
    message: "Performance reviews retrieved",
    code: "PERFORMANCE_REVIEWS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const listMyReviews: RequestHandler = async (req, res) => {
  const query = req.query as unknown as MyReviewsQuery;
  const result = await reviewService.listMyReviews(req.auth, query);
  sendResponse(res, {
    message: "Performance reviews retrieved",
    code: "PERFORMANCE_REVIEWS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getReview: RequestHandler<{ id: string }> = async (req, res) => {
  const review = await reviewService.getReview(req.auth, req.params.id);
  sendResponse(res, {
    message: "Performance review retrieved",
    code: "PERFORMANCE_REVIEW_RETRIEVED",
    data: review,
  });
};

export const createReview: RequestHandler<Record<string, never>, unknown, CreateReviewInput> =
  async (req, res) => {
    const review = await reviewService.createReview(req.auth, req.body, getRequestMeta(req));
    sendResponse(res, {
      statusCode: 201,
      message: "Performance review created",
      code: "PERFORMANCE_REVIEW_CREATED",
      data: review,
    });
  };

export const updateReview: RequestHandler<{ id: string }, unknown, UpdateReviewInput> = async (
  req,
  res,
) => {
  const review = await reviewService.updateReview(
    req.auth,
    req.params.id,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, {
    message: "Performance review updated",
    code: "PERFORMANCE_REVIEW_UPDATED",
    data: review,
  });
};

export const submitReview: RequestHandler<{ id: string }> = async (req, res) => {
  const review = await reviewService.submitReview(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, {
    message: "Performance review submitted",
    code: "PERFORMANCE_REVIEW_SUBMITTED",
    data: review,
  });
};

export const completeReview: RequestHandler<{ id: string }> = async (req, res) => {
  const review = await reviewService.completeReview(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, {
    message: "Performance review completed",
    code: "PERFORMANCE_REVIEW_COMPLETED",
    data: review,
  });
};

export const deleteReview: RequestHandler<{ id: string }> = async (req, res) => {
  await reviewService.deleteReview(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, {
    message: "Performance review deleted",
    code: "PERFORMANCE_REVIEW_DELETED",
    data: { deleted: true },
  });
};

export const listGoals: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListGoalsQuery;
  const result = await goalService.listGoals(req.auth, query);
  sendResponse(res, {
    message: "Goals retrieved",
    code: "PERFORMANCE_GOALS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const listMyGoals: RequestHandler = async (req, res) => {
  const query = req.query as unknown as MyGoalsQuery;
  const result = await goalService.listMyGoals(req.auth, query);
  sendResponse(res, {
    message: "Goals retrieved",
    code: "PERFORMANCE_GOALS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getGoal: RequestHandler<{ id: string }> = async (req, res) => {
  const goal = await goalService.getGoal(req.auth, req.params.id);
  sendResponse(res, {
    message: "Goal retrieved",
    code: "PERFORMANCE_GOAL_RETRIEVED",
    data: goal,
  });
};

export const createGoal: RequestHandler<Record<string, never>, unknown, CreateGoalInput> = async (
  req,
  res,
) => {
  const goal = await goalService.createGoal(req.auth, req.body, getRequestMeta(req));
  sendResponse(res, {
    statusCode: 201,
    message: "Goal created",
    code: "PERFORMANCE_GOAL_CREATED",
    data: goal,
  });
};

export const updateGoal: RequestHandler<{ id: string }, unknown, UpdateGoalInput> = async (
  req,
  res,
) => {
  const goal = await goalService.updateGoal(
    req.auth,
    req.params.id,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, {
    message: "Goal updated",
    code: "PERFORMANCE_GOAL_UPDATED",
    data: goal,
  });
};

export const updateGoalProgress: RequestHandler<
  { id: string },
  unknown,
  UpdateGoalProgressInput
> = async (req, res) => {
  const goal = await goalService.updateGoalProgress(
    req.auth,
    req.params.id,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, {
    message: "Goal progress updated",
    code: "PERFORMANCE_GOAL_PROGRESS_UPDATED",
    data: goal,
  });
};

export const deleteGoal: RequestHandler<{ id: string }> = async (req, res) => {
  await goalService.deleteGoal(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, {
    message: "Goal deleted",
    code: "PERFORMANCE_GOAL_DELETED",
    data: { deleted: true },
  });
};

export const listFeedback: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListFeedbackQuery;
  const result = await feedbackService.listFeedback(req.auth, query);
  sendResponse(res, {
    message: "Feedback retrieved",
    code: "PERFORMANCE_FEEDBACK_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const listMyFeedback: RequestHandler = async (req, res) => {
  const query = req.query as unknown as MyFeedbackQuery;
  const result = await feedbackService.listMyFeedback(req.auth, query);
  sendResponse(res, {
    message: "Feedback retrieved",
    code: "PERFORMANCE_FEEDBACK_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getFeedback: RequestHandler<{ id: string }> = async (req, res) => {
  const feedback = await feedbackService.getFeedback(req.auth, req.params.id);
  sendResponse(res, {
    message: "Feedback retrieved",
    code: "PERFORMANCE_FEEDBACK_RETRIEVED",
    data: feedback,
  });
};

export const createFeedback: RequestHandler<Record<string, never>, unknown, CreateFeedbackInput> =
  async (req, res) => {
    const feedback = await feedbackService.createFeedback(
      req.auth,
      req.body,
      getRequestMeta(req),
    );
    sendResponse(res, {
      statusCode: 201,
      message: "Feedback created",
      code: "PERFORMANCE_FEEDBACK_CREATED",
      data: feedback,
    });
  };

export const updateFeedback: RequestHandler<
  { id: string },
  unknown,
  UpdateFeedbackInput
> = async (req, res) => {
  const feedback = await feedbackService.updateFeedback(
    req.auth,
    req.params.id,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, {
    message: "Feedback updated",
    code: "PERFORMANCE_FEEDBACK_UPDATED",
    data: feedback,
  });
};

export const deleteFeedback: RequestHandler<{ id: string }> = async (req, res) => {
  await feedbackService.deleteFeedback(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, {
    message: "Feedback deleted",
    code: "PERFORMANCE_FEEDBACK_DELETED",
    data: { deleted: true },
  });
};
