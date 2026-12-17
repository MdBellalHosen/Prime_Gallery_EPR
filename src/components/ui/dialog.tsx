"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Dialog as Radix } from "radix-ui";
import type { ReactNode } from "react";
import { buttonVariants } from "./button";

type Props = { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode };

export function Dialog({ open, onClose, title, children }: Props) {
  const t = useTranslations("app");
  return (
    <Radix.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Radix.Portal>
        <Radix.Overlay className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-[#080c16]/60 p-4">
          <Radix.Content
            aria-describedby={undefined}
            className="w-full max-w-lg animate-page rounded-card bg-surface p-6 outline-none sm:p-7"
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <Radix.Title className="text-2xl leading-tight font-bold">{title}</Radix.Title>
              <Radix.Close
                aria-label={t("close")}
                className={buttonVariants({ variant: "ghost", size: "icon", className: "-mt-2 -mr-2 shrink-0 text-muted" })}
              >
                <X size={20} aria-hidden />
              </Radix.Close>
            </div>
            {children}
          </Radix.Content>
        </Radix.Overlay>
      </Radix.Portal>
    </Radix.Root>
  );
}
