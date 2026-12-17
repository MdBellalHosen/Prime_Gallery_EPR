import { code128Bars } from "@/lib/code128";

/** A Code 128 barcode that fills its box. Always black on white, also in dark mode. */
export function Barcode({ text, className }: { text: string; className?: string }) {
  const { bars, width } = code128Bars(text);
  return (
    <svg viewBox={`0 0 ${width} 10`} preserveAspectRatio="none" shapeRendering="crispEdges" role="img" aria-label={text} className={className}>
      {bars.map(([x, w]) => (
        <rect key={x} x={x} y={0} width={w} height={10} fill="#000" />
      ))}
    </svg>
  );
}
