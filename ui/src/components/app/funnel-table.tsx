import { useState } from 'react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { num, pct, valueLabel } from '@/lib/format';
import { useFunnelBreakdown } from '@/lib/queries';
import type { FunnelGroup } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Panel, PanelEmpty, PanelSkeleton, QueryState } from './panel';

const BY = [
  { property: 'app_version', label: 'Version', column: 'Version' },
  { property: 'os', label: 'OS', column: 'OS' },
  { property: 'country', label: 'Country', column: 'Country' },
  { property: 'device', label: 'Device', column: 'Device' },
] as const;

const rate = (g: FunnelGroup) => {
  const a = g.users[0] ?? 0;
  return a ? ((g.users.at(-1) ?? 0) / a) * 100 : 0;
};

/** The funnel per group; amber marks groups that convert at under half the overall rate. */
export function FunnelTable({
  app,
  steps,
  days,
  windowHours,
  className,
}: {
  app: string;
  steps: string[];
  days: number;
  windowHours: number;
  className?: string;
}) {
  const [by, setBy] = useState<(typeof BY)[number]>(BY[0]);
  const groups = useFunnelBreakdown(app, {
    steps,
    days,
    window_hours: windowHours,
    property: by.property,
  });
  return (
    <Panel
      className={className}
      title={`By ${by.label.toLowerCase()}`}
      action={
        <Tabs
          value={by.property}
          onValueChange={(v) => setBy(BY.find((b) => b.property === v) ?? BY[0])}
        >
          <TabsList>
            {BY.map((b) => (
              <TabsTrigger key={b.property} value={b.property} className="px-3">
                {b.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      }
      flush
    >
      <QueryState
        query={groups}
        isEmpty={(d) => d.length === 0}
        skeleton={<PanelSkeleton rows={4} className="px-5 pb-5" />}
        empty={<PanelEmpty title="Nobody entered this funnel in the period" />}
      >
        {(rows) => <Table rows={rows} steps={steps} column={by.column} />}
      </QueryState>
    </Panel>
  );
}

function Table({ rows, steps, column }: { rows: FunnelGroup[]; steps: string[]; column: string }) {
  const total = steps.map((_, k) => rows.reduce((n, r) => n + (r.users[k] ?? 0), 0));
  const overall = rate({ value: null, users: total });
  const worst = rows.length > 1 ? rows.reduce((a, b) => (rate(b) < rate(a) ? b : a)) : null;
  const best = rows.length > 1 ? rows.reduce((a, b) => (rate(b) > rate(a) ? b : a)) : null;
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-y text-muted-foreground">
              <th className="px-5 py-2.5 text-left font-normal">{column}</th>
              {steps.map((s) => (
                <th key={s} className="max-w-40 truncate px-3 py-2.5 text-right font-normal">
                  {s}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => {
              const low = rate(r) < overall / 2;
              return (
                <tr key={valueLabel(r.value)}>
                  <td className="px-5 py-3 font-medium">{valueLabel(r.value)}</td>
                  {r.users.map((u, k) => {
                    const share = k ? (u / (r.users[0] || 1)) * 100 : null;
                    return (
                      <td key={steps[k]} className="num px-3 py-3 text-right">
                        {num(u)}
                        {share !== null && (
                          <span
                            className={cn(
                              'ml-2 inline-block w-12 text-muted-foreground',
                              low && k === steps.length - 1 && 'text-warn',
                            )}
                          >
                            {pct(share, share < 10 ? 1 : 0)}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t px-5 py-3 text-muted-foreground text-sm">
        {best && worst && best !== worst
          ? `${valueLabel(best.value)} turns ${pct(rate(best), 1)} of people into “${steps.at(-1)}”, ${valueLabel(worst.value)} ${pct(rate(worst), 1)}. Overall: ${pct(overall, 1)}.`
          : `${pct(overall, 1)} of people who started reached “${steps.at(-1)}”.`}{' '}
        Each person counts in the group they entered the funnel with.
      </p>
    </>
  );
}
