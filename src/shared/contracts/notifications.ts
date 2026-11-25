import { z } from "zod";
const Time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
export const NotificationPreferences = z.strictObject({
  urgent: z.boolean(),
  quietStart: Time.nullable(),
  quietEnd: Time.nullable(),
}).refine(({ quietStart, quietEnd }) => quietStart === null ? quietEnd === null : quietEnd !== null && quietStart !== quietEnd)
  .meta({ id: "NotificationPreferences" });
