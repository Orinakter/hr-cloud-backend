import { addUtcDays, formatDateOnly, getZonedDateParts, parseDateOnly } from "./date.js";
import { badRequest } from "./errors.js";
import { prisma } from "./prisma.js";

export const MAX_REPORTING_RANGE_DAYS = 366;

export interface ReportingRangeQuery {
  from?: Date;
  to?: Date;
}

export interface ResolvedReportingRange {
  from: Date;
  to: Date;
  fromDate: string;
  toDate: string;
  days: number;
}

export interface MonthBucket {
  year: number;
  month: number;
  period: string;
  start: Date;
  end: Date;
}

export async function getOrganizationTimezone(organizationId: string): Promise<string> {
  const settings = await prisma.organizationSetting.findUnique({
    where: { organizationId },
    select: { timezone: true },
  });
  return settings?.timezone ?? "UTC";
}

export function todayInTimezone(timezone: string): Date {
  return parseDateOnly(getZonedDateParts(new Date(), timezone).date);
}

export function resolveReportingRange(
  query: ReportingRangeQuery,
  timezone: string,
): ResolvedReportingRange {
  const today = todayInTimezone(timezone);
  const defaultFrom = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const from = query.from ?? defaultFrom;
  const to = query.to ?? (from.getTime() > today.getTime() ? from : today);
  if (from.getTime() > to.getTime()) {
    throw badRequest("REPORTING_INVALID_DATE_RANGE", "Start date cannot be after end date");
  }
  const days = Math.floor((to.getTime() - from.getTime()) / 86_400_000) + 1;
  if (days > MAX_REPORTING_RANGE_DAYS) {
    throw badRequest(
      "REPORTING_INVALID_DATE_RANGE",
      `Reporting range cannot exceed ${MAX_REPORTING_RANGE_DAYS} days`,
    );
  }
  return {
    from,
    to,
    fromDate: formatDateOnly(from) ?? "",
    toDate: formatDateOnly(to) ?? "",
    days,
  };
}

export function buildMonthBuckets(from: Date, to: Date): MonthBucket[] {
  const buckets: MonthBucket[] = [];
  let cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
  while (cursor.getTime() <= to.getTime()) {
    const year = cursor.getUTCFullYear();
    const month = cursor.getUTCMonth() + 1;
    const monthStart = cursor;
    const monthEnd = new Date(Date.UTC(year, month, 0));
    buckets.push({
      year,
      month,
      period: `${year}-${String(month).padStart(2, "0")}`,
      start: monthStart.getTime() < from.getTime() ? from : monthStart,
      end: monthEnd.getTime() > to.getTime() ? to : monthEnd,
    });
    cursor = new Date(Date.UTC(year, month, 1));
  }
  return buckets;
}

export function percentage(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Number(((numerator / denominator) * 100).toFixed(2));
}

export function roundToTwo(value: number): number {
  return Number(value.toFixed(2));
}

export function inclusiveEndExclusive(to: Date): Date {
  return addUtcDays(to, 1);
}
