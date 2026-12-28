import type { ReactNode } from 'react';
import { ChevronDown, ChevronUp, SlidersHorizontal } from 'lucide-react';
import { HorizontalScrollStrip } from './HorizontalScrollStrip';

export interface LookStripCategory<C extends string> {
  id: C;
  label: string;
}

export interface LookStripItem {
  id: string;
  name: string;
  previewSrc: string | null;
  cssFilter?: string;
  badge?: string;
  isActive: boolean;
}

interface LookStripDrawerProps<C extends string> {
  expanded: boolean;
  onToggleExpanded: () => void;
  showCustomizeToggle: boolean;
  drawerContent?: ReactNode;
  headerSummary: ReactNode;
  categories: Array<LookStripCategory<C>>;
  selectedCategory: C;
  onSelectCategory: (category: C) => void;
  thumbnailUrl: string | null;
  noneSelected: boolean;
  noneAlt: string;
  nonePlaceholder: string;
  onSelectNone: () => void;
  items: LookStripItem[];
  onSelectItem: (id: string) => void;
  scrollLeftLabel: string;
  scrollRightLabel: string;
}

export function LookStripDrawer<C extends string>({
  expanded,
  onToggleExpanded,
  showCustomizeToggle,
  drawerContent,
  headerSummary,
  categories,
  selectedCategory,
  onSelectCategory,
  thumbnailUrl,
  noneSelected,
  noneAlt,
  nonePlaceholder,
  onSelectNone,
  items,
  onSelectItem,
  scrollLeftLabel,
  scrollRightLabel,
}: LookStripDrawerProps<C>) {
  return (
    <div className="flex flex-col gap-2 px-3 py-2.5">
      {expanded && drawerContent && (
        <div className="flex flex-col gap-2 rounded-lg border border-neutral-800/80 bg-neutral-950/90 px-3 py-2">
          {drawerContent}
        </div>
      )}

      <div className="flex h-[28px] items-center justify-between px-1">
        <span className="truncate text-[11px] text-neutral-400">{headerSummary}</span>

        {showCustomizeToggle && (
          <button
            type="button"
            onClick={onToggleExpanded}
            className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider transition-colors ${
              expanded
                ? 'border-neutral-200 bg-neutral-100 text-black'
                : 'border-neutral-800 bg-neutral-950 text-neutral-200 hover:border-neutral-600'
            }`}
            aria-expanded={expanded}
          >
            <SlidersHorizontal className="h-3 w-3" />
            <span>Customize</span>
            {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />}
          </button>
        )}
      </div>

      {categories.length > 0 && (
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-0.5 pb-0.5">
          {categories.map((cat) => {
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider transition-colors ${
                  isSelected
                    ? 'border-neutral-200 bg-neutral-100 text-black'
                    : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      )}

      <HorizontalScrollStrip
        scrollStep={260}
        buttonHeightClass="h-14"
        scrollContainerClassName="gap-2 pb-1.5"
        leftLabel={scrollLeftLabel}
        rightLabel={scrollRightLabel}
      >
        <button
          type="button"
          onClick={onSelectNone}
          className="flex w-[62px] shrink-0 flex-col items-center gap-1"
        >
          <div
            className={`relative h-[62px] w-[62px] overflow-hidden rounded-md border ${
              noneSelected ? 'border-neutral-100' : 'border-neutral-800'
            } bg-neutral-900`}
          >
            {thumbnailUrl ? (
              <img src={thumbnailUrl} alt={noneAlt} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[10px] text-neutral-500">
                {nonePlaceholder}
              </div>
            )}
          </div>
          <span
            className={`text-[10px] font-medium uppercase tracking-wider ${
              noneSelected ? 'text-neutral-100' : 'text-neutral-500'
            }`}
          >
            None
          </span>
        </button>

        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectItem(item.id)}
            className="flex w-[62px] shrink-0 flex-col items-center gap-1"
          >
            <div
              className={`relative h-[62px] w-[62px] overflow-hidden rounded-md border ${
                item.isActive ? 'border-neutral-100 ring-1 ring-neutral-100/40' : 'border-neutral-800'
              } bg-neutral-900`}
            >
              {item.previewSrc ? (
                <img
                  src={item.previewSrc}
                  alt={item.name}
                  style={item.cssFilter ? { filter: item.cssFilter } : undefined}
                  className="h-full w-full object-cover"
                  loading="lazy"
                />
              ) : null}
              {item.badge && (
                <span className="absolute right-0.5 top-0.5 rounded bg-black/75 px-1 text-[8px] font-semibold uppercase text-amber-300">
                  {item.badge}
                </span>
              )}
            </div>
            <span
              className={`w-full truncate text-center text-[10px] font-medium tracking-wide ${
                item.isActive ? 'text-neutral-100' : 'text-neutral-400'
              }`}
            >
              {item.name}
            </span>
          </button>
        ))}
      </HorizontalScrollStrip>
    </div>
  );
}
