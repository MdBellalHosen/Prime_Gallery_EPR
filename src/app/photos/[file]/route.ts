import { getActor } from "@/modules/access/session";
import { readPhoto } from "@/modules/catalog/photo-files";

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  if (!(await getActor())) return new Response(null, { status: 401 });
  const photo = await readPhoto((await params).file);
  if (!photo) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(photo), {
    // A photo never changes: a new one gets a new name.
    headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=31536000, immutable" },
  });
}
