import type { Holiday } from "../../generated/prisma/client.js";
import { formatDateOnly } from "../../lib/date.js";

export interface HolidayView {
  id: string;
  name: string;
  date: string;
  description: string | null;
  isOptional: boolean;
  createdAt: string;
  updatedAt: string;
}

export function toHolidayView(holiday: Holiday): HolidayView {
  return {
    id: holiday.id,
    name: holiday.name,
    date: formatDateOnly(holiday.date) ?? "",
    description: holiday.description,
    isOptional: holiday.isOptional,
    createdAt: holiday.createdAt.toISOString(),
    updatedAt: holiday.updatedAt.toISOString(),
  };
}
