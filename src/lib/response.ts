import type { Response } from "express";

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  success: boolean;
  statusCode: number;
  message: string;
  code?: string;
  data?: T;
  meta?: PaginationMeta | Record<string, unknown>;
}

interface SendResponseOptions<T> {
  statusCode?: number;
  message?: string;
  code?: string;
  data?: T;
  meta?: PaginationMeta | Record<string, unknown>;
}

export function sendResponse<T>(res: Response, options: SendResponseOptions<T>): Response {
  const { statusCode = 200, message = "Success", code, data, meta } = options;
  const body: ApiResponse<T> = { success: true, statusCode, message };
  if (code !== undefined) body.code = code;
  if (data !== undefined) body.data = data;
  if (meta !== undefined) body.meta = meta;
  return res.status(statusCode).json(body);
}

export function buildPaginationMeta(total: number, page: number, limit: number): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  };
}
