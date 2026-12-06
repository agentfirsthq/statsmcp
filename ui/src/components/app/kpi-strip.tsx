import type { ReactNode } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { num } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Delta } from './delta';

export type Kpi = {
  label: string;
  value: number;
  /** Percent change against the previous period; leave out where there is none. */
  delta?: number | null;
  /** Shown after the number, like "of 490". */
  of?: ReactNode;
  note: ReactNode;
  warn?: boolean;
};

/** One row of headline numbers; `warn` marks the one that needs attention. */
export function KpiStrip({ items, count = 5 }: { items: Kpi[] | undefined; count?: number }) {
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-xl border bg-card sm:grid-cols-3 lg:grid-cols-5">
      {(items ?? Array.from({ length: count }, () => undefined)).map((k, i) => (
        <div
          key={k?.label ?? i}
          className="flex min-w-0 flex-col gap-1.5 border-r border-b px-5 py-4 last:border-r-0 lg:border-b-0"
        >
          {k ? (
            <>
              <span className="truncate text-muted-foreground text-sm">{k.label}</span>
              <div className="flex items-baseline gap-2">
                <span
                  className={cn('num font-medium text-3xl tracking-tight', k.warn && 'text-warn')}
                >
                  {num(k.value)}
                </span>
                {k.of && <span className="num text-muted-foreground text-sm">{k.of}</span>}
                {k.delta !== undefined && <Delta value={k.delta} className="text-sm" />}
              </div>
              <p className="text-muted-foreground text-sm leading-snug">{k.note}</p>
            </>
          ) : (
            <>
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-4 w-full" />
            </>
          )}
        </div>
      ))}
    </div>
  );
}
