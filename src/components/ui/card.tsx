import type { ReactNode } from "react";

export function Card({ title, intro, children }: { title?: ReactNode; intro?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-card bg-surface p-5 sm:p-6">
      {title && (
        <div>
          <h2 className="text-xl leading-tight font-bold">{title}</h2>
          {intro && <p className="text-muted">{intro}</p>}
        </div>
      )}
      {children}
    </section>
  );
}
