import { z } from "zod";
import { MAX_IMAGE_BYTES } from "./uploads";

export const visitMediaTypes = {
  "image/jpeg": { kind: "image", max: MAX_IMAGE_BYTES, extension: "jpg" },
  "image/png": { kind: "image", max: MAX_IMAGE_BYTES, extension: "png" },
  "image/webp": { kind: "image", max: MAX_IMAGE_BYTES, extension: "webp" },
  "application/pdf": { kind: "document", max: 12 * 1024 ** 2, extension: "pdf" },
  "video/mp4": { kind: "video", max: 25 * 1024 ** 2, extension: "mp4" },
  "video/quicktime": { kind: "video", max: 25 * 1024 ** 2, extension: "mov" },
  "video/webm": { kind: "video", max: 25 * 1024 ** 2, extension: "webm" },
  "video/3gpp": { kind: "video", max: 25 * 1024 ** 2, extension: "3gp" },
  "video/x-m4v": { kind: "video", max: 25 * 1024 ** 2, extension: "m4v" },
} as const;

export type VisitMediaMime = keyof typeof visitMediaTypes;
export const VisitMediaMime = z.enum(Object.keys(visitMediaTypes) as VisitMediaMime[]);
export const visitAttachmentLimit = 4;
export const visitVideoLimit = 1;
export const visitMediaPrefix = "private/visits/";
export const visitRetentionDays = { image: 30, document: 30, video: 2, extendedImage: 365 } as const;
export const daysInMs = (days: number) => days * 86_400_000;

export type VisitAttachment = {
  id: string;
  url: string;
  kind: "image" | "document" | "video";
  expiresAt: string;
};
