import type { ComponentProps } from "react";
import { TextField } from "@/components/ui/field";

export function MoneyField(props: ComponentProps<typeof TextField>) {
  return <TextField inputMode="decimal" autoComplete="off" {...props} className="text-lg font-semibold tabular-nums" />;
}
