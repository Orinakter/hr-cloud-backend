import type { Organization, OrganizationSetting, Plan, Subscription } from "../../generated/prisma/client.js";

export interface OrganizationSettingsView {
  currency: string;
  timezone: string;
  locale: string;
  dateFormat: string;
  weekStartDay: number;
  fiscalYearStartMonth: number;
  workingDays: number[];
}

export interface OrganizationView {
  id: string;
  name: string;
  slug: string;
  email: string | null;
  phone: string | null;
  website: string | null;
  address: string | null;
  createdAt: string;
  updatedAt: string;
  settings: OrganizationSettingsView | null;
  subscription: {
    id: string;
    status: string;
    billingCycle: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    plan: { id: string; code: string; name: string };
  } | null;
}

type OrganizationWithRelations = Organization & {
  settings: OrganizationSetting | null;
  subscription: (Subscription & { plan: Plan }) | null;
};

export function toOrganizationSettingsView(setting: OrganizationSetting): OrganizationSettingsView {
  return {
    currency: setting.currency,
    timezone: setting.timezone,
    locale: setting.locale,
    dateFormat: setting.dateFormat,
    weekStartDay: setting.weekStartDay,
    fiscalYearStartMonth: setting.fiscalYearStartMonth,
    workingDays: setting.workingDays,
  };
}

export function toOrganizationView(organization: OrganizationWithRelations): OrganizationView {
  return {
    id: organization.id,
    name: organization.name,
    slug: organization.slug,
    email: organization.email,
    phone: organization.phone,
    website: organization.website,
    address: organization.address,
    createdAt: organization.createdAt.toISOString(),
    updatedAt: organization.updatedAt.toISOString(),
    settings: organization.settings ? toOrganizationSettingsView(organization.settings) : null,
    subscription: organization.subscription
      ? {
          id: organization.subscription.id,
          status: organization.subscription.status,
          billingCycle: organization.subscription.billingCycle,
          currentPeriodEnd: organization.subscription.currentPeriodEnd?.toISOString() ?? null,
          cancelAtPeriodEnd: organization.subscription.cancelAtPeriodEnd,
          plan: {
            id: organization.subscription.plan.id,
            code: organization.subscription.plan.code,
            name: organization.subscription.plan.name,
          },
        }
      : null,
  };
}
