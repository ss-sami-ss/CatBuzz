import { execFile } from "node:child_process";
import { mkdir, rmdir, stat, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
function rejectVideo() {
  console.error("Unsupported or damaged video.");
  process.exit(2);
}
const MAX_BYTES = 24 * 1024 * 1024;
const MAX_SECONDS = 30;
const [inputArg, outputArg] = process.argv.slice(2);
if (!inputArg || !outputArg) throw new Error("Usage: node scripts/prepare-community-video.mjs input.mp4 new-output-directory");

const input = resolve(inputArg);
const output = resolve(outputArg);
const video = join(output, "video.mp4");
const thumbnail = join(output, "thumbnail.jpg");
const source = await stat(input);
if (!source.isFile() || source.size < 1 || source.size > MAX_BYTES) throw new Error("Expected an MP4 file of at most 24 MiB.");

const binaries = { probe: process.env.CATBUZZ_FFPROBE || "ffprobe", encode: process.env.CATBUZZ_FFMPEG || "ffmpeg" };
const processOptions = { windowsHide: true, timeout: 60_000, maxBuffer: 128 * 1024 };
const localInput = ["-protocol_whitelist", "file", "-f", "mov", "-enable_drefs", "0"];
const { stdout } = await exec(binaries.probe, ["-v", "error", ...localInput, "-select_streams", "V:0",
  "-show_entries", "format=duration:stream=width,height", "-of", "json", input], processOptions).catch((error) => {
  if (error.code === 1 || error.killed) rejectVideo();
  throw error;
});
const probe = JSON.parse(stdout);
const duration = Number(probe.format?.duration);
const stream = probe.streams?.[0];
if (!(duration > 0 && duration <= MAX_SECONDS) || !stream ||
  !(stream.width > 0 && stream.width <= 3840 && stream.height > 0 && stream.height <= 3840)) {
  rejectVideo();
}

await mkdir(output);
try {
  await exec(binaries.encode, ["-nostdin", "-v", "error", "-n", ...localInput, "-i", input,
    "-map", "0:V:0", "-map", "0:a:0?", "-map_metadata", "-1", "-map_chapters", "-1",
    "-vf", "scale=w='min(1280,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,fps=30",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "fast", "-maxrate", "2500k", "-bufsize", "5000k",
    "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", "-t", String(MAX_SECONDS), video], processOptions);
  await exec(binaries.encode, ["-nostdin", "-v", "error", "-n", ...localInput, "-i", video,
    "-map", "0:V:0", "-map_metadata", "-1", "-frames:v", "1",
    "-vf", "scale=w='min(480,iw)':h='min(480,ih)':force_original_aspect_ratio=decrease", "-update", "1", thumbnail], processOptions);
  for (const artifact of [video, thumbnail]) {
    const saved = await stat(artifact);
    if (saved.size < 1 || saved.size > MAX_BYTES) throw new Error("Video output is empty or over the size limit.");
  }
  console.log("Prepared video.mp4 and thumbnail.jpg.");
} catch (error) {
  for (const artifact of [video, thumbnail]) {
    await unlink(artifact).catch((failure) => { if (failure.code !== "ENOENT") throw failure; });
  }
  await rmdir(output);
  if (error.code === 1 || error.killed) rejectVideo();
  throw error;
}
