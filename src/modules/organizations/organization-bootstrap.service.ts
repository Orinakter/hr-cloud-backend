import { randomBytes } from "node:crypto";
import type { Organization, Prisma, User } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";

export const DEFAULT_LEAVE_TYPES: ReadonlyArray<{
  name: string;
  code: string;
  description: string;
  defaultAnnualDays: number;
  isPaid: boolean;
}> = [
  { name: "Annual Leave", code: "ANNUAL", description: "Paid annual vacation leave", defaultAnnualDays: 20, isPaid: true },
  { name: "Sick Leave", code: "SICK", description: "Paid sick leave", defaultAnnualDays: 10, isPaid: true },
  { name: "Casual Leave", code: "CASUAL", description: "Short-notice casual leave", defaultAnnualDays: 5, isPaid: true },
  { name: "Unpaid Leave", code: "UNPAID", description: "Leave without pay", defaultAnnualDays: 0, isPaid: false },
];

export function slugifyOrganizationName(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base.length > 0 ? base : "organization";
}

async function generateUniqueSlug(tx: Prisma.TransactionClient, organizationName: string): Promise<string> {
  const base = slugifyOrganizationName(organizationName);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = `${base}-${randomBytes(3).toString("hex")}`;
    const existing = await tx.organization.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!existing) return candidate;
  }
  throw new AppError(500, "ORG_SLUG_GENERATION_FAILED", "Could not generate a unique organization slug");
}

export interface BootstrapOrganizationInput {
  organizationName: string;
  adminEmail: string;
  adminName: string;
  passwordHash?: string | null;
  googleId?: string | null;
  locale?: string;
  emailVerifiedAt?: Date | null;
}

export interface BootstrapOrganizationResult {
  organization: Organization;
  user: User;
}

export async function createOrganizationWithAdmin(
  tx: Prisma.TransactionClient,
  input: BootstrapOrganizationInput,
): Promise<BootstrapOrganizationResult> {
  const freePlan = await tx.plan.findUnique({ where: { code: "FREE" } });
  if (!freePlan || !freePlan.isActive) {
    throw new AppError(500, "PLAN_NOT_CONFIGURED", "Free plan is not configured. Run the database seed.");
  }

  const slug = await generateUniqueSlug(tx, input.organizationName);
  const locale = input.locale ?? "en";

  const organization = await tx.organization.create({
    data: {
      name: input.organizationName,
      slug,
      settings: {
        create: {
          currency: "USD",
          timezone: "UTC",
          locale,
          workingDays: [1, 2, 3, 4, 5],
        },
      },
      leaveTypes: {
        create: DEFAULT_LEAVE_TYPES.map((leaveType) => ({
          name: leaveType.name,
          code: leaveType.code,
          description: leaveType.description,
          defaultAnnualDays: leaveType.defaultAnnualDays,
          isPaid: leaveType.isPaid,
        })),
      },
    },
  });

  const user = await tx.user.create({
    data: {
      organizationId: organization.id,
      email: input.adminEmail,
      name: input.adminName,
      passwordHash: input.passwordHash ?? null,
      googleId: input.googleId ?? null,
      role: "COMPANY_ADMIN",
      locale,
      emailVerifiedAt: input.emailVerifiedAt ?? null,
    },
  });

  await tx.subscription.create({
    data: {
      organizationId: organization.id,
      planId: freePlan.id,
      status: "ACTIVE",
      currency: "USD",
    },
  });

  return { organization, user };
}
