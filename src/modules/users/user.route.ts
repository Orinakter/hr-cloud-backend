import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import * as userController from "./user.controller.js";
import {
  inviteUserSchema,
  updateLocaleSchema,
  updateUserSchema,
  userIdParamsSchema,
} from "./user.validation.js";

export const userRouter = Router();

userRouter.use(requireAuth);
userRouter.patch("/me/locale", validate({ body: updateLocaleSchema }), userController.updateMyLocale);

userRouter.use(requireOrganization);
userRouter.get("/", authorize(PERMISSIONS.USER_READ), userController.listUsers);
userRouter.post(
  "/invite",
  authorize(PERMISSIONS.USER_MANAGE),
  validate({ body: inviteUserSchema }),
  userController.inviteUser,
);
userRouter.get(
  "/:id",
  authorize(PERMISSIONS.USER_READ),
  validate({ params: userIdParamsSchema }),
  userController.getUser,
);
userRouter.patch(
  "/:id",
  authorize(PERMISSIONS.USER_MANAGE),
  validate({ params: userIdParamsSchema, body: updateUserSchema }),
  userController.updateUser,
);
userRouter.delete(
  "/:id",
  authorize(PERMISSIONS.USER_MANAGE),
  validate({ params: userIdParamsSchema }),
  userController.deactivateUser,
);
