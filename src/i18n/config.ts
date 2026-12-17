export const LOCALES = ["en", "bn"] as const;
export type Locale = (typeof LOCALES)[number];
export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export const LOCALE_COOKIE = "pg_locale";
export const THEME_COOKIE = "pg_theme";
export const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function asLocale(value: unknown): Locale {
  return LOCALES.includes(value as Locale) ? (value as Locale) : "en";
}

export function asTheme(value: unknown): Theme {
  return THEMES.includes(value as Theme) ? (value as Theme) : "system";
}
