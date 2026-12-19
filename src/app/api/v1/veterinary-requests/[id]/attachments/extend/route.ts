import { veterinaryHandlers } from "@/server/care/veterinary-requests";

export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return veterinaryHandlers.extendPhotos(request, context);
}
