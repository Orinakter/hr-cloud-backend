import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { requireFeature } from "../../middleware/requireFeature.js";
import { validate } from "../../middleware/validate.js";
import * as leaveController from "./leave.controller.js";
import {
  applyLeaveSchema,
  createLeaveTypeSchema,
  initializeBalancesSchema,
  leaveRequestIdParamsSchema,
  leaveTypeIdParamsSchema,
  reviewLeaveRequestSchema,
  updateLeaveTypeSchema,
  upsertBalanceSchema,
} from "./leave.validation.js";

export const leaveRouter = Router();

leaveRouter.use(requireAuth, requireOrganization, requireFeature("leave"));

// Leave types
leaveRouter.get(
  "/types",
  authorize(PERMISSIONS.LEAVE_TYPE_READ),
  leaveController.listLeaveTypes,
);
leaveRouter.get(
  "/types/:id",
  authorize(PERMISSIONS.LEAVE_TYPE_READ),
  validate({ params: leaveTypeIdParamsSchema }),
  leaveController.getLeaveType,
);
leaveRouter.post(
  "/types",
  authorize(PERMISSIONS.LEAVE_TYPE_MANAGE),
  validate({ body: createLeaveTypeSchema }),
  leaveController.createLeaveType,
);
leaveRouter.patch(
  "/types/:id",
  authorize(PERMISSIONS.LEAVE_TYPE_MANAGE),
  validate({ params: leaveTypeIdParamsSchema, body: updateLeaveTypeSchema }),
  leaveController.updateLeaveType,
);
leaveRouter.delete(
  "/types/:id",
  authorize(PERMISSIONS.LEAVE_TYPE_MANAGE),
  validate({ params: leaveTypeIdParamsSchema }),
  leaveController.deleteLeaveType,
);

// Leave balances
leaveRouter.get(
  "/balances/me",
  authorize(PERMISSIONS.LEAVE_SELF),
  leaveController.listMyBalances,
);
leaveRouter.post(
  "/balances/initialize",
  authorize(PERMISSIONS.LEAVE_BALANCE_MANAGE),
  validate({ body: initializeBalancesSchema }),
  leaveController.initializeBalances,
);
leaveRouter.get(
  "/balances",
  authorize(PERMISSIONS.LEAVE_READ),
  leaveController.listBalances,
);
leaveRouter.post(
  "/balances",
  authorize(PERMISSIONS.LEAVE_BALANCE_MANAGE),
  validate({ body: upsertBalanceSchema }),
  leaveController.upsertBalance,
);

// Leave requests
leaveRouter.get(
  "/requests/me",
  authorize(PERMISSIONS.LEAVE_SELF),
  leaveController.listMyLeaveRequests,
);
leaveRouter.get(
  "/requests",
  authorize(PERMISSIONS.LEAVE_READ),
  leaveController.listLeaveRequests,
);
leaveRouter.post(
  "/requests",
  authorize(PERMISSIONS.LEAVE_APPLY),
  validate({ body: applyLeaveSchema }),
  leaveController.applyLeave,
);
leaveRouter.get(
  "/requests/:id",
  authorize(PERMISSIONS.LEAVE_READ),
  validate({ params: leaveRequestIdParamsSchema }),
  leaveController.getLeaveRequest,
);
leaveRouter.post(
  "/requests/:id/approve",
  authorize(PERMISSIONS.LEAVE_APPROVE),
  validate({ params: leaveRequestIdParamsSchema, body: reviewLeaveRequestSchema }),
  leaveController.approveLeaveRequest,
);
leaveRouter.post(
  "/requests/:id/reject",
  authorize(PERMISSIONS.LEAVE_APPROVE),
  validate({ params: leaveRequestIdParamsSchema, body: reviewLeaveRequestSchema }),
  leaveController.rejectLeaveRequest,
);
leaveRouter.post(
  "/requests/:id/cancel",
  authorize(PERMISSIONS.LEAVE_APPLY),
  validate({ params: leaveRequestIdParamsSchema }),
  leaveController.cancelLeaveRequest,
);
