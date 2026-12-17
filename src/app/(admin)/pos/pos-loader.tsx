"use client";

import dynamic from "next/dynamic";

/** The open bill is kept in this browser, so the counter is only drawn there. */
export const PosLoader = dynamic(() => import("./pos"), {
  ssr: false,
  loading: () => (
    <div aria-busy className="grid gap-4.5 lg:grid-cols-[minmax(0,1fr)_23.5rem]">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="h-40 animate-pulse rounded-card bg-surface" />
        ))}
      </div>
      <div className="h-96 animate-pulse rounded-card bg-surface" />
    </div>
  ),
});
