import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

export const PHOTO_MAX_BYTES = 12 * 1024 * 1024;

/** A folder outside the app's public files. Photos are only served to logged-in staff. */
const folder = () => path.resolve(/* turbopackIgnore: true */ process.env.UPLOAD_DIR || "data/uploads");

const FILE = /^(bill-)?[a-f0-9]{32}(-small)?\.webp$/;
/** Supplier bills show costs, so they have their own names and a stricter check. */
export const isBill = (file: string) => file.startsWith("bill-");

/**
 * Makes two sizes and returns the key. Re-encoding also proves it is a real picture
 * and drops hidden data such as the place where the phone took it.
 */
export async function storePhoto(bytes: Buffer, kind: "shoe" | "bill" = "shoe") {
  const picture = sharp(bytes, { limitInputPixels: 60_000_000, failOn: "error" }).rotate();
  const size = (px: number) => picture.clone().resize(px, px, { fit: "inside", withoutEnlargement: true });
  const [large, small] = await Promise.all([
    size(1400).webp({ quality: 82 }).toBuffer(),
    size(360).webp({ quality: 78 }).toBuffer(),
  ]);
  const key = `${kind === "bill" ? "bill-" : ""}${randomBytes(16).toString("hex")}`;
  await mkdir(folder(), { recursive: true });
  await Promise.all([
    writeFile(path.join(folder(), `${key}.webp`), large),
    writeFile(path.join(folder(), `${key}-small.webp`), small),
  ]);
  return key;
}

export async function readPhoto(file: string) {
  if (!FILE.test(file)) return null;
  return readFile(path.join(folder(), file)).catch(() => null);
}

/** Call after the database change is saved. A file left behind does no harm. */
export async function removePhotoFiles(keys: string[]) {
  await Promise.all(
    keys.flatMap((key) =>
      [`${key}.webp`, `${key}-small.webp`]
        .filter((f) => FILE.test(f))
        .map((f) => rm(path.join(folder(), f), { force: true })),
    ),
  );
}
