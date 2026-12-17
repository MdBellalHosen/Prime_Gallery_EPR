import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const variants = cva(
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-control border px-4 font-semibold no-underline transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      variant: {
        outline: "border-input hover:bg-surface-2",
        primary: "border-primary bg-primary text-on-primary hover:opacity-90",
        // Orange is only for the one main action of a screen (PRD 9.1).
        accent: "border-accent bg-accent text-on-accent hover:bg-accent-lid hover:border-accent-lid",
        danger: "border-danger text-danger hover:bg-surface-2",
        ghost: "border-transparent hover:bg-surface-2",
      },
      size: { default: "", large: "min-h-14 text-lg font-bold", icon: "w-11 px-0" },
    },
    defaultVariants: { variant: "outline", size: "default" },
  },
);

type Variants = VariantProps<typeof variants>;

/** Also for links that look like buttons. Later classes win over earlier ones. */
export function buttonVariants({ className, ...options }: Variants & { className?: string } = {}) {
  return cn(variants(options), className);
}

export type ButtonProps = ComponentProps<"button"> & Variants;

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={buttonVariants({ variant, size, className })} {...props} />;
}
