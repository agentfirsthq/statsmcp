import { useMatches, useNavigate } from '@tanstack/react-router';
import { CalendarDays, ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { type Period, useApp, useDays } from '@/router';

/** Pages that read ?days; the others have no period to pick. */
const NO_PERIOD = ['/apps', '/apps/$app/users/$userId', '/apps/$app/retention'];

export function PageHeader({
  title,
  description,
  action,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  const page = useMatches().at(-1)?.routeId ?? '';
  const hasPeriod = useApp() && !NO_PERIOD.includes(page);
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-medium text-[1.75rem] leading-tight tracking-tight">{title}</h1>
        {description && <p className="mt-1.5 max-w-3xl text-muted-foreground">{description}</p>}
      </div>
      <div className="flex items-center gap-2">
        {action}
        {hasPeriod && <PeriodSelect />}
      </div>
    </div>
  );
}

const PERIODS: Period[] = [7, 30, 90];

function PeriodSelect() {
  const days = useDays();
  const navigate = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-10 gap-2 px-3.5 text-[0.9375rem]">
          <CalendarDays className="size-4 text-muted-foreground" />
          Last {days} days
          <ChevronDown className="size-4 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={String(days)}
          onValueChange={(v) =>
            navigate({
              to: '.',
              search: (s) => ({ ...s, days: Number(v) === 30 ? undefined : (Number(v) as Period) }),
            })
          }
        >
          {PERIODS.map((p) => (
            <DropdownMenuRadioItem key={p} value={String(p)}>
              Last {p} days
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
