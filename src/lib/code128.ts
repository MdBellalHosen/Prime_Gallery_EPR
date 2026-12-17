/** Bar and space widths of the 107 Code 128 symbols (ISO/IEC 15417). The last one is Stop. */
const PATTERNS =
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112".split(
    " ",
  );
const START_B = 104;
const START_C = 105;
const TO_B = 100;
const TO_C = 99;
const STOP = 106;

/** Digits go two at a time (set C), which makes the label shorter. Everything else uses set B. */
export function code128Symbols(text: string) {
  if (!/^[\x20-\x7e]+$/.test(text)) throw new Error("Code 128 needs printable ASCII");
  const digitsAt = (i: number) => /^\d*/.exec(text.slice(i))![0].length;
  const symbols: number[] = [];
  let set: "B" | "C" | null = null;
  let i = 0;
  while (i < text.length) {
    const digits = digitsAt(i);
    const worthC = digits >= 4 || (digits === text.length && digits === 2);
    if (set !== "C" && worthC) {
      // An odd run starts with one digit in set B.
      if (digits % 2) {
        if (!set) symbols.push(START_B);
        symbols.push(text.charCodeAt(i++) - 32, TO_C);
      } else symbols.push(set ? TO_C : START_C);
      set = "C";
    } else if (set === "C" && digits < 2) {
      symbols.push(TO_B);
      set = "B";
    } else if (!set) {
      symbols.push(START_B);
      set = "B";
    }
    if (set === "C") {
      symbols.push(Number(text.slice(i, i + 2)));
      i += 2;
    } else symbols.push(text.charCodeAt(i++) - 32);
  }
  const check = symbols.reduce((sum, value, n) => sum + value * Math.max(n, 1), 0) % 103;
  return [...symbols, check, STOP];
}

/** Bars as [start, width] in modules, plus the full width without the quiet zones. */
export function code128Bars(text: string) {
  const bars: [number, number][] = [];
  let x = 0;
  for (const symbol of code128Symbols(text))
    for (const [n, width] of [...PATTERNS[symbol]].map(Number).entries()) {
      if (n % 2 === 0) bars.push([x, width]);
      x += width;
    }
  return { bars, width: x };
}
