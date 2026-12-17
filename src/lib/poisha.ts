/**
 * Sums of money are done in whole poisha, so there are no floating point errors.
 * The same code runs on the screen and on the server.
 */
export function toPoisha(value: string | { toString(): string }) {
  const [taka, poisha = ""] = value.toString().replace("-", "").split(".");
  const amount = Number(taka) * 100 + Number(poisha.padEnd(2, "0").slice(0, 2));
  return value.toString().startsWith("-") ? -amount : amount;
}

export function fromPoisha(amount: number) {
  const n = Math.abs(amount);
  return `${amount < 0 ? "-" : ""}${Math.trunc(n / 100)}.${String(n % 100).padStart(2, "0")}`;
}

/** a × b ÷ c, rounded to the nearest whole number. */
export function share(a: number, b: number, c: number) {
  if (!c) return 0;
  const top = BigInt(Math.abs(a)) * BigInt(b);
  const result = Number((top * BigInt(2) + BigInt(c)) / (BigInt(2) * BigInt(c)));
  return a < 0 ? -result : result;
}

/** Splits an amount in proportion to `parts`. The pieces always add up, and the last one takes the rounding. */
export function split(amount: number, parts: number[]) {
  const all = parts.reduce((sum, p) => sum + p, 0);
  let upTo = 0;
  let given = 0;
  return parts.map((part) => {
    upTo += part;
    const piece = share(amount, upTo, all) - given;
    given += piece;
    return piece;
  });
}
