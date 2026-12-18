import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  ERROR_RESPONSE_NAMES,
  buildErrorResponses,
  buildSuccessSchema,
  createExampleResolver,
  ref,
  securityFor,
  type ErrorStatus,
  type OpenApiParameter,
  type OpenApiRequestBody,
  type OpenApiResponse,
  type JsonSchema,
} from "./openapi/helpers.js";
import { schemas } from "./openapi/components.js";
import { routeDefinitions } from "./openapi/routes.js";

const OUTPUT_PATH = fileURLToPath(new URL("../api.json", import.meta.url));

const TAG_DESCRIPTIONS: Record<string, string> = {
  Health: "Liveness and readiness probes mounted at the application root.",
  Webhooks: "Provider callback endpoints verified by provider signatures.",
  Auth: "Registration, login, OAuth, email verification, password reset and session management.",
  Organizations: "Current tenant organization profile and settings.",
  Users: "Organization user administration and personal locale preference.",
  Plans: "Public subscription plan catalog.",
  Platform: "Platform-owner plan, price and subscription administration.",
  Subscription: "Current organization subscription overview and entitlements.",
  Billing: "Stripe Checkout, billing portal and subscription lifecycle actions.",
  Departments: "Core HR department directory.",
  Designations: "Core HR designation directory.",
  Employees: "Employee records and employment history.",
  Shifts: "Attendance work shifts.",
  Holidays: "Attendance holiday calendar.",
  Attendance: "Employee check-in/out, manual marking and summaries.",
  Leave: "Leave types, balances and approval requests.",
  Workflows: "Multi-step approval workflows.",
  Payroll: "Salary components, employee salaries, payroll runs and payslips.",
  Recruitment: "Job openings, applicants and hiring funnels.",
  Performance: "Performance reviews, goals and feedback.",
  Documents: "Document management, avatar uploads and signed downloads.",
  Notifications: "Per-user notification inbox.",
  "Audit Logs": "Organization audit trail.",
  Analytics: "Dashboard metrics and advanced analytics.",
  Reports: "Basic headcount, attendance and leave reports.",
};

function buildParameters(
  pathTemplate: string,
  config: {
    params?: OpenApiParameter[];
    pathParams?: Record<string, string>;
  },
): OpenApiParameter[] {
  const params: OpenApiParameter[] = [];
  const seenPathParams = new Set<string>();

  for (const templateParam of pathTemplate.matchAll(/\{([^}]+)\}/g)) {
    const name = templateParam[1];
    if (!name || seenPathParams.has(name)) continue;
    seenPathParams.add(name);
    params.push({
      name,
      in: "path",
      required: true,
      description: config.pathParams?.[name] ?? "Resource identifier",
      schema: {
        type: "string",
        minLength: 1,
        maxLength: name === "code" ? 40 : 100,
        example: name === "code" ? "PRO" : "clx0a1b2c3d4e5f6g7h8i9j0k",
      },
    });
  }

  for (const param of config.params ?? []) {
    if (param.in === "path" && param.name && seenPathParams.has(param.name)) continue;
    params.push(param);
  }

  return params;
}

function buildRequestExample(
  body: { schema: string | JsonSchema; contentType?: string },
  resolveExample: (schema: JsonSchema) => unknown,
): unknown {
  const schema = typeof body.schema === "string" ? ref(body.schema) : body.schema;
  return resolveExample(schema);
}

function resolveResponseComponentName(status: ErrorStatus): string {
  return ERROR_RESPONSE_NAMES[status];
}

function buildPaths(
  resolveExample: (schema: JsonSchema) => unknown,
): Record<string, Record<string, unknown>> {
  const paths: Record<string, Record<string, unknown>> = {};

  for (const route of routeDefinitions) {
    const { method, pathTemplate, config, tag } = route;
    const parameters = buildParameters(pathTemplate, config);

    const operation: Record<string, unknown> = {
      operationId: config.operationId,
      summary: config.summary,
      ...(config.description ? { description: config.description } : {}),
      tags: [tag],
      security: securityFor(config.auth ?? "bearer"),
      ...(config.deprecated ? { deprecated: true } : {}),
      ...(parameters.length > 0 ? { parameters } : {}),
    };

    if (config.body) {
      const bodySchema = typeof config.body.schema === "string" ? ref(config.body.schema) : config.body.schema;
      const contentType = config.body.contentType ?? "application/json";
      const example =
        config.body.example !== undefined
          ? config.body.example
          : buildRequestExample(config.body, resolveExample);
      const requestBody: OpenApiRequestBody = {
        required: config.body.required ?? true,
        content: {
          [contentType]: {
            schema: bodySchema,
            ...(example !== undefined ? { example } : {}),
          },
        },
      };
      operation.requestBody = requestBody;
    }

    const responses: Record<string, OpenApiResponse> = {};

    if (config.success) {
      const status = config.success.status ?? 200;
      const built = buildSuccessSchema(config.success, schemas, resolveExample);
      responses[String(status)] = {
        description: config.success.description ?? config.success.message,
        content: {
          "application/json": {
            schema: built.schema,
            example: built.example,
          },
        },
      };
    }

    for (const extra of Object.entries(config.extraResponses ?? {})) {
      const [status, response] = extra;
      responses[status] = response;
    }

    const errorStatuses = new Set<ErrorStatus>([...(config.errors ?? []), 500]);
    for (const status of [...errorStatuses].sort((a, b) => a - b)) {
      const statusKey = String(status);
      if (responses[statusKey]) continue;
      responses[statusKey] = {
        $ref: `#/components/responses/${resolveResponseComponentName(status)}`,
      };
    }

    const sortedResponses: Record<string, OpenApiResponse> = {};
    for (const key of Object.keys(responses).sort((a, b) => Number(a) - Number(b))) {
      sortedResponses[key] = responses[key] as OpenApiResponse;
    }
    operation.responses = sortedResponses;

    if (!paths[pathTemplate]) paths[pathTemplate] = {};
    paths[pathTemplate][method] = operation;
  }

  return paths;
}

function buildDocument(): Record<string, unknown> {
  const resolveExample = createExampleResolver(schemas);
  const errorResponses = buildErrorResponses(schemas);
  const paths = buildPaths(resolveExample);

  const tags: Array<{ name: string; description: string }> = [];
  const seenTags = new Set<string>();
  for (const route of routeDefinitions) {
    if (seenTags.has(route.tag)) continue;
    seenTags.add(route.tag);
    tags.push({
      name: route.tag,
      description: TAG_DESCRIPTIONS[route.tag] ?? `${route.tag} endpoints.`,
    });
  }

  const operationIds = new Set<string>();
  for (const route of routeDefinitions) {
    if (operationIds.has(route.config.operationId)) {
      throw new Error(`Duplicate operationId: ${route.config.operationId}`);
    }
    operationIds.add(route.config.operationId);
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "HR Cloud API",
      version: "1.0.0",
      description: [
        "Multi-tenant HRM SaaS backend API contract.",
        "",
        "Conventions:",
        "- All routes are JSON unless noted. Multipart routes accept `multipart/form-data`.",
        "- Success responses use `{ success: true, statusCode, message, code?, data?, meta? }`.",
        "- Error responses use `{ success: false, statusCode, message, code, errors?, requestId? }`.",
        "- Authenticated routes accept either the `accessToken` HttpOnly cookie or `Authorization: Bearer <token>`.",
        "- Refresh uses the `refreshToken` HttpOnly cookie (`POST /api/v1/auth/refresh`).",
        "- List endpoints use `page` (default 1) and `limit` (default 20, max 100) and return pagination meta `{ page, limit, total, totalPages }` unless noted.",
        "- Tenant-scoped routes require organization membership; feature-gated routes return 403 `FEATURE_NOT_AVAILABLE` when the plan lacks the feature.",
        "- Validation errors return 400 `VALIDATION_ERROR` with an `errors` issue list.",
      ].join("\n"),
    },
    servers: [
      {
        url: "http://localhost:5000",
        description: "Local development server",
      },
    ],
    tags,
    paths,
    components: {
      schemas,
      responses: errorResponses,
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
          description: "Access token returned by login/register/refresh or Google OAuth.",
        },
        cookieAuth: {
          type: "apiKey",
          in: "cookie",
          name: "accessToken",
          description: "HttpOnly access token cookie scoped to /api/v1.",
        },
        refreshTokenCookie: {
          type: "apiKey",
          in: "cookie",
          name: "refreshToken",
          description: "HttpOnly refresh token cookie scoped to /api/v1/auth.",
        },
      },
    },
  };
}

function main(): void {
  const document = buildDocument();
  writeFileSync(OUTPUT_PATH, `${JSON.stringify(document, null, 2)}\n`, "utf8");
  console.log(
    `Wrote ${OUTPUT_PATH} (${routeDefinitions.length} operations, ${Object.keys(schemas).length} schemas)`,
  );
}

main();
