export type JsonSchema = Record<string, unknown>;

export interface OpenApiParameter {
  name?: string;
  in?: "path" | "query" | "header" | "cookie";
  required?: boolean;
  description?: string;
  schema?: JsonSchema;
  example?: unknown;
  $ref?: string;
}

export interface OpenApiResponse {
  $ref?: string;
  description?: string;
  headers?: Record<string, { description?: string; schema?: JsonSchema }>;
  content?: Record<string, { schema?: JsonSchema; example?: unknown }>;
}

export interface OpenApiRequestBody {
  required: boolean;
  content: Record<string, { schema: JsonSchema; example?: unknown }>;
}

export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 413 | 422 | 423 | 429 | 500 | 502 | 503;

export const ERROR_RESPONSE_NAMES: Record<ErrorStatus, string> = {
  400: "BadRequest",
  401: "Unauthorized",
  403: "Forbidden",
  404: "NotFound",
  409: "Conflict",
  413: "PayloadTooLarge",
  422: "UnprocessableEntity",
  423: "Locked",
  429: "TooManyRequests",
  500: "InternalServerError",
  502: "BadGateway",
  503: "ServiceUnavailable",
};

export type DataSpec = string | { arrayOf: string } | { schema: JsonSchema; example?: unknown };

export interface SuccessConfig {
  status?: number;
  code: string;
  message: string;
  data?: DataSpec;
  meta?: "pagination" | "countMeta";
  example?: unknown;
  description?: string;
}

export interface RequestBodyConfig {
  schema: string | JsonSchema;
  contentType?: string;
  required?: boolean;
  example?: unknown;
}

export interface OperationConfig {
  operationId: string;
  summary: string;
  description?: string;
  auth?: "none" | "bearer" | "refresh" | "optional";
  params?: OpenApiParameter[];
  pathParams?: Record<string, string>;
  body?: RequestBodyConfig;
  success?: SuccessConfig | null;
  extraResponses?: Record<string, OpenApiResponse>;
  errors?: ErrorStatus[];
  deprecated?: boolean;
}

export type HttpMethod = "get" | "post" | "put" | "patch" | "delete";

export interface RouteDefinition {
  method: HttpMethod;
  pathTemplate: string;
  config: OperationConfig;
  tag: string;
}

const HTTP_METHODS: readonly HttpMethod[] = ["get", "post", "put", "patch", "delete"];

function isHttpMethod(value: string): value is HttpMethod {
  return (HTTP_METHODS as readonly string[]).includes(value);
}

export function group(
  prefix: string,
  tag: string,
  entries: Array<[string, OperationConfig]>,
): RouteDefinition[] {
  return entries.map(([key, config]) => {
    const [rawMethod = "", ...pathParts] = key.trim().split(/\s+/);
    const method = rawMethod.toLowerCase();
    if (!isHttpMethod(method)) {
      throw new Error(`Unsupported HTTP method: ${rawMethod}`);
    }
    const routePath = pathParts.join(" ");
    const normalizedPrefix = prefix === "/" ? "" : prefix.replace(/\/$/, "");
    const fullPath =
      routePath === "" || routePath === "/"
        ? normalizedPrefix || "/"
        : `${normalizedPrefix}/${routePath.replace(/^\//, "")}`;
    return { method, pathTemplate: fullPath, config, tag };
  });
}

export const ref = (name: string): JsonSchema => ({ $ref: `#/components/schemas/${name}` });

function withExample(example: unknown, extra?: JsonSchema): JsonSchema {
  return { ...(extra ?? {}), ...(example !== undefined ? { example } : {}) };
}

export const s = {
  str(example: string | undefined = "string", extra?: JsonSchema): JsonSchema {
    return { type: "string", ...withExample(example, extra) };
  },
  nstr(example: string | null = null, extra?: JsonSchema): JsonSchema {
    return { type: ["string", "null"], ...withExample(example, extra) };
  },
  int(example: number | undefined = 1, extra?: JsonSchema): JsonSchema {
    return { type: "integer", ...withExample(example, extra) };
  },
  nint(example: number | null = null, extra?: JsonSchema): JsonSchema {
    return { type: ["integer", "null"], ...withExample(example, extra) };
  },
  num(example: number | undefined = 1.5, extra?: JsonSchema): JsonSchema {
    return { type: "number", ...withExample(example, extra) };
  },
  nnum(example: number | null = null, extra?: JsonSchema): JsonSchema {
    return { type: ["number", "null"], ...withExample(example, extra) };
  },
  bool(example = true): JsonSchema {
    return { type: "boolean", example };
  },
  enum(values: readonly string[], example?: string): JsonSchema {
    return { type: "string", enum: [...values], example: example ?? values[0] };
  },
  date(example = "2026-01-15"): JsonSchema {
    return { type: "string", format: "date", example };
  },
  ndate(example: string | null = null): JsonSchema {
    return { type: ["string", "null"], format: "date", example };
  },
  dt(example = "2026-01-15T09:30:00.000Z"): JsonSchema {
    return { type: "string", format: "date-time", example };
  },
  ndt(example: string | null = null): JsonSchema {
    return { type: ["string", "null"], format: "date-time", example };
  },
  arr(items: JsonSchema, example?: unknown[]): JsonSchema {
    return { type: "array", items, ...(example ? { example } : {}) };
  },
  obj(
    properties: Record<string, JsonSchema>,
    required?: string[],
    extra?: JsonSchema,
  ): JsonSchema {
    const requiredKeys = required ?? Object.keys(properties);
    return {
      type: "object",
      properties,
      ...(requiredKeys.length > 0 ? { required: requiredKeys } : {}),
      ...(extra ?? {}),
    };
  },
  json(example: unknown = { key: "value" }): JsonSchema {
    return { description: "Arbitrary JSON value", example };
  },
  binary(description = "Uploaded file"): JsonSchema {
    return { type: "string", format: "binary", description };
  },
  allOf(schemas: JsonSchema[], extra?: JsonSchema): JsonSchema {
    return { allOf: schemas, ...(extra ?? {}) };
  },
  literal(value: unknown): JsonSchema {
    return { const: value, example: value };
  },
};

export function q(
  name: string,
  schema: JsonSchema,
  description: string,
  required = false,
): OpenApiParameter {
  return { name, in: "query", required, description, schema };
}

export function headerParam(
  name: string,
  schema: JsonSchema,
  description: string,
  required = true,
): OpenApiParameter {
  return { name, in: "header", required, description, schema };
}

export const qp = {
  page: (): OpenApiParameter =>
    q("page", { type: "integer", minimum: 1, default: 1, example: 1 }, "1-based page number"),
  limit: (): OpenApiParameter =>
    q(
      "limit",
      { type: "integer", minimum: 1, maximum: 100, default: 20, example: 20 },
      "Page size (1-100, default 20)",
    ),
  sortOrder: (defaultOrder: "asc" | "desc" = "desc"): OpenApiParameter =>
    q(
      "sortOrder",
      { type: "string", enum: ["asc", "desc"], default: defaultOrder, example: defaultOrder },
      "Sort direction",
    ),
  search: (maxLength = 100): OpenApiParameter =>
    q("search", { type: "string", maxLength, example: "alice" }, "Case-insensitive search query"),
  from: (description = "Inclusive start date (YYYY-MM-DD)"): OpenApiParameter =>
    q("from", { type: "string", format: "date", example: "2026-01-01" }, description),
  to: (description = "Inclusive end date (YYYY-MM-DD)"): OpenApiParameter =>
    q("to", { type: "string", format: "date", example: "2026-01-31" }, description),
  id: (name: string, description = "Resource identifier"): OpenApiParameter =>
    q(name, { type: "string", minLength: 1, maxLength: 100, example: "clx0a1b2c3d4e5f6g7h8i9j0k" }, description),
  string: (name: string, description: string, maxLength = 100): OpenApiParameter =>
    q(name, { type: "string", maxLength, example: "value" }, description),
  boolean: (name: string, description: string): OpenApiParameter =>
    q(name, { type: "string", enum: ["true", "false"], example: "true" }, description),
  enum: (
    name: string,
    values: readonly string[],
    description: string,
    defaultValue?: string,
  ): OpenApiParameter =>
    q(
      name,
      {
        type: "string",
        enum: [...values],
        ...(defaultValue ? { default: defaultValue } : {}),
        example: defaultValue ?? values[0],
      },
      description,
    ),
  int: (
    name: string,
    description: string,
    options: { minimum?: number; maximum?: number; defaultValue?: number } = {},
  ): OpenApiParameter =>
    q(
      name,
      {
        type: "integer",
        ...(options.minimum !== undefined ? { minimum: options.minimum } : {}),
        ...(options.maximum !== undefined ? { maximum: options.maximum } : {}),
        ...(options.defaultValue !== undefined ? { default: options.defaultValue } : {}),
        example: options.defaultValue ?? options.minimum ?? 1,
      },
      description,
    ),
  sortBy: (values: readonly string[], defaultValue: string, description = "Allowed sort field"): OpenApiParameter =>
    q(
      "sortBy",
      { type: "string", enum: [...values], default: defaultValue, example: defaultValue },
      description,
    ),
  date: (name: string, description: string, example = "2026-01-15"): OpenApiParameter =>
    q(name, { type: "string", format: "date", example }, description),
  year: (description = "Calendar year"): OpenApiParameter =>
    q("year", { type: "integer", minimum: 2000, maximum: 2100, example: 2026 }, description),
  month: (description = "Calendar month (1-12)"): OpenApiParameter =>
    q("month", { type: "integer", minimum: 1, maximum: 12, example: 1 }, description),
};

export const jsonBody = (
  schema: string,
  required = true,
  example?: unknown,
): RequestBodyConfig => ({
  schema,
  required,
  contentType: "application/json",
  ...(example !== undefined ? { example } : {}),
});

export const multipartBody = (
  schema: string,
  required = true,
): RequestBodyConfig => ({
  schema,
  required,
  contentType: "multipart/form-data",
});

export const securityFor = (
  auth: OperationConfig["auth"],
): Array<Record<string, string[]>> | undefined => {
  switch (auth ?? "bearer") {
    case "none":
      return [];
    case "bearer":
      return [{ bearerAuth: [] }, { cookieAuth: [] }];
    case "refresh":
      return [{ refreshTokenCookie: [] }];
    case "optional":
      return [{}, { bearerAuth: [] }, { cookieAuth: [] }, { refreshTokenCookie: [] }];
    default:
      return undefined;
  }
};

function extractRefName(schema: JsonSchema): string | null {
  const value = schema.$ref;
  if (typeof value !== "string") return null;
  const prefix = "#/components/schemas/";
  return value.startsWith(prefix) ? value.slice(prefix.length) : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

class ExampleBuilder {
  private readonly cache = new Map<string, unknown>();

  constructor(private readonly schemas: Record<string, JsonSchema>) {}

  build(schema: JsonSchema, stack: string[] = []): unknown {
    if ("example" in schema && schema.example !== undefined) {
      return schema.example;
    }
    const refName = extractRefName(schema);
    if (refName) {
      return this.buildNamed(refName, stack);
    }
    if (Array.isArray(schema.allOf)) {
      const parts = schema.allOf
        .filter(isRecord)
        .map((part) => this.build(part as JsonSchema, stack))
        .filter((value) => value !== undefined);
      if (parts.length > 0 && parts.every(isRecord)) {
        return Object.assign({}, ...parts);
      }
      return parts[0] ?? null;
    }
    if (Array.isArray(schema.oneOf)) {
      const branch = schema.oneOf.find(
        (part) => isRecord(part) && part.type !== "null",
      );
      if (branch && isRecord(branch)) {
        return this.build(branch as JsonSchema, stack);
      }
    }
    if (schema.type === "array") {
      const items = isRecord(schema.items) ? this.build(schema.items as JsonSchema, stack) : null;
      return items === null ? [] : [items];
    }
    if (isRecord(schema.properties)) {
      const required = Array.isArray(schema.required)
        ? (schema.required.filter((key): key is string => typeof key === "string"))
        : Object.keys(schema.properties);
      const result: Record<string, unknown> = {};
      for (const key of required) {
        const property = schema.properties[key];
        if (isRecord(property)) {
          const example = this.build(property as JsonSchema, stack);
          if (example !== undefined) result[key] = example;
        }
      }
      return result;
    }
    if (Array.isArray(schema.enum) && schema.enum.length > 0) {
      return schema.enum[0];
    }
    if (schema.type === "string") {
      return schema.format === "date" ? "2026-01-15" : schema.format === "date-time" ? "2026-01-15T09:30:00.000Z" : "string";
    }
    if (schema.type === "integer" || schema.type === "number") return 1;
    if (schema.type === "boolean") return true;
    return null;
  }

  private buildNamed(name: string, stack: string[]): unknown {
    if (this.cache.has(name)) return this.cache.get(name);
    const schema = this.schemas[name];
    if (!schema) return null;
    if (stack.includes(name)) return null;
    const nextStack = [...stack, name];
    if ("example" in schema && schema.example !== undefined) {
      this.cache.set(name, schema.example);
      return schema.example;
    }
    const example = this.build(schema, nextStack);
    this.cache.set(name, example);
    return example;
  }
}

export function createExampleResolver(
  schemas: Record<string, JsonSchema>,
): (schema: JsonSchema) => unknown {
  const builder = new ExampleBuilder(schemas);
  return (schema) => builder.build(schema);
}

function buildSuccessSchema(
  success: SuccessConfig,
  schemas: Record<string, JsonSchema>,
  resolveExample: (schema: JsonSchema) => unknown,
): { schema: JsonSchema; example: Record<string, unknown> } {
  const status = success.status ?? 200;
  const properties: Record<string, JsonSchema> = {
    success: { type: "boolean", const: true },
    statusCode: { type: "integer", const: status },
    message: { type: "string", example: success.message },
    code: { type: "string", const: success.code },
  };
  const required = ["success", "statusCode", "message", "code"];

  let dataExample: unknown;
  if (success.data !== undefined) {
    let dataSchema: JsonSchema;
    if (typeof success.data === "string") {
      dataSchema = ref(success.data);
      dataExample = resolveExample(ref(success.data));
    } else if ("arrayOf" in success.data) {
      dataSchema = { type: "array", items: ref(success.data.arrayOf) };
      dataExample = [resolveExample(ref(success.data.arrayOf))];
    } else {
      dataSchema = success.data.schema;
      dataExample = success.data.example ?? resolveExample(success.data.schema);
    }
    properties.data = dataSchema;
    required.push("data");
  }

  if (success.meta === "pagination") {
    properties.meta = ref("PaginationMeta");
    required.push("meta");
  } else if (success.meta === "countMeta") {
    properties.meta = s.obj({ total: s.int(1), count: s.int(1) });
    required.push("meta");
  }

  const schema: JsonSchema = { type: "object", properties, required };
  const example: Record<string, unknown> = {
    success: true,
    statusCode: status,
    message: success.message,
    code: success.code,
  };
  if (success.data !== undefined) {
    example.data = success.example !== undefined ? success.example : dataExample;
  }
  if (success.meta === "pagination") {
    example.meta = resolveExample(ref("PaginationMeta"));
  } else if (success.meta === "countMeta") {
    example.meta = { total: 1, count: 1 };
  }
  // Ensure referenced schema names are available for ref integrity.
  void schemas;
  return { schema, example };
}

function buildErrorResponses(
  schemas: Record<string, JsonSchema>,
): Record<string, OpenApiResponse> {
  const resolve = createExampleResolver(schemas);
  const errorSchema = ref("ErrorResponse");
  const requestId = "6f1c2a4b-8d3e-4f5a-9a7b-1c2d3e4f5a6b";
  const entries: Record<ErrorStatus, { description: string; body: Record<string, unknown> }> = {
    400: {
      description: "Validation failed or malformed request",
      body: {
        success: false,
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: "Validation failed",
        errors: [{ path: "email", message: "A valid email address is required" }],
        requestId,
      },
    },
    401: {
      description: "Authentication is missing, invalid or expired",
      body: {
        success: false,
        statusCode: 401,
        code: "AUTH_REQUIRED",
        message: "Authentication is required",
        requestId,
      },
    },
    403: {
      description: "Permission denied, missing feature entitlement or milestone role restrictions",
      body: {
        success: false,
        statusCode: 403,
        code: "FORBIDDEN",
        message: "You do not have permission to perform this action",
        requestId,
      },
    },
    404: {
      description: "Resource not found in the authenticated organization",
      body: {
        success: false,
        statusCode: 404,
        code: "NOT_FOUND",
        message: "The requested record was not found",
        requestId,
      },
    },
    409: {
      description: "Conflict with an existing record or business state",
      body: {
        success: false,
        statusCode: 409,
        code: "CONFLICT",
        message: "A record with the same unique value already exists",
        requestId,
      },
    },
    413: {
      description: "Uploaded file exceeds the allowed size or plan limit",
      body: {
        success: false,
        statusCode: 413,
        code: "FILE_TOO_LARGE",
        message: "Uploaded file exceeds the allowed size",
        requestId,
      },
    },
    422: {
      description: "Request is syntactically valid but violates business rules",
      body: {
        success: false,
        statusCode: 422,
        code: "UNPROCESSABLE_ENTITY",
        message: "The request could not be processed",
        requestId,
      },
    },
    423: {
      description: "Account temporarily locked after repeated failed login attempts",
      body: {
        success: false,
        statusCode: 423,
        code: "AUTH_ACCOUNT_LOCKED",
        message: "Account is temporarily locked due to too many failed login attempts",
        requestId,
      },
    },
    429: {
      description: "Rate limit exceeded",
      body: {
        success: false,
        statusCode: 429,
        code: "RATE_LIMITED",
        message: "Too many requests, please try again later",
        requestId,
      },
    },
    500: {
      description: "Unexpected server error",
      body: {
        success: false,
        statusCode: 500,
        code: "INTERNAL_ERROR",
        message: "Internal server error",
        requestId,
      },
    },
    502: {
      description: "Upstream provider error (Cloudinary, Stripe, Google or SMTP)",
      body: {
        success: false,
        statusCode: 502,
        code: "UPSTREAM_ERROR",
        message: "Upstream service request failed",
        requestId,
      },
    },
    503: {
      description: "Service temporarily unavailable or not configured",
      body: {
        success: false,
        statusCode: 503,
        code: "SERVICE_UNAVAILABLE",
        message: "Service is not available",
        requestId,
      },
    },
  };
  const result: Record<string, OpenApiResponse> = {};
  for (const status of Object.keys(entries) as unknown as ErrorStatus[]) {
    const entry = entries[status];
    result[ERROR_RESPONSE_NAMES[status]] = {
      description: entry.description,
      content: {
        "application/json": {
          schema: errorSchema,
          example: entry.body,
        },
      },
    };
  }
  void resolve;
  return result;
}

export { buildErrorResponses, buildSuccessSchema };
