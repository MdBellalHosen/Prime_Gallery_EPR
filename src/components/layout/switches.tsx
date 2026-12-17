"use client";

import { Moon, Sun } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSyncExternalStore, useTransition } from "react";
import type { Theme } from "@/i18n/config";
import { cn } from "@/lib/utils";
import { setLocale, setTheme } from "@/modules/access/account.actions";

const track = "inline-flex gap-[3px] rounded-control bg-surface-2 p-[3px]";
const option = "inline-flex min-h-[38px] min-w-11 items-center justify-center gap-1.5 rounded-[4px] px-3 font-semibold";
const look = (on: boolean) => cn(option, on ? "bg-switch text-text shadow-sm" : "text-muted");

/* The name of a language is written in that language, so it is the same in both. */
const NAMES = { en: "English", bn: "বাংলা" } as const;

export function LanguageSwitch() {
  const t = useTranslations("look");
  const locale = useLocale();
  const [pending, start] = useTransition();
  return (
    <div role="group" aria-label={t("language")} aria-busy={pending} className={track}>
      {(["en", "bn"] as const).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={locale === l}
          onClick={() => start(() => setLocale(l))}
          className={look(locale === l)}
        >
          {NAMES[l]}
        </button>
      ))}
    </div>
  );
}

/* <html data-theme> is the single source. The server sets it from a cookie. */
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  const media = matchMedia("(prefers-color-scheme: dark)");
  listeners.add(listener);
  media.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    media.removeEventListener("change", listener);
  };
}

const chosen = () => (document.documentElement.dataset.theme ?? "system") as Theme;
const shown = () => {
  const theme = chosen();
  if (theme !== "system") return theme;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
};

function useThemeSwitch(read: () => Theme) {
  const theme = useSyncExternalStore<Theme | null>(subscribe, read, () => null);
  const [, start] = useTransition();
  const change = (next: Theme) => {
    document.documentElement.dataset.theme = next;
    listeners.forEach((l) => l());
    start(() => setTheme(next));
  };
  return [theme, change] as const;
}

export function ThemeSwitch({ withSystem = false }: { withSystem?: boolean }) {
  const t = useTranslations("look");
  const [theme, change] = useThemeSwitch(withSystem ? chosen : shown);
  const options = withSystem ? (["system", "light", "dark"] as const) : (["light", "dark"] as const);
  return (
    <div role="group" aria-label={t("appearance")} className={track}>
      {options.map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={theme === value}
          onClick={() => change(value)}
          className={look(theme === value)}
        >
          {value === "light" && <Sun size={18} aria-hidden />}
          {value === "dark" && <Moon size={18} aria-hidden />}
          <span className={withSystem ? undefined : "max-sm:sr-only"}>{t(value)}</span>
        </button>
      ))}
    </div>
  );
}
