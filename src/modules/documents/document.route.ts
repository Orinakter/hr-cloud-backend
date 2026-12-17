import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { requireFeature } from "../../middleware/requireFeature.js";
import { uploadRateLimiter } from "../../middleware/security.js";
import { validate } from "../../middleware/validate.js";
import * as documentController from "./document.controller.js";
import { avatarFileUpload, documentFileUpload, requireUploadedFile } from "./document.upload.js";
import {
  createDocumentSchema,
  documentIdParamsSchema,
  listDocumentsQuerySchema,
  updateDocumentSchema,
} from "./document.validation.js";

export const documentRouter = Router();

documentRouter.use(requireAuth, requireOrganization, requireFeature("documents"));

documentRouter.post(
  "/avatar",
  authorize(PERMISSIONS.DOCUMENT_SELF),
  uploadRateLimiter,
  avatarFileUpload.single("file"),
  requireUploadedFile,
  documentController.updateAvatar,
);
documentRouter.get(
  "/",
  authorize(PERMISSIONS.DOCUMENT_READ),
  validate({ query: listDocumentsQuerySchema }),
  documentController.listDocuments,
);
documentRouter.post(
  "/",
  authorize(PERMISSIONS.DOCUMENT_UPLOAD),
  uploadRateLimiter,
  documentFileUpload.single("file"),
  requireUploadedFile,
  validate({ body: createDocumentSchema }),
  documentController.uploadDocument,
);
documentRouter.get(
  "/:id/download",
  authorize(PERMISSIONS.DOCUMENT_READ),
  validate({ params: documentIdParamsSchema }),
  documentController.downloadDocument,
);
documentRouter.get(
  "/:id",
  authorize(PERMISSIONS.DOCUMENT_READ),
  validate({ params: documentIdParamsSchema }),
  documentController.getDocument,
);
documentRouter.patch(
  "/:id",
  authorize(PERMISSIONS.DOCUMENT_UPLOAD),
  validate({ params: documentIdParamsSchema, body: updateDocumentSchema }),
  documentController.updateDocument,
);
documentRouter.put(
  "/:id/file",
  authorize(PERMISSIONS.DOCUMENT_UPLOAD),
  uploadRateLimiter,
  documentFileUpload.single("file"),
  requireUploadedFile,
  validate({ params: documentIdParamsSchema }),
  documentController.replaceDocumentFile,
);
documentRouter.delete(
  "/:id",
  authorize(PERMISSIONS.DOCUMENT_DELETE),
  validate({ params: documentIdParamsSchema }),
  documentController.deleteDocument,
);
