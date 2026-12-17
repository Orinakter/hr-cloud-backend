import { writeAuditLog } from "../../lib/audit.js";
import { notFound } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import type {
  OrganizationSettingsView,
  OrganizationView,
} from "./organization.interface.js";
import { toOrganizationSettingsView, toOrganizationView } from "./organization.interface.js";
import type {
  UpdateOrganizationInput,
  UpdateOrganizationSettingsInput,
} from "./organization.validation.js";

const organizationInclude = {
  settings: true,
  subscription: { include: { plan: true } },
} as const;

export async function getOrganization(auth: AuthContext | undefined): Promise<OrganizationView> {
  const organizationId = requireOrganizationId(auth);
  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    include: organizationInclude,
  });
  if (!organization) {
    throw notFound("ORGANIZATION_NOT_FOUND", "Organization not found");
  }
  return toOrganizationView(organization);
}

export async function updateOrganization(
  auth: AuthContext | undefined,
  input: UpdateOrganizationInput,
  meta: RequestMeta,
): Promise<OrganizationView> {
  const organizationId = requireOrganizationId(auth);
  const updated = await runTransaction(async (tx) => {
    const existing = await tx.organization.findUnique({ where: { id: organizationId }, select: { id: true } });
    if (!existing) {
      throw notFound("ORGANIZATION_NOT_FOUND", "Organization not found");
    }
    const organization = await tx.organization.update({
      where: { id: organizationId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.website !== undefined ? { website: input.website } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
      },
      include: organizationInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: auth?.userId ?? null,
      action: "ORGANIZATION_UPDATED",
      entityType: "Organization",
      entityId: organizationId,
      metadata: { fields: Object.keys(input) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return organization;
  });
  return toOrganizationView(updated);
}

export async function getOrganizationSettings(auth: AuthContext | undefined): Promise<OrganizationSettingsView> {
  const organizationId = requireOrganizationId(auth);
  const settings = await prisma.organizationSetting.findUnique({ where: { organizationId } });
  if (!settings) {
    throw notFound("ORGANIZATION_NOT_FOUND", "Organization settings not found");
  }
  return toOrganizationSettingsView(settings);
}

export async function updateOrganizationSettings(
  auth: AuthContext | undefined,
  input: UpdateOrganizationSettingsInput,
  meta: RequestMeta,
): Promise<OrganizationSettingsView> {
  const organizationId = requireOrganizationId(auth);
  const updated = await runTransaction(async (tx) => {
    const organization = await tx.organization.findUnique({ where: { id: organizationId }, select: { id: true } });
    if (!organization) {
      throw notFound("ORGANIZATION_NOT_FOUND", "Organization not found");
    }
    const settings = await tx.organizationSetting.upsert({
      where: { organizationId },
      create: {
        organizationId,
        currency: input.currency ?? "USD",
        timezone: input.timezone ?? "UTC",
        locale: input.locale ?? "en",
        dateFormat: input.dateFormat ?? "YYYY-MM-DD",
        weekStartDay: input.weekStartDay ?? 1,
        fiscalYearStartMonth: input.fiscalYearStartMonth ?? 1,
        workingDays: input.workingDays ?? [1, 2, 3, 4, 5],
      },
      update: {
        ...(input.currency !== undefined ? { currency: input.currency } : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.locale !== undefined ? { locale: input.locale } : {}),
        ...(input.dateFormat !== undefined ? { dateFormat: input.dateFormat } : {}),
        ...(input.weekStartDay !== undefined ? { weekStartDay: input.weekStartDay } : {}),
        ...(input.fiscalYearStartMonth !== undefined
          ? { fiscalYearStartMonth: input.fiscalYearStartMonth }
          : {}),
        ...(input.workingDays !== undefined ? { workingDays: input.workingDays } : {}),
      },
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: auth?.userId ?? null,
      action: "ORGANIZATION_SETTINGS_UPDATED",
      entityType: "OrganizationSetting",
      entityId: organizationId,
      metadata: { fields: Object.keys(input) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return settings;
  });
  return toOrganizationSettingsView(updated);
}
