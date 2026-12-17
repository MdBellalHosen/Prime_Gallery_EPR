/** Drawn shoes for articles without a photo, in the colour of the shoe. */
const SHAPES = {
  derby: {
    upper: "M22 40C24 34 30 32 38 33C48 36 58 36 68 32L80 28C92 40 108 52 128 58C150 62 172 64 180 76C182 82 181 86 178 88L24 88C20 74 20 56 22 40Z",
    sole: "M20 86H182C186 90 183 95 176 95H84L74 92L72 101H22Z",
    shade: "M128 58C150 62 172 64 180 76C182 82 181 86 178 88H142C140 76 136 66 128 58Z",
    lines: "M68 33C73 50 80 68 94 87M82 42l11-8M91 49l11-8M100 55l11-7",
  },
  loafer: {
    upper: "M24 48C28 41 36 41 44 45C60 53 78 50 92 43C104 44 116 54 134 60C158 64 176 68 182 80L180 88H24C21 74 21 60 24 48Z",
    sole: "M20 86H183C187 90 184 95 177 95H84L74 92L72 100H22Z",
    shade: "M92 43C100 44 110 51 120 55L112 88H88C93 72 95 58 92 43Z",
    lines: "M99 66h12M134 60C130 70 128 79 130 87",
  },
  sneaker: {
    upper: "M24 34C30 28 38 30 44 36C54 40 64 36 74 28L84 25C96 40 112 52 134 58C158 62 178 68 182 80V84H22C18 66 20 48 24 34Z",
    sole: "M18 80H184C190 84 188 99 178 99H28C18 99 15 88 18 80Z",
    shade: "M24 34C30 28 38 30 44 36L50 82H22C18 66 20 48 24 34Z",
    lines: "M84 42l12-9M94 50l12-9M104 57l12-8M140 60C136 68 136 75 140 81",
  },
  heel: {
    upper: "M30 20C35 18 41 23 45 31C55 52 75 66 101 70C113 65 126 63 140 69C162 76 180 82 186 90L181 95H122C84 92 50 74 34 50C29 40 27 28 30 20Z",
    sole: "M32 46C37 57 45 65 54 70L43 101H37ZM116 93H184C184 98 180 99 176 99H124Z",
    shade: "M140 69C162 76 180 82 186 90L181 95H150C146 86 143 78 140 69Z",
    lines: "M101 70C108 78 116 86 126 92",
  },
  boot: {
    upper: "M34 10H82C84 26 84 38 90 47C106 56 130 58 152 62C174 66 184 72 186 86V88H28C26 60 32 36 34 10Z",
    sole: "M24 86H188C191 91 188 96 181 96H88L78 93L76 103H26Z",
    shade: "M62 10H82C84 26 84 38 90 47C82 54 74 56 66 54C60 42 60 26 62 10Z",
    lines: "M66 54C74 56 82 54 90 47",
  },
  sandal: {
    upper:
      "M108 86C112 62 132 50 154 55C168 61 176 72 178 86H156C152 76 144 72 138 74C132 77 130 81 130 86ZM36 84C38 62 58 54 76 58L92 84H76C70 72 58 70 54 84Z",
    sole: "M18 84C60 79 120 85 186 82C192 88 188 98 177 98H30C18 98 14 90 18 84Z",
    shade: "M108 86C112 62 132 50 154 55L150 66C138 64 126 70 124 86Z",
    lines: "M16 91H188",
  },
} as const;

export type ShoeShape = keyof typeof SHAPES;

const WORDS: [RegExp, ShoeShape][] = [
  [/sneaker|sport|school/i, "sneaker"],
  [/sandal|slipper/i, "sandal"],
  [/heel|pump|bridal|party/i, "heel"],
  [/boot/i, "boot"],
  [/loafer|flat|nagra|casual|baby/i, "loafer"],
];

export function shapeFor(category: string | null | undefined): ShoeShape {
  return WORDS.find(([words]) => category && words.test(category))?.[1] ?? "derby";
}

export function ShoeArt({ shape, hex }: { shape: ShoeShape; hex: string }) {
  const s = SHAPES[shape];
  const light = parseInt(hex.slice(1, 3), 16) * 0.3 + parseInt(hex.slice(3, 5), 16) * 0.59 + parseInt(hex.slice(5, 7), 16) * 0.11 > 170;
  const edge = "rgb(18 24 38 / 0.35)";
  return (
    <svg viewBox="10 4 184 102" aria-hidden className="block w-full">
      <path d={s.sole} fill={shape === "sneaker" ? "#ffffff" : hex} stroke={edge} />
      {shape !== "sneaker" && <path d={s.sole} fill="#000" opacity={0.45} />}
      <path d={s.upper} fill={hex} stroke={edge} />
      <path d={s.shade} fill="#000" opacity={0.16} />
      <path d={s.lines} fill="none" stroke={light ? "#8a94a8" : "rgb(255 255 255 / 0.55)"} strokeWidth={2.4} strokeLinecap="round" />
    </svg>
  );
}

/** The first photo, or the drawn shoe. */
export function ShoePicture({ photo, shape, hex, className = "w-23" }: { photo: string | null; shape: ShoeShape; hex: string; className?: string }) {
  return (
    <span className={`grid aspect-[92/58] shrink-0 place-items-center overflow-hidden rounded-control bg-stage ${className}`}>
      {photo ? (
        // Served by our own route after a login check, already resized.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/photos/${photo}-small.webp`} alt="" className="size-full object-cover" loading="lazy" />
      ) : (
        <span className="w-[84%]">
          <ShoeArt shape={shape} hex={hex} />
        </span>
      )}
    </span>
  );
}

export function Swatch({ hex, name }: { hex: string; name?: string }) {
  return (
    <span
      role={name ? "img" : undefined}
      aria-label={name}
      aria-hidden={!name}
      title={name}
      className="inline-block size-5.5 shrink-0 rounded-full border border-input"
      style={{ background: hex }}
    />
  );
}
