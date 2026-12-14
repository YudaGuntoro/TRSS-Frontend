"use client";

import { ReactNode, useEffect, useRef, useState } from "react";

type ExpandableParameterGridProps = {
  children: ReactNode[];
  minColWidth?: number;
  rows?: number;
  gridClassName?: string;
};

/**
 * Responsive parameter card grid that collapses items beyond the visible row limit
 * with a "Show more" / "Show less" toggle.
 */
export default function ExpandableParameterGrid({
  children,
  minColWidth = 180,
  rows = 2,
  gridClassName = "grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-3",
}: ExpandableParameterGridProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(1);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;

    const observer = new ResizeObserver(([entry]) => {
      const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
      setColumns(
        Math.max(1, Math.floor((entry.contentRect.width + gap) / (minColWidth + gap)))
      );
    });
    observer.observe(grid);
    return () => observer.disconnect();
  }, [minColWidth]);

  const limit = columns * rows;
  const visibleCount = expanded ? children.length : Math.min(limit, children.length);

  return (
    <>
      <div ref={gridRef} className={gridClassName}>
        {children.slice(0, visibleCount)}
      </div>
      {children.length > limit && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-3 dark:border-gray-800">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Showing {visibleCount} of {children.length} parameters
          </p>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((current) => !current)}
            className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-brand-600 hover:bg-brand-50 dark:border-gray-700 dark:bg-gray-900 dark:text-brand-400 dark:hover:bg-gray-800"
          >
            {expanded ? "Show less" : "Show more"}
          </button>
        </div>
      )}
    </>
  );
}
