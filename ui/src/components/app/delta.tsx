import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { pct } from '@/lib/format';
import { cn } from '@/lib/utils';

/** A percent change: green up, red down, grey when there is nothing to compare with. */
export function Delta({ value, className }: { value: number | null; className?: string }) {
  if (value === null)
    return <span className={cn('text-muted-foreground text-xs', className)}>new</span>;
  const Icon = value < 0 ? ArrowDownRight : ArrowUpRight;
  return (
    <span
      className={cn(
        'num inline-flex items-center gap-0.5 font-medium text-xs',
        value < 0 ? 'text-down' : value > 0 ? 'text-up' : 'text-muted-foreground',
        className,
      )}
    >
      {value !== 0 && <Icon className="size-3.5" />}
      {pct(Math.abs(value))}
    </span>
  );
}
