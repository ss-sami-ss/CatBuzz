import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";

const [destination] = process.argv.slice(2);
if (!destination || !destination.toLowerCase().endsWith(".mp4")) {
  console.error("Usage: node scripts/create-video-test-fixture.mjs new-file.mp4");
  process.exit(1);
}

const filepath = resolve(destination);
try {
  await promisify(execFile)(process.env.CATBUZZ_FFMPEG || "ffmpeg", [
    "-nostdin", "-v", "error", "-n",
    "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=30",
    "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100",
    "-t", "2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", filepath,
  ], { windowsHide: true, timeout: 30_000 });
  console.log(filepath);
} catch (error) {
  console.error(error.code === "ENOENT" ? "FFmpeg was not found. Set CATBUZZ_FFMPEG to an existing executable."
    : "Could not create a new synthetic MP4. Check FFmpeg encoders and the output path.");
  process.exitCode = 1;
}
