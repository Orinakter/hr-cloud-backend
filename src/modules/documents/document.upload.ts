import type { RequestHandler } from "express";
import multer from "multer";
import { badRequest } from "../../lib/errors.js";
import { MAX_AVATAR_SIZE_BYTES, MAX_DOCUMENT_SIZE_BYTES } from "./document-file.js";

const storage = multer.memoryStorage();

export const documentFileUpload = multer({
  storage,
  limits: {
    fileSize: MAX_DOCUMENT_SIZE_BYTES,
    files: 1,
    fields: 10,
    fieldNameSize: 100,
  },
});

export const avatarFileUpload = multer({
  storage,
  limits: {
    fileSize: MAX_AVATAR_SIZE_BYTES,
    files: 1,
    fields: 5,
    fieldNameSize: 100,
  },
});

export const requireUploadedFile: RequestHandler = (req, _res, next) => {
  if (!req.file) {
    next(badRequest("FILE_REQUIRED", "A file upload is required"));
    return;
  }
  next();
};
