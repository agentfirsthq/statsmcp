import { useNavigate, useSearch } from '@tanstack/react-router';
import { EventSelect } from '@/components/app/event-select';
import { PageHeader } from '@/components/app/page-header';
import { Panel, PanelEmpty, PanelSkeleton, QueryState } from '@/components/app/panel';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { day, num, pct } from '@/lib/format';
import { useRetention } from '@/lib/queries';
import type { Cohort } from '@/lib/types';
import { useApp } from '@/router';

const PERIODS = { day: 14, week: 8 } as const;

const DAY = 86_400_000;

/** Whole periods since the cohort started; offsets beyond it have not happened yet. */
const ageOf = (c: Cohort, interval: 'day' | 'week') =>
  Math.floor(
    (Date.now() - Date.parse(`${c.cohort.slice(0, 10)}T00:00:00Z`)) /
      (interval === 'day' ? DAY : 7 * DAY),
  );

/** Average share kept at offset n, over cohorts old enough to have reached it. */
function averageAt(rows: Cohort[], n: number, interval: 'day' | 'week') {
  const reached = rows.filter((c) => ageOf(c, interval) >= n);
  const users = reached.reduce((s, c) => s + c.users, 0);
  const kept = reached.reduce((s, c) => s + (c.retained.find((r) => r.n === n)?.users ?? 0), 0);
  return users ? (kept / users) * 100 : null;
}

export function RetentionPage() {
  const app = useApp() as string;
  const search = useSearch({ from: '/apps/$app/retention' });
  const navigate = useNavigate({ from: '/apps/$app/retention' });
  const interval = search.interval ?? 'week';
  const periods = PERIODS[interval];
  const query = useRetention(app, {
    interval,
    periods,
    ...(search.start && { start_event: search.start }),
    ...(search.ret && { return_event: search.ret }),
  });
  const unit = interval === 'day' ? 'Day' : 'Week';
  const avg1 = query.data && averageAt(query.data, 1, interval);

  return (
    <>
      <PageHeader
        title="Retention"
        description={
          avg1 !== null && avg1 !== undefined
            ? `On average ${pct(avg1)} of new people come back the next ${interval}. Each row is the people who started in that ${interval}.`
            : 'Do people come back? Each row is the people who started in that period.'
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            <EventSelect
              app={app}
              value={search.start}
              anyLabel="Started: any event"
              onChange={(start) => navigate({ search: (s) => ({ ...s, start }), replace: true })}
            />
            <EventSelect
              app={app}
              value={search.ret}
              anyLabel="Came back: any event"
              onChange={(ret) => navigate({ search: (s) => ({ ...s, ret }), replace: true })}
            />
            <ToggleGroup
              type="single"
              size="sm"
              variant="outline"
              value={interval}
              onValueChange={(v) =>
                v &&
                navigate({
                  search: (s) => ({ ...s, interval: v === 'day' ? ('day' as const) : undefined }),
                  replace: true,
                })
              }
            >
              <ToggleGroupItem value="day" className="px-3">
                Daily
              </ToggleGroupItem>
              <ToggleGroupItem value="week" className="px-3">
                Weekly
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        }
      />
      <Panel>
        <QueryState
          query={query}
          skeleton={<PanelSkeleton rows={8} className="pt-4" />}
          isEmpty={(rows) => rows.length === 0}
          empty={
            <PanelEmpty
              title="No new people in this range"
              hint="Cohorts appear once people do the start event for the first time."
            />
          }
        >
          {(rows) => (
            <div className="-mx-5 overflow-x-auto px-5 pt-4">
              <table className="num w-full border-separate border-spacing-0.5 text-xs">
                <thead>
                  <tr className="text-muted-foreground">
                    <th className="pr-3 pb-1 text-left font-normal">Started</th>
                    <th className="pr-3 pb-1 text-right font-normal">People</th>
                    {Array.from({ length: periods }, (_, n) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: columns are offsets
                      <th key={n} className="min-w-12 pb-1 text-center font-normal">
                        {unit} {n}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.cohort}>
                      <td className="whitespace-nowrap pr-3 text-left">{day(c.cohort)}</td>
                      <td className="pr-3 text-right text-muted-foreground">{num(c.users)}</td>
                      {Array.from({ length: periods }, (_, n) => {
                        // Offsets past today have not happened yet; leave them blank, not 0%.
                        if (n > ageOf(c, interval))
                          // biome-ignore lint/suspicious/noArrayIndexKey: columns are offsets
                          return <td key={n} />;
                        const r = c.retained.find((x) => x.n === n);
                        const p = r?.pct ?? 0;
                        return (
                          <td
                            // biome-ignore lint/suspicious/noArrayIndexKey: columns are offsets
                            key={n}
                            title={`${num(r?.users ?? 0)} of ${num(c.users)}`}
                            className="h-8 rounded-sm text-center"
                            style={{
                              background: `color-mix(in oklch, var(--bar) ${Math.max(p, 3)}%, transparent)`,
                              color: p > 55 ? 'var(--background)' : undefined,
                            }}
                          >
                            {pct(p)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  <tr className="text-muted-foreground">
                    <td className="pt-2 pr-3 text-left">Average</td>
                    <td />
                    {Array.from({ length: periods }, (_, n) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: columns are offsets
                      <td key={n} className="pt-2 text-center">
                        {pct(averageAt(rows, n, interval))}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </QueryState>
      </Panel>
    </>
  );
}
