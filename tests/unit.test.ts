import { describe, expect, it } from "vitest";
import { FEATURE_KEYS, isFeatureKey } from "../src/config/features.js";
import { generateOpaqueToken, hashToken, safeStringEqual } from "../src/lib/crypto.js";
import {
  addUtcDays,
  addUtcMonths,
  eachDateInRange,
  formatDateOnly,
  getZonedDateParts,
  isDateOnlyString,
  parseDateOnly,
  parseTimeToMinutes,
  startOfUtcDay,
} from "../src/lib/date.js";
import { AppError, badRequest, forbidden, notFound, unauthorized, unprocessable } from "../src/lib/errors.js";
import {
  SUPPORTED_LOCALES,
  getLocalizedMessage,
  isSupportedLocale,
  resolveLocale,
} from "../src/lib/i18n.js";
import { hashPassword, verifyPassword } from "../src/lib/password.js";
import {
  buildMonthBuckets,
  inclusiveEndExclusive,
  percentage,
  resolveReportingRange,
  roundToTwo,
} from "../src/lib/reporting.js";
import { buildPaginationMeta } from "../src/lib/response.js";
import { buildEmployeeScopeWhere, getEmployeeScope } from "../src/lib/scope.js";
import { requireOrganizationId } from "../src/lib/tenant.js";
import {
  dateOnlySchema,
  emailSchema,
  limitSchema,
  pageSchema,
  passwordSchema,
  refineDateRange,
  timeOfDaySchema,
} from "../src/lib/validation.js";
import type { AuthContext } from "../src/modules/auth/auth.interface.js";
import { parseWorkflowSteps } from "../src/modules/workflows/workflow.interface.js";
import { z } from "zod";

function authContext(overrides: Partial<AuthContext> = {}): AuthContext {
  return {
    userId: "user-1",
    organizationId: "org-1",
    role: "EMPLOYEE",
    email: "user@example.test",
    name: "Test User",
    locale: "en",
    permissions: [],
    employeeId: "employee-1",
    departmentId: "department-1",
    ...overrides,
  };
}

describe("date helpers", () => {
  it("validates and formats date-only strings", () => {
    expect(isDateOnlyString("2026-02-28")).toBe(true);
    expect(isDateOnlyString("2024-02-29")).toBe(true);
    expect(isDateOnlyString("2026-02-29")).toBe(false);
    expect(isDateOnlyString("2026-13-01")).toBe(false);
    expect(isDateOnlyString("2026-2-3")).toBe(false);
    expect(parseDateOnly("2026-03-01").toISOString()).toBe("2026-03-01T00:00:00.000Z");
    expect(formatDateOnly(parseDateOnly("2026-03-01"))).toBe("2026-03-01");
    expect(formatDateOnly(null)).toBeNull();
    expect(formatDateOnly(undefined)).toBeNull();
  });

  it("performs UTC arithmetic and timezone-aware parts", () => {
    const base = new Date("2026-05-06T15:30:45.000Z");
    expect(startOfUtcDay(base).toISOString()).toBe("2026-05-06T00:00:00.000Z");
    expect(addUtcDays(startOfUtcDay(base), 2).toISOString()).toBe("2026-05-08T00:00:00.000Z");
    expect(addUtcMonths(new Date("2026-01-15T00:00:00.000Z"), 1).toISOString()).toBe(
      "2026-02-15T00:00:00.000Z",
    );
    expect(getZonedDateParts(new Date("2026-01-01T23:30:00.000Z"), "Asia/Dhaka")).toEqual({
      date: "2026-01-02",
      minutesOfDay: 330,
    });
    expect(getZonedDateParts(new Date("2026-01-01T23:30:00.000Z"), "Invalid/Zone")).toEqual({
      date: "2026-01-01",
      minutesOfDay: 1410,
    });
    expect(parseTimeToMinutes("09:45")).toBe(585);
    expect(eachDateInRange(parseDateOnly("2026-01-01"), parseDateOnly("2026-01-03"))).toHaveLength(3);
    expect(eachDateInRange(parseDateOnly("2026-01-02"), parseDateOnly("2026-01-01"))).toEqual([]);
  });
});

describe("validation schemas", () => {
  it("validates boundary input and applies transforms", () => {
    expect(dateOnlySchema.safeParse("2026-02-29").success).toBe(false);
    expect(dateOnlySchema.parse("2024-02-29").toISOString()).toBe("2024-02-29T00:00:00.000Z");
    expect(timeOfDaySchema.safeParse("24:00").success).toBe(false);
    expect(timeOfDaySchema.safeParse("23:59").success).toBe(true);
    expect(emailSchema.parse("  User@Example.COM ")).toBe("user@example.com");
    expect(emailSchema.safeParse("not-an-email").success).toBe(false);
    expect(passwordSchema.safeParse("short1A").success).toBe(false);
    expect(passwordSchema.safeParse("onlyletters").success).toBe(false);
    expect(passwordSchema.safeParse("StrongPass1").success).toBe(true);
    expect(pageSchema.parse(undefined)).toBe(1);
    expect(limitSchema.parse("100")).toBe(100);
    expect(limitSchema.safeParse("101").success).toBe(false);
    expect(limitSchema.parse(undefined)).toBe(20);
  });

  it("rejects inverted date ranges through refinement", () => {
    const schema = z.object({ from: dateOnlySchema, to: dateOnlySchema }).superRefine(refineDateRange);
    expect(
      schema.safeParse({ from: "2026-05-01", to: "2026-04-01" }).success,
    ).toBe(false);
    expect(
      schema.safeParse({ from: "2026-04-01", to: "2026-05-01" }).success,
    ).toBe(true);
  });
});

describe("localization helpers", () => {
  it("resolves supported locales and falls back safely", () => {
    expect(SUPPORTED_LOCALES).toEqual(["en", "bn", "hi"]);
    expect(isSupportedLocale("hi")).toBe(true);
    expect(isSupportedLocale("de")).toBe(false);
    expect(resolveLocale(" EN-us ")).toBe("en");
    expect(resolveLocale("bn_BD")).toBe("bn");
    expect(resolveLocale("fr-FR")).toBeNull();
    expect(resolveLocale(42)).toBeNull();
    expect(getLocalizedMessage("AUTH_REQUIRED", "en", "fallback")).not.toBe("fallback");
    expect(getLocalizedMessage("AUTH_REQUIRED", "bn", "fallback")).not.toBe("fallback");
    expect(getLocalizedMessage("UNKNOWN_ERROR_CODE", "bn", "fallback")).toBe("fallback");
  });
});

describe("reporting helpers", () => {
  it("resolves bounded reporting ranges and buckets", () => {
    const range = resolveReportingRange(
      { from: parseDateOnly("2026-01-15"), to: parseDateOnly("2026-03-01") },
      "UTC",
    );
    expect(range.fromDate).toBe("2026-01-15");
    expect(range.toDate).toBe("2026-03-01");
    expect(range.days).toBe(46);

    expect(() =>
      resolveReportingRange({ from: parseDateOnly("2026-02-01"), to: parseDateOnly("2026-01-01") }, "UTC"),
    ).toThrowError(expect.objectContaining({ code: "REPORTING_INVALID_DATE_RANGE" }));
    expect(() =>
      resolveReportingRange({ from: parseDateOnly("2024-01-01"), to: parseDateOnly("2025-01-01") }, "UTC"),
    ).toThrowError(expect.objectContaining({ code: "REPORTING_INVALID_DATE_RANGE" }));

    const buckets = buildMonthBuckets(parseDateOnly("2026-01-15"), parseDateOnly("2026-03-10"));
    expect(buckets.map((bucket) => bucket.period)).toEqual(["2026-01", "2026-02", "2026-03"]);
    expect(formatDateOnly(buckets[0]?.start ?? null)).toBe("2026-01-15");
    expect(formatDateOnly(buckets[0]?.end ?? null)).toBe("2026-01-31");
    expect(formatDateOnly(buckets[1]?.start ?? null)).toBe("2026-02-01");
    expect(formatDateOnly(buckets[1]?.end ?? null)).toBe("2026-02-28");
    expect(formatDateOnly(buckets[2]?.start ?? null)).toBe("2026-03-01");
    expect(formatDateOnly(buckets[2]?.end ?? null)).toBe("2026-03-10");
  });

  it("calculates percentages, rounding and inclusive end bounds", () => {
    expect(percentage(1, 3)).toBe(33.33);
    expect(percentage(1, 0)).toBe(0);
    expect(roundToTwo(1.236)).toBe(1.24);
    expect(inclusiveEndExclusive(parseDateOnly("2026-01-31")).toISOString()).toBe(
      "2026-02-01T00:00:00.000Z",
    );
  });
});

describe("errors, pagination, tenancy, scopes and crypto helpers", () => {
  it("creates typed application errors", () => {
    expect(badRequest("BAD", "Bad", { field: "x" })).toMatchObject({
      statusCode: 400,
      code: "BAD",
      details: { field: "x" },
    });
    expect(unauthorized("UNAUTH", "No")).toMatchObject({ statusCode: 401, code: "UNAUTH" });
    expect(forbidden("DENIED", "Denied")).toMatchObject({ statusCode: 403, code: "DENIED" });
    expect(notFound("MISSING", "Missing")).toMatchObject({ statusCode: 404, code: "MISSING" });
    expect(unprocessable("UNPROCESSABLE", "Nope")).toMatchObject({
      statusCode: 422,
      code: "UNPROCESSABLE",
    });
    expect(new AppError(500, "INTERNAL", "Failure")).toBeInstanceOf(Error);
  });

  it("builds pagination metadata", () => {
    expect(buildPaginationMeta(0, 1, 20)).toEqual({ page: 1, limit: 20, total: 0, totalPages: 0 });
    expect(buildPaginationMeta(25, 2, 20)).toEqual({ page: 2, limit: 20, total: 25, totalPages: 2 });
    expect(buildPaginationMeta(41, 1, 20)).toEqual({ page: 1, limit: 20, total: 41, totalPages: 3 });
  });

  it("requires an organization for tenant operations", () => {
    expect(requireOrganizationId(authContext())).toBe("org-1");
    expect(() => requireOrganizationId(undefined)).toThrowError(
      expect.objectContaining({ statusCode: 401, code: "AUTH_REQUIRED" }),
    );
    expect(() => requireOrganizationId(authContext({ role: "PLATFORM_OWNER", organizationId: null }))).toThrowError(
      expect.objectContaining({ statusCode: 403, code: "ORGANIZATION_REQUIRED" }),
    );
  });

  it("derives role-based employee scopes", () => {
    expect(getEmployeeScope(authContext({ role: "COMPANY_ADMIN" }))).toEqual({ kind: "ORG" });
    expect(getEmployeeScope(authContext({ role: "HR_MANAGER" }))).toEqual({ kind: "ORG" });
    expect(getEmployeeScope(authContext({ role: "EMPLOYEE", employeeId: "emp-7" }))).toEqual({
      kind: "SELF",
      employeeId: "emp-7",
    });
    expect(getEmployeeScope(authContext({ role: "EMPLOYEE", employeeId: null }))).toEqual({
      kind: "SELF",
      employeeId: null,
    });
    expect(
      getEmployeeScope(authContext({ role: "DEPARTMENT_MANAGER", employeeId: "mgr-1", departmentId: "dept-1" })),
    ).toEqual({ kind: "DEPARTMENT", employeeId: "mgr-1", departmentId: "dept-1" });
    expect(
      getEmployeeScope(authContext({ role: "DEPARTMENT_MANAGER", employeeId: null, departmentId: "dept-1" })),
    ).toEqual({ kind: "SELF", employeeId: null });
    expect(() => getEmployeeScope(undefined)).toThrowError(
      expect.objectContaining({ code: "AUTH_REQUIRED" }),
    );

    expect(buildEmployeeScopeWhere(authContext({ role: "COMPANY_ADMIN" }))).toBeNull();
    expect(buildEmployeeScopeWhere(authContext({ role: "EMPLOYEE", employeeId: "emp-7" }))).toEqual({
      id: "emp-7",
    });
    expect(buildEmployeeScopeWhere(authContext({ role: "EMPLOYEE", employeeId: null }))).toEqual({
      id: { in: [] },
    });
    expect(
      buildEmployeeScopeWhere(
        authContext({ role: "DEPARTMENT_MANAGER", employeeId: "mgr-1", departmentId: "dept-1" }),
      ),
    ).toEqual({ OR: [{ id: "mgr-1" }, { managerId: "mgr-1" }, { departmentId: "dept-1" }] });
    expect(
      buildEmployeeScopeWhere(
        authContext({ role: "DEPARTMENT_MANAGER", employeeId: "mgr-1", departmentId: null }),
      ),
    ).toEqual({ OR: [{ id: "mgr-1" }, { managerId: "mgr-1" }] });
  });

  it("hashes tokens and compares strings safely", () => {
    expect(hashToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    const first = generateOpaqueToken(16);
    const second = generateOpaqueToken(16);
    expect(first.rawToken).not.toBe(second.rawToken);
    expect(first.tokenHash).toBe(hashToken(first.rawToken));
    expect(safeStringEqual("same-value", "same-value")).toBe(true);
    expect(safeStringEqual("same-value", "different")).toBe(false);
    expect(safeStringEqual("short", "longer")).toBe(false);
  });
});

describe("feature flags, workflow parsing and passwords", () => {
  it("recognizes only documented feature keys", () => {
    expect(FEATURE_KEYS).toContain("payroll");
    expect(isFeatureKey("payroll")).toBe(true);
    expect(isFeatureKey("unknown_feature")).toBe(false);
  });

  it("parses stored workflow steps defensively", () => {
    expect(parseWorkflowSteps(null)).toEqual([]);
    expect(parseWorkflowSteps("not-an-array")).toEqual([]);
    expect(
      parseWorkflowSteps([
        { role: "HR_MANAGER", name: "  People Ops  " },
        { role: "INVALID_ROLE", name: "Ignored" },
        { role: "COMPANY_ADMIN", name: "   " },
        { role: "DEPARTMENT_MANAGER" },
      ]),
    ).toEqual([
      { role: "HR_MANAGER", name: "People Ops" },
      { role: "COMPANY_ADMIN" },
      { role: "DEPARTMENT_MANAGER" },
    ]);
  });

  it("hashes and verifies passwords with Argon2id", async () => {
    const hash = await hashPassword("StrongPass123");
    expect(hash).not.toBe("StrongPass123");
    expect(hash.startsWith("$argon2id$")).toBe(true);
    await expect(verifyPassword(hash, "StrongPass123")).resolves.toBe(true);
    await expect(verifyPassword(hash, "WrongPass123")).resolves.toBe(false);
    await expect(verifyPassword("not-a-valid-hash", "StrongPass123")).resolves.toBe(false);
  });
});
