import type { RequestHandler } from "express";
import { getRequestMeta } from "../../lib/request.js";
import { buildPaginationMeta, sendResponse } from "../../lib/response.js";
import * as documentService from "./document.service.js";
import type {
  CreateDocumentInput,
  ListDocumentsQuery,
  UpdateDocumentInput,
} from "./document.validation.js";

export const listDocuments: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListDocumentsQuery;
  const result = await documentService.listDocuments(req.auth, query);
  sendResponse(res, {
    message: "Documents retrieved",
    code: "DOCUMENTS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getDocument: RequestHandler<{ id: string }> = async (req, res) => {
  const document = await documentService.getDocument(req.auth, req.params.id);
  sendResponse(res, {
    message: "Document retrieved",
    code: "DOCUMENT_RETRIEVED",
    data: document,
  });
};

export const uploadDocument: RequestHandler<Record<string, never>, unknown, CreateDocumentInput> = async (
  req,
  res,
) => {
  const document = await documentService.uploadDocument(
    req.auth,
    req.body,
    req.file,
    getRequestMeta(req),
  );
  sendResponse(res, {
    statusCode: 201,
    message: "Document uploaded",
    code: "DOCUMENT_UPLOADED",
    data: document,
  });
};

export const replaceDocumentFile: RequestHandler<{ id: string }> = async (req, res) => {
  const document = await documentService.replaceDocumentFile(
    req.auth,
    req.params.id,
    req.file,
    getRequestMeta(req),
  );
  sendResponse(res, {
    message: "Document file replaced",
    code: "DOCUMENT_REPLACED",
    data: document,
  });
};

export const updateDocument: RequestHandler<{ id: string }, unknown, UpdateDocumentInput> = async (
  req,
  res,
) => {
  const document = await documentService.updateDocument(
    req.auth,
    req.params.id,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, {
    message: "Document updated",
    code: "DOCUMENT_UPDATED",
    data: document,
  });
};

export const deleteDocument: RequestHandler<{ id: string }> = async (req, res) => {
  await documentService.deleteDocument(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, {
    message: "Document deleted",
    code: "DOCUMENT_DELETED",
    data: { deleted: true },
  });
};

export const downloadDocument: RequestHandler<{ id: string }> = async (req, res) => {
  const link = await documentService.createDocumentDownloadLink(req.auth, req.params.id);
  sendResponse(res, {
    message: "Download link generated",
    code: "DOCUMENT_DOWNLOAD_LINK_CREATED",
    data: link,
  });
};

export const updateAvatar: RequestHandler = async (req, res) => {
  const result = await documentService.updateAvatar(req.auth, req.file, getRequestMeta(req));
  sendResponse(res, {
    message: "Avatar updated",
    code: "AVATAR_UPDATED",
    data: result,
  });
};
