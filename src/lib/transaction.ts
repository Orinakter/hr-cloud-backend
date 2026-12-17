import type { Prisma } from "../generated/prisma/client.js";
import { prisma } from "./prisma.js";

export interface TransactionOptions {
  maxWait?: number;
  timeout?: number;
}

export function runTransaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: TransactionOptions,
): Promise<T> {
  return prisma.$transaction(fn, {
    maxWait: options?.maxWait ?? 10000,
    timeout: options?.timeout ?? 20000,
  });
}
