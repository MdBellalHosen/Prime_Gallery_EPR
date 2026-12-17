"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { actorWith, requestInfo } from "@/modules/access/session";
import { writeAudit } from "@/modules/system/audit";
import { fail, type Result } from "@/modules/system/result";
import { PHOTO_MAX_BYTES, removePhotoFiles, storePhoto } from "./photo-files";

const MAX_PER_COLOUR = 8;

/** One photo per call, so a slow connection shows progress and one bad file does not stop the rest. */
export async function addPhoto(articleColourId: string, form: FormData): Promise<Result> {
  const actor = await actorWith("products.manage");
  if (!actor) return fail("notAllowed");
  const file = form.get("photo");
  if (!(file instanceof File) || !file.size) return fail("photoInvalid");
  if (file.size > PHOTO_MAX_BYTES) return fail("photoTooBig");
  const link = await db.articleColour.findFirst({
    where: { id: String(articleColourId), article: { deletedAt: null } },
    include: { article: true, colour: true, images: { orderBy: { sort: "desc" } } },
  });
  if (!link) return fail("notFound");
  if (link.images.length >= MAX_PER_COLOUR) return fail("photoLimit");
  let key: string;
  try {
    key = await storePhoto(Buffer.from(await file.arrayBuffer()));
  } catch {
    return fail("photoInvalid");
  }
  await db.articleImage.create({ data: { articleColourId: link.id, key, sort: (link.images[0]?.sort ?? -1) + 1 } });
  await writeAudit(db, actor, await requestInfo(), {
    action: "update",
    entity: "article",
    entityId: link.articleId,
    label: `${link.article.nameEn} (${link.article.number})`,
    after: { photoAdded: link.colour.nameEn },
  });
  refresh();
  return { ok: true };
}

async function findPhoto(id: string) {
  return db.articleImage.findFirst({
    where: { id: String(id), articleColour: { article: { deletedAt: null } } },
    include: { articleColour: { include: { article: true, colour: true } } },
  });
}

export async function removePhoto(id: string): Promise<Result> {
  const actor = await actorWith("products.manage");
  if (!actor) return fail("notAllowed");
  const photo = await findPhoto(id);
  if (!photo) return fail("notFound");
  const request = await requestInfo();
  const { article, colour } = photo.articleColour;
  await db.$transaction(async (tx) => {
    await tx.articleImage.delete({ where: { id: photo.id } });
    await writeAudit(tx, actor, request, {
      action: "update",
      entity: "article",
      entityId: article.id,
      label: `${article.nameEn} (${article.number})`,
      after: { photoRemoved: colour.nameEn },
    });
  });
  await removePhotoFiles([photo.key]);
  refresh();
  return { ok: true };
}

/** The first photo is the one shown in lists and at the POS. */
export async function makeMainPhoto(id: string): Promise<Result> {
  const actor = await actorWith("products.manage");
  if (!actor) return fail("notAllowed");
  const photo = await findPhoto(id);
  if (!photo) return fail("notFound");
  const first = await db.articleImage.aggregate({ where: { articleColourId: photo.articleColourId }, _min: { sort: true } });
  await db.articleImage.update({ where: { id: photo.id }, data: { sort: (first._min.sort ?? 0) - 1 } });
  refresh();
  return { ok: true };
}
