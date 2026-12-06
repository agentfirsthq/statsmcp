import type { UseQueryResult } from '@tanstack/react-query';
import { AlertCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/** A card with a title row. `flush` drops the body padding, for tables that run edge to edge. */
export function Panel({
  title,
  description,
  action,
  className,
  flush,
  children,
}: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={cn('flex min-w-0 flex-col rounded-xl border bg-card', className)}>
      {(title || action) && (
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 pt-4 pb-3">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
            {title && <h2 className="font-medium text-base">{title}</h2>}
            {description && <p className="text-muted-foreground text-sm">{description}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={cn('flex min-h-0 flex-1 flex-col', !flush && 'px-5 pb-5')}>{children}</div>
    </section>
  );
}

export function PanelEmpty({ title, hint }: { title: string; hint?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-1 px-5 py-10 text-center">
      <p className="font-medium text-sm">{title}</p>
      {hint && <p className="max-w-sm text-muted-foreground text-sm">{hint}</p>}
    </div>
  );
}

export function PanelError({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-5 py-10 text-center">
      <AlertCircle className="size-4 text-down" />
      <p className="font-medium text-sm">Could not load this</p>
      <p className="max-w-sm text-muted-foreground text-sm">{error.message}</p>
      <Button size="sm" variant="outline" onClick={retry}>
        Try again
      </Button>
    </div>
  );
}

export function PanelSkeleton({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-2.5 py-1', className)} aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity
        <Skeleton key={i} className="h-5" style={{ width: `${92 - ((i * 17) % 40)}%` }} />
      ))}
    </div>
  );
}

/**
 * Loading, error and empty states for one query, so every panel shows them the same way. While a
 * new period loads, the previous data stays on screen, dimmed.
 */
export function QueryState<T>({
  query,
  isEmpty,
  empty,
  skeleton,
  children,
}: {
  query: UseQueryResult<T>;
  isEmpty?: (data: T) => boolean;
  empty?: ReactNode;
  skeleton?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (query.isPending) return skeleton ?? <PanelSkeleton />;
  if (query.isError) return <PanelError error={query.error} retry={() => query.refetch()} />;
  if (isEmpty?.(query.data)) return empty ?? <PanelEmpty title="Nothing here yet" />;
  return (
    <div
      className={cn(
        'flex min-h-0 flex-1 flex-col transition-opacity',
        query.isPlaceholderData && 'opacity-50',
      )}
    >
      {children(query.data)}
    </div>
  );
}
