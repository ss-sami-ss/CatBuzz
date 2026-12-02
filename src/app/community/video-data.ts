import { MAX_VIDEO_BYTES } from "@/shared/contracts/uploads";
import { api, Failure, write } from "../caregivers/data";
import { send } from "../cats/new/cat-data";

type VideoStatus = { status: "quarantine" | "processing" | "ready" | "rejected" };

export function validateVideos(files: File[]) {
  if (files.some((file) => file.type !== "video/mp4" || file.size === 0 || file.size > MAX_VIDEO_BYTES)) {
    throw new Failure(422, "هر ویدئو باید MP4 و حداکثر ۲۴ مگابایت باشد.");
  }
}

export async function uploadVideo(file: File, signal: AbortSignal) {
  const { id, uploadUrl } = await api<{ id: string; uploadUrl: string }>("uploads/intents", {
    ...write("POST", { kind: "video", type: file.type, size: file.size }), signal,
  });
  await send(uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file, signal });
  await api<VideoStatus>(`uploads/${id}/complete`, { method: "POST", signal });
  return id;
}

export async function waitForVideo(id: string, signal: AbortSignal) {
  const timeout = AbortSignal.timeout(240_000);
  const polling = AbortSignal.any([signal, timeout]);
  try {
    for (;;) {
      polling.throwIfAborted();
      const { status } = await api<VideoStatus>(`uploads/${id}/status`, { signal: polling });
      if (status === "ready") return;
      if (status === "rejected") throw new Failure(422, "ویدئو قابل پردازش نبود. فایل MP4 دیگری با مدت حداکثر ۳۰ ثانیه انتخاب کنید.");
      await new Promise<void>((resolve) => setTimeout(resolve, 2_000));
    }
  } catch (error) {
    if (timeout.aborted && !signal.aborted) {
      throw new Failure(408, "پردازش ویدئو هنوز تمام نشده است. کمی بعد دوباره انتشار را بزنید.");
    }
    throw error;
  }
}
