import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { ChevronDown, Filter, Plus } from 'lucide-react';
import { useState } from 'react';
import { Delta } from '@/components/app/delta';
import { FunnelFlow } from '@/components/app/flow';
import { FunnelTable } from '@/components/app/funnel-table';
import { type Kpi, KpiStrip } from '@/components/app/kpi-strip';
import { PageHeader } from '@/components/app/page-header';
import { Panel, PanelEmpty, PanelSkeleton, QueryState } from '@/components/app/panel';
import { PeriodBars } from '@/components/app/period-bars';
import { StoppedPanel } from '@/components/app/stopped';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { change, label, num, pct } from '@/lib/format';
import { useEvents, useFunnel, useOverview, useSavedFunnels } from '@/lib/queries';
import type { Funnel, Overview, SavedFunnel } from '@/lib/types';
import { useApp, useDays } from '@/router';

const biggestDrop = (f: Funnel) =>
  f.dropoffs.reduce((a, b) => (b.users > a.users ? b : a), f.dropoffs[0]);

function kpis(o: Overview, f: Funnel | undefined): Kpi[] {
  const items: Kpi[] = [
    {
      label: 'Active users',
      value: o.users.value,
      delta: change(o.users.value, o.users.previous),
      note: 'Opened the app at least once',
    },
    {
      label: 'New users',
      value: o.new_users.value,
      delta: change(o.new_users.value, o.new_users.previous),
      note: `${pct((o.new_users.value / (o.users.value || 1)) * 100)} of active users`,
    },
    {
      label: 'Returning users',
      value: o.returning_users.value,
      delta: change(o.returning_users.value, o.returning_users.previous),
      note: 'Were here before and came back',
    },
  ];
  const first = f?.steps[0];
  const last = f?.steps.at(-1);
  const drop = f && biggestDrop(f);
  if (!f || !first?.users || !last || !drop) {
    return [
      ...items,
      {
        label: 'Sessions',
        value: o.sessions.value,
        delta: change(o.sessions.value, o.sessions.previous),
        note: `${(o.sessions.value / (o.users.value || 1)).toFixed(1)} per active user`,
      },
      {
        label: 'Events',
        value: o.events.value,
        delta: change(o.events.value, o.events.previous),
        note: `${(o.events.value / (o.sessions.value || 1)).toFixed(1)} per session`,
      },
    ];
  }
  const before = f.steps[drop.after_step - 1];
  const at = f.steps[drop.after_step];
  return [
    ...items,
    {
      label: `Reached ${last.event}`,
      value: last.users,
      of: `of ${num(first.users)}`,
      note: `${pct(last.pct_of_first, (last.pct_of_first ?? 0) < 10 ? 1 : 0)} of people who started`,
    },
    {
      label: `Stopped before ${at?.event}`,
      value: drop.users,
      of: `of ${num(before?.users ?? 0)}`,
      note: 'The biggest drop in the funnel',
      warn: true,
    },
  ];
}

export function OverviewPage() {
  const app = useApp() as string;
  const days = useDays();
  const overview = useOverview(app, days);
  const saved = useSavedFunnels(app);
  const search = useSearch({ from: '/apps/$app' });
  const chosen = saved.data?.find((f) => f.id === search.funnel) ?? saved.data?.[0];
  const funnel = useFunnel(app, {
    steps: chosen?.steps ?? [],
    days,
    window_hours: chosen?.window_hours ?? 24,
  });
  const o = overview.data;
  const [picked, setPicked] = useState<{ funnel: string; gap: number } | null>(null);
  const biggest = funnel.data?.dropoffs.length ? biggestDrop(funnel.data).after_step : 1;
  const gap = picked && picked.funnel === chosen?.id ? picked.gap : biggest;
  const loading = !o || saved.isPending || (chosen && funnel.isPending);

  return (
    <>
      <PageHeader
        title={app}
        description={
          <>
            Last {days} days against the {days} before
            <Dot />
            {o ? `${num(o.events.value)} events from ${num(o.users.value)} people` : '…'}
          </>
        }
      />
      <KpiStrip items={loading ? undefined : kpis(o, funnel.data)} />
      <div className="grid items-start gap-4 lg:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-8">
          {saved.isPending ? (
            <Panel>
              <PanelSkeleton rows={8} className="pt-5" />
            </Panel>
          ) : chosen ? (
            <FunnelPanel
              app={app}
              days={days}
              chosen={chosen}
              saved={saved.data ?? []}
              funnel={funnel}
              gap={gap}
              onGap={(g) => setPicked({ funnel: chosen.id, gap: g })}
            />
          ) : (
            <NoFunnel app={app} />
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-4">
          {chosen &&
            (funnel.data?.steps[0]?.users ? (
              <StoppedPanel app={app} funnel={funnel.data} gap={gap} />
            ) : funnel.isPending ? (
              <Panel title="Where they stopped">
                <PanelSkeleton rows={5} />
              </Panel>
            ) : null)}
          <TopEvents app={app} days={days} />
          <Panel
            title="Active users per day"
            action={
              o && (
                <span className="num text-muted-foreground text-sm">
                  {num(o.users.value)} now, {num(o.users.previous)} before
                </span>
              )
            }
          >
            <QueryState query={overview} skeleton={<PanelSkeleton rows={3} />}>
              {(d) => <PeriodBars data={d.series} compact />}
            </QueryState>
          </Panel>
        </div>
      </div>
    </>
  );
}

function Dot() {
  return <span className="mx-2 text-muted-foreground/50">•</span>;
}

function FunnelPanel({
  app,
  days,
  chosen,
  saved,
  funnel,
  gap,
  onGap,
}: {
  app: string;
  days: number;
  chosen: SavedFunnel;
  saved: SavedFunnel[];
  funnel: ReturnType<typeof useFunnel>;
  gap: number;
  onGap: (gap: number) => void;
}) {
  const navigate = useNavigate({ from: '/apps/$app' });
  const search = useSearch({ from: '/apps/$app' });
  const first = chosen.steps[0];
  const last = chosen.steps.at(-1);
  return (
    <>
      <Panel
        title={`From ${first} to ${last}`}
        description={
          funnel.data &&
          `${num(funnel.data.steps[0]?.users ?? 0)} people who did ${first} in the last ${days} days`
        }
        action={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="gap-1.5">
                <span className="text-muted-foreground">Funnel</span>
                {chosen.name}
                <ChevronDown className="size-4 text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-56">
              {saved.map((f) => (
                <DropdownMenuItem
                  key={f.id}
                  onSelect={() => navigate({ search: (s) => ({ ...s, funnel: f.id }) })}
                >
                  {f.name}
                  <span className="ml-auto text-muted-foreground text-xs">
                    {f.steps.length} steps
                  </span>
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link
                  to="/apps/$app/funnels"
                  params={{ app }}
                  search={{ days: search.days, steps: chosen.steps, window: chosen.window_hours }}
                >
                  <Filter className="size-4" />
                  Edit in Funnels
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
      >
        <QueryState
          query={funnel}
          skeleton={<PanelSkeleton rows={8} />}
          isEmpty={(f) => !f.steps[0]?.users}
          empty={
            <PanelEmpty
              title={`Nobody did ${first} in this period`}
              hint="Try a longer period or another funnel."
            />
          }
        >
          {(f) => (
            <FunnelFlow steps={f.steps} dropoffs={f.dropoffs} selected={gap} onSelect={onGap} />
          )}
        </QueryState>
      </Panel>
      <FunnelTable app={app} steps={chosen.steps} days={days} windowHours={chosen.window_hours} />
    </>
  );
}

function NoFunnel({ app }: { app: string }) {
  return (
    <Panel title="Where people stop">
      <PanelEmpty
        title="Pick the steps that matter"
        hint={
          <>
            Save a funnel, like onboarding to purchase, and this page shows how people move through
            it and where they leave.
            <Button asChild className="mt-4">
              <Link to="/apps/$app/funnels" params={{ app }} search={(s) => ({ days: s.days })}>
                <Plus className="size-4" />
                Build a funnel
              </Link>
            </Button>
          </>
        }
      />
    </Panel>
  );
}

function TopEvents({ app, days }: { app: string; days: number }) {
  const events = useEvents(app, days);
  return (
    <Panel
      title="What people do"
      action={
        <Link
          to="/apps/$app/events"
          params={{ app }}
          search={(s) => ({ days: s.days })}
          className="text-muted-foreground text-sm hover:text-foreground"
        >
          All events
        </Link>
      }
      flush
    >
      <QueryState
        query={events}
        isEmpty={(d) => d.length === 0}
        skeleton={<PanelSkeleton rows={6} className="px-5 pb-5" />}
        empty={<PanelEmpty title="No events yet" />}
      >
        {(rows) => (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground">
                <th className="px-5 pb-2 text-left font-normal">Event</th>
                <th className="px-2 pb-2 text-right font-normal">People</th>
                <th className="px-5 pb-2 text-right font-normal">vs before</th>
              </tr>
            </thead>
            <tbody className="divide-y border-t">
              {[...rows]
                .sort((a, b) => b.users - a.users)
                .slice(0, 7)
                .map((r) => (
                  <tr key={r.event}>
                    <td className="max-w-0 truncate px-5 py-2.5">
                      <Link
                        to="/apps/$app/events"
                        params={{ app }}
                        search={(s) => ({ days: s.days, event: r.event })}
                        className="hover:underline"
                      >
                        {label(r.event)}
                      </Link>
                    </td>
                    <td className="num px-2 py-2.5 text-right">{num(r.users)}</td>
                    <td className="px-5 py-2.5 text-right">
                      <Delta value={r.change_pct} className="text-sm" />
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </QueryState>
    </Panel>
  );
}
