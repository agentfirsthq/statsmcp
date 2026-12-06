import type { ReactNode } from 'react';
import { num } from '@/lib/format';
import { cn } from '@/lib/utils';

export type BarItem = { key: string; label: ReactNode; value: number };

/**
 * Ranked rows: label, a thin bar on a fixed track, the count. `highlightTop` paints the largest in
 * amber, for lists where the top row is the problem (where people stopped). `numbered` adds ranks.
 */
export function BarList({
  items,
  highlightTop,
  numbered,
  onSelect,
}: {
  items: BarItem[];
  highlightTop?: boolean;
  numbered?: boolean;
  onSelect?: (key: string) => void;
}) {
  const max = Math.max(...items.map((i) => i.value), 1);
  const top = highlightTop ? items.reduce((a, b) => (b.value > a.value ? b : a), items[0]) : null;
  return (
    <ul className="flex flex-col">
      {items.map((item, i) => {
        const hot = item === top;
        const Row = onSelect ? 'button' : 'div';
        return (
          <li key={item.key}>
            <Row
              {...(onSelect && { type: 'button' as const, onClick: () => onSelect(item.key) })}
              className={cn(
                'flex w-full items-center gap-3 rounded-md py-1.5 text-left text-sm',
                onSelect && '-mx-2 w-[calc(100%+1rem)] px-2 hover:bg-accent',
              )}
            >
              {numbered && <span className="num w-4 shrink-0 text-muted-foreground">{i + 1}</span>}
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              <span aria-hidden className="h-1.5 w-[32%] shrink-0 rounded-full bg-muted">
                <span
                  className={cn('block h-full rounded-full', hot ? 'bg-warn' : 'bg-chart-4')}
                  style={{ width: `${Math.max((item.value / max) * 100, 2)}%` }}
                />
              </span>
              <span className="num w-12 shrink-0 text-right">{num(item.value)}</span>
            </Row>
          </li>
        );
      })}
    </ul>
  );
}
