import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../config/env.js";
import { logger } from "./logger.js";
import { AppError } from "./errors.js";

let transporter: Transporter | null | undefined;

function getTransporter(): Transporter | null {
  if (transporter !== undefined) return transporter;
  if (!env.SMTP_HOST) {
    transporter = null;
    return transporter;
  }
  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT ?? (env.SMTP_SECURE ? 465 : 587),
    secure: env.SMTP_SECURE,
    auth: env.SMTP_USER && env.SMTP_PASS ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  return transporter;
}

interface MailInput {
  to: string;
  subject: string;
  text: string;
  html: string;
}

async function deliver(input: MailInput): Promise<void> {
  const client = getTransporter();
  if (!client) {
    if (env.NODE_ENV === "production") {
      throw new AppError(503, "EMAIL_NOT_CONFIGURED", "Email delivery is not configured");
    }
    logger.debug({ to: input.to, subject: input.subject, text: input.text }, "Email delivery skipped (non-production)");
    return;
  }
  await client.sendMail({
    from: env.EMAIL_FROM ?? env.SMTP_USER ?? "no-reply@hrcloud.local",
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html,
  });
}

export async function sendVerificationEmail(to: string, name: string, token: string): Promise<void> {
  const link = `${env.FRONTEND_URL.replace(/\/$/, "")}/verify-email?token=${encodeURIComponent(token)}`;
  await deliver({
    to,
    subject: "Verify your HR Cloud email",
    text: `Hi ${name}, verify your email using this link: ${link}`,
    html: `<p>Hi ${name},</p><p>Please verify your email address: <a href="${link}">Verify email</a></p>`,
  });
}

export async function sendInvitationEmail(
  to: string,
  name: string,
  organizationName: string,
  token: string,
): Promise<void> {
  const link = `${env.FRONTEND_URL.replace(/\/$/, "")}/reset-password?token=${encodeURIComponent(token)}&invited=1`;
  await deliver({
    to,
    subject: `You are invited to ${organizationName} on HR Cloud`,
    text: `Hi ${name}, you have been invited to join ${organizationName} on HR Cloud. Set your password: ${link}`,
    html: `<p>Hi ${name},</p><p>You have been invited to join <strong>${organizationName}</strong> on HR Cloud.</p><p><a href="${link}">Set your password</a></p>`,
  });
}

export async function sendPasswordResetEmail(to: string, name: string, token: string): Promise<void> {
  const link = `${env.FRONTEND_URL.replace(/\/$/, "")}/reset-password?token=${encodeURIComponent(token)}`;
  await deliver({
    to,
    subject: "Reset your HR Cloud password",
    text: `Hi ${name}, reset your password using this link: ${link}`,
    html: `<p>Hi ${name},</p><p>Reset your password: <a href="${link}">Reset password</a></p>`,
  });
}
