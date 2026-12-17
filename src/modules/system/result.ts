import type messages from "@/messages/en.json";

export type ErrorKey = keyof typeof messages.errors;

/** Server actions return message keys. The screen shows them in the user's language. */
export type Result<T = object> =
  | ({ ok: true } & T)
  | { ok: false; error: ErrorKey; fields?: Record<string, ErrorKey> };

export function fail(error: ErrorKey, fields?: Record<string, ErrorKey>) {
  return { ok: false as const, error, fields };
}
