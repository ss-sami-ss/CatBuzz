import { z } from "zod";
import { IsoDateTime, Uuid } from "./common";

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 24 * 1024 * 1024;
export const UploadIntentRequest = z.discriminatedUnion("kind", [z.strictObject({
  kind: z.literal("image"),
  type: z.enum(["image/jpeg", "image/png", "image/webp"]),
  size: z.int().min(1).max(MAX_IMAGE_BYTES),
}), z.strictObject({
  kind: z.literal("video"),
  type: z.literal("video/mp4"),
  size: z.int().min(1).max(MAX_VIDEO_BYTES),
})]).meta({ id: "UploadIntentRequest" });

export const UploadIntentDto = z.object({
  id: Uuid,
  uploadUrl: z.string(),
  expiresAt: IsoDateTime,
}).meta({ id: "UploadIntentDto" });

export const ReadyImageDto = z.object({
  id: Uuid,
  mime: z.literal("image/jpeg"),
  size: z.int().positive(),
  status: z.literal("ready"),
}).meta({ id: "ReadyImageDto" });

export const UploadCompletionDto = z.union([ReadyImageDto, z.object({
  id: Uuid, status: z.enum(["processing", "ready", "rejected"]), mime: z.literal("video/mp4"),
})]).meta({ id: "UploadCompletionDto" });

export const SignedImageDto = z.object({
  downloadUrl: z.string(),
  expiresAt: IsoDateTime,
}).meta({ id: "SignedImageDto" });
