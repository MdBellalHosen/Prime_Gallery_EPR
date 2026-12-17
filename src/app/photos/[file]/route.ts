import { can } from "@/modules/access/permissions";
import { getActor } from "@/modules/access/session";
import { isBill, readPhoto } from "@/modules/catalog/photo-files";

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const actor = await getActor();
  if (!actor) return new Response(null, { status: 401 });
  const { file } = await params;
  if (isBill(file) && !can(actor, "cost.view")) return new Response(null, { status: 403 });
  const photo = await readPhoto(file);
  if (!photo) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(photo), {
    // A photo never changes: a new one gets a new name.
    headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=31536000, immutable" },
  });
}
