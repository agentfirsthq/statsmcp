import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart';
import { day, num } from '@/lib/format';

const config = {
  users: { label: 'This period', color: 'var(--bar)' },
  previous: { label: 'Previous period', color: 'var(--bar-prev)' },
} satisfies ChartConfig;

type Point = { day: string; users: number; previous: number };

/**
 * Daily values for this period in dark bars, the same day of the previous period in light ones.
 * `compact` drops the axes for a side panel, with the range written under it.
 */
export function PeriodBars({ data, compact }: { data: Point[]; compact?: boolean }) {
  const chart = (
    <ChartContainer
      config={config}
      className={compact ? 'aspect-auto h-24 w-full' : 'aspect-auto h-64 w-full'}
    >
      <BarChart data={data} barGap={compact ? -4 : 1} barCategoryGap={data.length > 40 ? 1 : '20%'}>
        {!compact && <CartesianGrid vertical={false} />}
        <XAxis
          dataKey="day"
          hide={compact}
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={24}
          tickFormatter={day}
        />
        <YAxis
          hide={compact}
          tickLine={false}
          axisLine={false}
          width={36}
          allowDecimals={false}
          tickFormatter={num}
        />
        <ChartTooltip
          cursor={false}
          content={<ChartTooltipContent labelFormatter={(v) => day(String(v))} />}
        />
        <Bar dataKey="previous" fill="var(--color-previous)" radius={[2, 2, 0, 0]} />
        <Bar dataKey="users" fill="var(--color-users)" radius={[2, 2, 0, 0]} />
      </BarChart>
    </ChartContainer>
  );
  if (!compact) return chart;
  return (
    <div>
      {chart}
      <div className="mt-1.5 flex justify-between text-muted-foreground text-sm">
        <span>{data.length} days ago</span>
        <span>Today</span>
      </div>
      <Legend className="mt-3" />
    </div>
  );
}

export function Legend({ className }: { className?: string }) {
  return (
    <div className={`flex items-center gap-4 text-muted-foreground text-sm ${className ?? ''}`}>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2.5 rounded-sm bg-bar" /> This period
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2.5 rounded-sm bg-bar-prev" /> Previous
      </span>
    </div>
  );
}
