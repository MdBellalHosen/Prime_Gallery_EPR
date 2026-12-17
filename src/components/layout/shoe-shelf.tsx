/** The Size Shelf as decoration. The working one comes with the POS. */
const SIZES = [
  { size: 39, stack: 2 },
  { size: 40, stack: 3 },
  { size: 41, stack: 3 },
  { size: 42, stack: 1 },
  { size: 43, stack: 3 },
  { size: 44, stack: 2 },
];

export function ShoeShelf() {
  return (
    <div aria-hidden className="w-full max-w-xl">
      <div className="flex items-end gap-2.5 px-1.5 sm:gap-3.5">
        {SIZES.map(({ size, stack }, i) => (
          <div key={size} className="flex-1 animate-settle" style={{ animationDelay: `${i * 40}ms` }}>
            {Array.from({ length: stack }, (_, level) => {
              const front = level === stack - 1;
              const picked = front && size === 42;
              return (
                <div key={level} style={{ marginInline: (stack - 1 - level) * 2 }}>
                  <div className={`-mx-[3px] h-2.5 rounded-t-[3px] ${picked ? "bg-accent-lid" : "bg-box-lid"}`} />
                  <div
                    className={`grid place-items-center ${front ? "h-20 sm:h-28" : "h-8"} ${picked ? "bg-accent text-on-accent" : "bg-box"}`}
                  >
                    {front && <span className="text-3xl font-bold [font-stretch:112%] sm:text-4xl">{size}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="h-2.5 rounded-b-box bg-shelf" />
    </div>
  );
}
