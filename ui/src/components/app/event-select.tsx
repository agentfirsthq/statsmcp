import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { num } from '@/lib/format';
import { useEvents } from '@/lib/queries';
import { cn } from '@/lib/utils';

const ANY = '__any__';

/** Picks one of the app's events (last 90 days); `anyLabel` adds an option meaning "no filter". */
export function EventSelect({
  app,
  value,
  onChange,
  placeholder = 'Pick an event',
  anyLabel,
  className,
}: {
  app: string;
  value: string | undefined;
  onChange: (event: string | undefined) => void;
  placeholder?: string;
  anyLabel?: string;
  className?: string;
}) {
  const events = useEvents(app, 90);
  const names = events.data?.map((e) => e.event) ?? [];
  if (value && !names.includes(value)) names.unshift(value);
  return (
    <Select
      value={value ?? (anyLabel ? ANY : '')}
      onValueChange={(v) => onChange(v === ANY ? undefined : v)}
    >
      <SelectTrigger size="sm" className={cn('min-w-40', className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {anyLabel && <SelectItem value={ANY}>{anyLabel}</SelectItem>}
        {names.map((n) => {
          const count = events.data?.find((e) => e.event === n)?.users;
          return (
            <SelectItem key={n} value={n}>
              {n}
              {count !== undefined && (
                <span className="num ml-auto pl-3 text-muted-foreground text-xs">{num(count)}</span>
              )}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}
