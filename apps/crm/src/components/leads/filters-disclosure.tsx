"use client";

import { type ReactNode, useEffect, useRef } from "react";

// The filter column: closed on phones (the list comes first), opened on wide screens after
// hydration unless the side panel is using the room. Without JavaScript it simply stays closed
// and opens with its summary.
export function FiltersDisclosure({
  openOnDesktop,
  activeCount,
  children,
}: {
  openOnDesktop: boolean;
  activeCount: number;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    // Client navigation keeps this element, so the panel opening must also close it.
    if (ref.current && window.matchMedia("(min-width: 1024px)").matches) {
      ref.current.open = openOnDesktop;
    }
  }, [openOnDesktop]);
  return (
    <details ref={ref} className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
      <summary className="min-h-9 cursor-pointer py-2 text-sm font-semibold">
        Filtros{activeCount > 0 ? ` (${activeCount} activos)` : ""}
      </summary>
      <div className="mt-4">{children}</div>
    </details>
  );
}
