import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Validator } from "@seriousme/openapi-schema-validator";

const ROOT_DIR = fileURLToPath(new URL("../", import.meta.url));
const SPEC_PATH = path.join(ROOT_DIR, "api.json");

type HttpMethod = "get" | "post" | "put" | "patch" | "delete";
const HTTP_METHODS: readonly HttpMethod[] = ["get", "post", "put", "patch", "delete"];

interface RouterRoute {
  method: HttpMethod;
  path: string;
}

interface RouterMount {
  path: string;
  target: string;
}

interface RouterDefinition {
  routes: RouterRoute[];
  mounts: RouterMount[];
}

interface AppDirectRoute {
  method: HttpMethod;
  path: string;
}

interface AppMount {
  path: string;
  target: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function walkFiles(dir: string, suffix: string): string[] {
  const result: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      result.push(...walkFiles(full, suffix));
    } else if (full.endsWith(suffix)) {
      result.push(full);
    }
  }
  return result;
}

function joinPaths(base: string, sub: string): string {
  const normalizedBase = base === "/" ? "" : base.replace(/\/+$/, "");
  const normalizedSub = sub.startsWith("/") ? sub : `/${sub}`;
  let full: string;
  if (sub === "" || sub === "/") {
    full = normalizedBase || "/";
  } else {
    full = `${normalizedBase}${normalizedSub}`;
  }
  full = full.replace(/\/{2,}/g, "/");
  if (full.length > 1) full = full.replace(/\/+$/, "");
  return full || "/";
}

function toOpenApiPath(expressPath: string): string {
  return expressPath.replace(/:([A-Za-z0-9_]+)\??/g, "{$1}");
}

function parseRouterFiles(): Map<string, RouterDefinition> {
  const routers = new Map<string, RouterDefinition>();
  const moduleRouteFiles = walkFiles(path.join(ROOT_DIR, "src", "modules"), ".route.ts");
  const files = [...moduleRouteFiles, path.join(ROOT_DIR, "src", "routes", "index.ts")];

  for (const file of files) {
    if (!existsSync(file)) continue;
    const source = readFileSync(file, "utf8");
    const declared = new Set<string>();
    for (const match of source.matchAll(/export const (\w+)\s*=\s*Router\(\)/g)) {
      const name = match[1];
      if (!name) continue;
      declared.add(name);
      if (!routers.has(name)) routers.set(name, { routes: [], mounts: [] });
    }

    for (const match of source.matchAll(
      /(\w+)\.(get|post|put|patch|delete)\(\s*["'`]([^"'`]+)["'`]/g,
    )) {
      const [, routerName, method, routePath] = match;
      if (!routerName || !method || routePath === undefined) continue;
      if (!declared.has(routerName)) continue;
      if (!(HTTP_METHODS as readonly string[]).includes(method)) continue;
      routers.get(routerName)?.routes.push({
        method: method as HttpMethod,
        path: routePath,
      });
    }

    for (const match of source.matchAll(
      /(\w+)\.use\(\s*["'`]([^"'`]+)["'`]\s*,\s*(\w+)\s*\)/g,
    )) {
      const [, routerName, mountPath, target] = match;
      if (!routerName || !mountPath || !target) continue;
      if (!declared.has(routerName)) continue;
      routers.get(routerName)?.mounts.push({ path: mountPath, target });
    }
  }

  return routers;
}

function parseApp(): { routes: AppDirectRoute[]; mounts: AppMount[] } {
  const appPath = path.join(ROOT_DIR, "src", "app.ts");
  const source = readFileSync(appPath, "utf8");
  const routes: AppDirectRoute[] = [];
  const mounts: AppMount[] = [];

  for (const match of source.matchAll(
    /app\.(get|post|put|patch|delete)\(\s*["'`]([^"'`]+)["'`]/g,
  )) {
    const [, method, routePath] = match;
    if (!method || routePath === undefined) continue;
    if (!(HTTP_METHODS as readonly string[]).includes(method)) continue;
    routes.push({ method: method as HttpMethod, path: routePath });
  }

  for (const match of source.matchAll(
    /app\.use\(\s*["'`]([^"'`]+)["'`]\s*,\s*(\w+)\s*\)/g,
  )) {
    const [, mountPath, target] = match;
    if (!mountPath || !target) continue;
    mounts.push({ path: mountPath, target });
  }

  return { routes, mounts };
}

function collectImplementedRoutes(): Set<string> {
  const routers = parseRouterFiles();
  const app = parseApp();
  const implemented = new Set<string>();

  const addRoute = (method: string, fullPath: string): void => {
    implemented.add(`${method.toUpperCase()} ${toOpenApiPath(fullPath)}`);
  };

  const collectRouter = (
    routerName: string,
    basePath: string,
    stack: string[] = [],
  ): void => {
    const router = routers.get(routerName);
    if (!router) {
      throw new Error(`Router "${routerName}" is mounted but was not found in route files`);
    }
    if (stack.includes(routerName)) {
      throw new Error(`Circular router mount detected: ${[...stack, routerName].join(" -> ")}`);
    }
    const nextStack = [...stack, routerName];
    for (const route of router.routes) {
      addRoute(route.method, joinPaths(basePath, route.path));
    }
    for (const mount of router.mounts) {
      collectRouter(mount.target, joinPaths(basePath, mount.path), nextStack);
    }
  };

  for (const route of app.routes) {
    addRoute(route.method, joinPaths("/", route.path));
  }
  for (const mount of app.mounts) {
    collectRouter(mount.target, joinPaths("/", mount.path));
  }

  return implemented;
}

function collectDocumentedRoutes(spec: Record<string, unknown>): Set<string> {
  const documented = new Set<string>();
  const paths = isRecord(spec.paths) ? spec.paths : {};
  for (const [pathKey, pathItem] of Object.entries(paths)) {
    if (!isRecord(pathItem)) continue;
    for (const method of Object.keys(pathItem)) {
      if (!(HTTP_METHODS as readonly string[]).includes(method)) continue;
      documented.add(`${method.toUpperCase()} ${pathKey}`);
    }
  }
  return documented;
}

function checkOperationDetails(spec: Record<string, unknown>): string[] {
  const issues: string[] = [];
  const paths = isRecord(spec.paths) ? spec.paths : {};
  const operationIds = new Map<string, string>();

  for (const [pathKey, pathItem] of Object.entries(paths)) {
    if (!isRecord(pathItem)) continue;
    const templateParams = new Set(
      [...pathKey.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]).filter((v): v is string => Boolean(v)),
    );

    for (const method of HTTP_METHODS) {
      const operation = pathItem[method];
      if (!isRecord(operation)) continue;

      const operationId = operation.operationId;
      if (typeof operationId !== "string" || operationId.trim() === "") {
        issues.push(`${method.toUpperCase()} ${pathKey}: missing operationId`);
      } else if (operationIds.has(operationId)) {
        issues.push(
          `${method.toUpperCase()} ${pathKey}: duplicate operationId "${operationId}" also used by ${operationIds.get(operationId)}`,
        );
      } else {
        operationIds.set(operationId, `${method.toUpperCase()} ${pathKey}`);
      }

      const responses = operation.responses;
      if (!isRecord(responses) || Object.keys(responses).length === 0) {
        issues.push(`${method.toUpperCase()} ${pathKey}: no responses documented`);
      }

      const parameters = Array.isArray(operation.parameters) ? operation.parameters : [];
      const declaredPathParams = new Set<string>();
      for (const param of parameters) {
        if (!isRecord(param)) continue;
        if (param.in === "path") {
          if (typeof param.name === "string") declaredPathParams.add(param.name);
          if (param.required !== true) {
            issues.push(
              `${method.toUpperCase()} ${pathKey}: path parameter "${String(param.name)}" must be required`,
            );
          }
        }
      }

      for (const templateParam of templateParams) {
        if (!declaredPathParams.has(templateParam)) {
          issues.push(
            `${method.toUpperCase()} ${pathKey}: path template parameter "{${templateParam}}" is not declared`,
          );
        }
      }
      for (const declared of declaredPathParams) {
        if (!templateParams.has(declared)) {
          issues.push(
            `${method.toUpperCase()} ${pathKey}: declared path parameter "${declared}" is not in the path template`,
          );
        }
      }
    }
  }

  return issues;
}

async function main(): Promise<void> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(SPEC_PATH, "utf8")) as unknown;
  } catch (error) {
    console.error(`api.json is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
    return;
  }

  if (!isRecord(parsed)) {
    console.error("api.json must contain a JSON object at the top level");
    process.exitCode = 1;
    return;
  }

  const validator = new Validator();
  const validation = await validator.validate(parsed);
  let failed = false;

  if (validation.valid) {
    console.log(`OpenAPI schema validation passed (version ${validator.version})`);
  } else {
    failed = true;
    console.error("OpenAPI schema validation failed:");
    if (typeof validation.errors === "string") {
      console.error(validation.errors);
    } else if (Array.isArray(validation.errors)) {
      for (const error of validation.errors) {
        const location = error.instancePath || "/";
        console.error(`  - ${location}: ${error.message ?? "validation error"}`);
      }
    } else {
      console.error(validation.errors);
    }
  }

  const implemented = collectImplementedRoutes();
  const documented = collectDocumentedRoutes(parsed);
  const missing = [...implemented].filter((route) => !documented.has(route)).sort();
  const extra = [...documented].filter((route) => !implemented.has(route)).sort();
  const detailIssues = checkOperationDetails(parsed);

  if (implemented.size === 0) {
    failed = true;
    console.error("No implemented routes were detected from source files");
  }

  if (missing.length > 0) {
    failed = true;
    console.error(`\nRoutes implemented in code but missing from api.json (${missing.length}):`);
    for (const route of missing) console.error(`  - ${route}`);
  }

  if (extra.length > 0) {
    failed = true;
    console.error(`\nRoutes documented in api.json but not implemented (${extra.length}):`);
    for (const route of extra) console.error(`  - ${route}`);
  }

  if (detailIssues.length > 0) {
    failed = true;
    console.error(`\nOperation contract issues (${detailIssues.length}):`);
    for (const issue of detailIssues) console.error(`  - ${issue}`);
  }

  if (failed) {
    process.exitCode = 1;
    console.error("\nOpenAPI validation failed");
    return;
  }

  console.log(
    `Route coverage passed: ${implemented.size} implemented routes documented, 0 missing, 0 extra`,
  );
  console.log("OpenAPI validation passed");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exitCode = 1;
});
