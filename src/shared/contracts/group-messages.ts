import { z } from "zod";
import { IsoDateTime, PageQuery, Uuid } from "./common";

export const GroupMessageQuery = PageQuery;
export const SendGroupMessage = z.strictObject({
  clientMessageId: Uuid,
  body: z.string().trim().min(1).max(2000),
}).meta({ id: "SendGroupMessage" });
export const GroupMessage = z.object({
  id: Uuid,
  authorId: Uuid,
  username: z.string().nullable(),
  body: z.string(),
  createdAt: IsoDateTime,
}).meta({ id: "GroupMessage" });
