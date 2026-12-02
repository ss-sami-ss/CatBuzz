import { z } from "zod";
import { IsoDateTime, Uuid } from "./common";

const TimeZone = z.string().min(1).max(100).refine((zone) => {
  if (zone !== "UTC" && !zone.includes("/")) return false;
  try { new Intl.DateTimeFormat("en", { timeZone: zone }); return true; } catch { return false; }
});
const DateValue = z.iso.date();
const LocalTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const Recurrence = z.enum(["once", "daily", "weekly"]);
const series = {
  title: z.string().trim().min(2).max(120),
  timezone: TimeZone,
  recurrence: Recurrence,
  localTime: LocalTime,
  startDate: DateValue,
  endDate: DateValue.optional(),
};

export const ScheduleInput = z.strictObject({
  ...series, targetKind: z.enum(["cat", "colony", "mission"]), targetId: Uuid,
}).meta({ id: "ScheduleInput" });
export const ReplaceSchedule = z.strictObject({
  ...series, version: z.number().int().nonnegative(), from: IsoDateTime,
}).meta({ id: "ReplaceSchedule" });
export const OccurrenceUpdate = z.strictObject({
  version: z.number().int().nonnegative(),
  status: z.enum(["scheduled", "done", "skipped", "cancelled"]).optional(),
  scheduledAt: IsoDateTime.optional(),
  assigneeId: Uuid.nullable().optional(),
}).refine(({ status, scheduledAt, assigneeId }) => status !== undefined || scheduledAt !== undefined || assigneeId !== undefined)
  .meta({ id: "OccurrenceUpdate" });
export const OccurrenceQuery = z.object({ from: IsoDateTime, to: IsoDateTime });
export const PlacementMedicationInput = z.strictObject({
  instructionId: Uuid, localTime: LocalTime, startDate: DateValue, endDate: DateValue.optional(),
  recurrence: Recurrence,
});
