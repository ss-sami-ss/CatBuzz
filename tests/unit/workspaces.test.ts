import { afterEach, expect, it, vi } from "vitest";
import { previewAllowed } from "@/server/account/workspaces";
import { spaceIds, spaces, destinations } from "@/app/account/spaces";

const demo = "00000000-0000-4000-8000-00000000a110";
afterEach(()=>vi.unstubAllEnvs());
it("restricts previews to the seeded local user",()=>{
  vi.stubEnv("NODE_ENV","development");
  expect(previewAllowed(null)).toBe(false);
  expect(previewAllowed("ali")).toBe(false);
  expect(previewAllowed("00000000-0000-4000-8000-00000000a111")).toBe(false);
  expect(previewAllowed(demo)).toBe(true);
  vi.stubEnv("NODE_ENV","production");
  expect(previewAllowed(demo)).toBe(false);
});
it("maps every panel tab and separates rescue from volunteering",()=>{
  expect(spaceIds).toContain("rescuer");
  expect(spaceIds).toContain("volunteer");
  for(const id of spaceIds) expect(destinations[id]).toHaveLength(spaces[id].length-1);
});
