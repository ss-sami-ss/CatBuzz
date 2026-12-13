"use server";

import { revalidatePath } from "next/cache";
import { clinicReviewer, reviewClinic } from "@/server/clinics/review";
import { getDb } from "@/server/db/client";

export async function decide(_prev: string, fields: FormData): Promise<string> {
  try {
    const actor = await clinicReviewer();
    if (!actor) return "forbidden";
    const result = await reviewClinic(getDb(), actor, Object.fromEntries(fields));
    if (result === "saved") {
      revalidatePath("/discover");
      revalidatePath("/clinics", "layout");
      revalidatePath("/operations/clinics");
    }
    return result;
  } catch { return "error"; }
}
