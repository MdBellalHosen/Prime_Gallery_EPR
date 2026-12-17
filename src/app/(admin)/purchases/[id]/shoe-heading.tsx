import { ShoePicture, type ShoeShape } from "@/components/shoe-art";

type Props = { shoe: { name: string; number: string; photo: string | null; shape: ShoeShape; colours: { hex: string }[] } };

export function ShoeHeading({ shoe }: Props) {
  return (
    <div className="flex items-center gap-4">
      <ShoePicture photo={shoe.photo} shape={shoe.shape} hex={shoe.colours[0]?.hex ?? "#8a919e"} />
      <div>
        <h2 className="text-lg leading-tight font-bold">{shoe.name}</h2>
        <p className="text-muted tabular-nums">{shoe.number}</p>
      </div>
    </div>
  );
}
