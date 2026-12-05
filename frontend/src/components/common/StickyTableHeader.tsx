// frontend/src/components/common/StickyTableHeader.tsx
//
// A copy of a table's header row that stays at the top of the window while
// the table scrolls past. CSS alone cannot do this for a table inside a
// sideways-scrolling box: a sticky header sticks to that box, not the page.
// So the copy sits outside the box, takes the real header's column widths,
// and follows the box's horizontal scroll. The real header stays in the
// table for screen readers and tests; the copy is aria-hidden and shows only
// once the real one has scrolled under the sticky site header, just below
// which it pins (--site-header-height). While it shows, it publishes its
// height as --pinned-table-header-height, so keyboard focus is kept clear of it.
//
// Render it just before the scrolling box, with both inside one wrapper: the
// wrapper bounds how far the copy travels.

import { useEffect, useRef, useState, type RefObject } from 'react';

export type TableColumn = { key: string; label: string; title?: string };

type HeaderLayout = { widths: number[]; tableWidth: number; shown: boolean };

const sameLayout = (a: HeaderLayout, b: HeaderLayout): boolean =>
  a.shown === b.shown &&
  a.tableWidth === b.tableWidth &&
  a.widths.length === b.widths.length &&
  a.widths.every((width, index) => width === b.widths[index]);

type StickyTableHeaderProps = {
  columns: readonly TableColumn[];
  tableRef: RefObject<HTMLTableElement | null>;
  scrollRef: RefObject<HTMLDivElement | null>;
  /** The real table's classes, so cells pad and wrap the same way. */
  tableClassName: string;
};

export function StickyTableHeader({
  columns,
  tableRef,
  scrollRef,
  tableClassName,
}: StickyTableHeaderProps) {
  const pinRef = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<HeaderLayout>({ widths: [], tableWidth: 0, shown: false });
  const columnKeys = columns.map((column) => column.key).join('|');

  useEffect(() => {
    const table = tableRef.current;
    const scroller = scrollRef.current;
    if (!table || !scroller) return;
    let rafId: number | null = null;

    const followScroll = () => {
      if (copyRef.current) copyRef.current.scrollLeft = scroller.scrollLeft;
    };
    const measure = () => {
      rafId = null;
      const head = table.tHead;
      const row = head?.rows.item(0);
      if (!head || !row) return;
      const headRect = head.getBoundingClientRect();
      const tableRect = table.getBoundingClientRect();
      // Where the copy pins: just below the sticky site header.
      const pinTop = pinRef.current ? parseFloat(getComputedStyle(pinRef.current).top) || 0 : 0;
      const next: HeaderLayout = {
        widths: Array.from(row.cells, (cell) => cell.getBoundingClientRect().width),
        tableWidth: tableRect.width,
        // From the moment the real header slides under the pin line until little of the table is left.
        shown: headRect.top < pinTop && tableRect.bottom > pinTop + headRect.height * 2,
      };
      setLayout((current) => (sameLayout(current, next) ? current : next));
      followScroll();
    };
    const schedule = () => {
      if (typeof requestAnimationFrame !== 'function') {
        measure();
        return;
      }
      rafId ??= requestAnimationFrame(measure);
    };

    schedule();
    const resizeObserver =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    resizeObserver?.observe(table);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    scroller.addEventListener('scroll', followScroll, { passive: true });

    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      resizeObserver?.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      scroller.removeEventListener('scroll', followScroll);
    };
  }, [tableRef, scrollRef, columnKeys]);

  // While the copy shows, focus moves and anchor jumps clear it too (see index.css).
  useEffect(() => {
    const copy = copyRef.current;
    if (!layout.shown || !copy) return;
    const root = document.documentElement;
    root.style.setProperty('--pinned-table-header-height', `${copy.offsetHeight.toString()}px`);
    return () => {
      root.style.removeProperty('--pinned-table-header-height');
    };
  }, [layout]);

  return (
    // Zero height, so it takes no room; the copy hangs over the table's top rows.
    <div ref={pinRef} className="sticky top-(--site-header-height) z-20 h-0" aria-hidden="true">
      <div
        ref={copyRef}
        data-testid="sticky-table-header"
        className={`overflow-hidden shadow-md ${layout.shown ? '' : 'invisible'}`}
      >
        <table
          className={tableClassName}
          style={{ width: layout.tableWidth || undefined, tableLayout: 'fixed' }}
        >
          <thead className="bg-base-200">
            <tr>
              {columns.map((column, index) => (
                <th key={column.key} title={column.title} style={{ width: layout.widths[index] }}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
        </table>
      </div>
    </div>
  );
}
