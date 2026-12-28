import { useRef, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface HorizontalScrollStripProps {
  children: ReactNode;
  scrollStep?: number;
  buttonHeightClass?: string;
  scrollContainerClassName?: string;
  leftLabel?: string;
  rightLabel?: string;
}

export function HorizontalScrollStrip({
  children,
  scrollStep = 240,
  buttonHeightClass = 'h-12',
  scrollContainerClassName = 'gap-1 pb-1',
  leftLabel = 'Scroll left',
  rightLabel = 'Scroll right',
}: HorizontalScrollStripProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  };

  const scrollBy = (delta: number) => {
    scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  return (
    <div className="relative flex items-center gap-1">
      <button
        type="button"
        onClick={() => scrollBy(-scrollStep)}
        className={`hidden ${buttonHeightClass} w-7 shrink-0 items-center justify-center rounded-md border border-neutral-800 bg-neutral-950 text-neutral-300 hover:bg-neutral-800 sm:flex`}
        aria-label={leftLabel}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>

      <div
        ref={scrollRef}
        onWheel={handleWheel}
        className={`no-scrollbar desktop-scrollbar flex flex-1 items-center overflow-x-auto ${scrollContainerClassName}`}
      >
        {children}
      </div>

      <button
        type="button"
        onClick={() => scrollBy(scrollStep)}
        className={`hidden ${buttonHeightClass} w-7 shrink-0 items-center justify-center rounded-md border border-neutral-800 bg-neutral-950 text-neutral-300 hover:bg-neutral-800 sm:flex`}
        aria-label={rightLabel}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
