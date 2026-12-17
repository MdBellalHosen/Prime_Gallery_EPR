"use client";

import { ImagePlus, Star, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { Swatch } from "@/components/shoe-art";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatNumber } from "@/lib/format";
import { addPhoto, makeMainPhoto, removePhoto } from "@/modules/catalog/photo.actions";
import type { ErrorKey, Result } from "@/modules/system/result";

type ColourPhotos = { id: string; name: string; hex: string; photos: { id: string; key: string }[] };

export function Photos({ colours, shoeName }: { colours: ColourPhotos[]; shoeName: string }) {
  const t = useTranslations("shoe");
  return (
    <Card title={t("photos")} intro={t("photosHint")}>
      <div className="grid gap-x-6 gap-y-5 lg:grid-cols-2">
        {colours.map((c) => (
          <ColourRow key={c.id} colour={c} shoeName={shoeName} />
        ))}
      </div>
    </Card>
  );
}

function ColourRow({ colour, shoeName }: { colour: ColourPhotos; shoeName: string }) {
  const t = useTranslations("shoe");
  const locale = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [busy, start] = useTransition();
  const name = t("photoOf", { name: shoeName, colour: colour.name });

  const run = (work: () => Promise<Result>) =>
    start(async () => {
      try {
        const result = await work();
        setError(result.ok ? null : result.error);
      } catch {
        setError("network");
      }
    });

  function upload(files: File[]) {
    setError(null);
    start(async () => {
      for (const [done, file] of files.entries()) {
        setProgress({ done, total: files.length });
        const form = new FormData();
        form.set("photo", file);
        try {
          const result = await addPhoto(colour.id, form);
          if (!result.ok) setError(result.error);
        } catch {
          setError("network");
        }
      }
      setProgress(null);
    });
  }

  return (
    <section className="flex flex-col gap-2.5" aria-label={name}>
      <h3 className="flex items-center gap-2.5 font-semibold">
        <Swatch hex={colour.hex} />
        {colour.name}
      </h3>
      <ul className="flex flex-wrap gap-3">
        {colour.photos.map((photo, i) => (
          <li key={photo.id} className="relative w-35 overflow-hidden rounded-control bg-stage">
            <a href={`/photos/${photo.key}.webp`} target="_blank">
              {/* Served by our own route after a login check, already resized. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/photos/${photo.key}-small.webp`} alt={name} className="aspect-[4/3] w-full object-cover" />
            </a>
            <div className="flex items-center justify-between bg-surface-2 px-1">
              {i === 0 ? (
                <span className="px-2 text-sm font-semibold">{t("main")}</span>
              ) : (
                <Button variant="ghost" size="icon" disabled={busy} aria-label={t("mainPhoto")} title={t("mainPhoto")} onClick={() => run(() => makeMainPhoto(photo.id))}>
                  <Star size={18} aria-hidden />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                disabled={busy}
                aria-label={t("removePhoto")}
                title={t("removePhoto")}
                className="text-danger"
                onClick={() => run(() => removePhoto(photo.id))}
              >
                <Trash2 size={18} aria-hidden />
              </Button>
            </div>
          </li>
        ))}
        <li>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            multiple
            hidden
            data-colour={colour.name}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              if (files.length) upload(files);
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => input.current?.click()}
            className="flex h-full min-h-[149px] w-35 flex-col items-center justify-center gap-2 rounded-control border-2 border-dashed border-input px-2 text-center font-medium text-muted hover:bg-surface-2 disabled:opacity-60"
          >
            <ImagePlus size={24} aria-hidden />
            <span role="status">
              {progress
                ? t("uploading", { done: formatNumber(progress.done, locale), total: formatNumber(progress.total, locale) })
                : t("addPhotos")}
            </span>
          </button>
        </li>
      </ul>
      <ErrorAlert error={error} />
    </section>
  );
}
