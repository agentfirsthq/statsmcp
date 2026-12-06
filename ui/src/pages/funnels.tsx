import { useNavigate, useSearch } from '@tanstack/react-router';
import { Plus, Save, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { EventSelect } from '@/components/app/event-select';
import { FunnelFlow } from '@/components/app/flow';
import { FunnelTable } from '@/components/app/funnel-table';
import { PageHeader } from '@/components/app/page-header';
import { Panel, PanelEmpty, PanelSkeleton, QueryState } from '@/components/app/panel';
import { StoppedPanel } from '@/components/app/stopped';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { num, pct, share } from '@/lib/format';
import { useDeleteFunnel, useFunnel, useSavedFunnels, useSaveFunnel } from '@/lib/queries';
import type { Funnel } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useApp, useDays } from '@/router';

const WINDOWS = [
  { hours: 1, label: 'within 1 hour' },
  { hours: 24, label: 'within 1 day' },
  { hours: 24 * 7, label: 'within 7 days' },
  { hours: 24 * 30, label: 'within 30 days' },
];

export function FunnelsPage() {
  const app = useApp() as string;
  const days = useDays();
  const search = useSearch({ from: '/apps/$app/funnels' });
  const navigate = useNavigate({ from: '/apps/$app/funnels' });
  const saved = useSavedFunnels(app);

  // Without steps in the URL, open the newest saved funnel.
  const first = saved.data?.[0];
  useEffect(() => {
    if (!search.steps && first)
      navigate({
        search: (s) => ({ ...s, steps: first.steps, window: first.window_hours }),
        replace: true,
      });
  }, [search.steps, first, navigate]);

  const steps = search.steps ?? [];
  const window = search.window ?? 24;
  const set = (next: { steps?: string[]; window?: number }) =>
    navigate({ search: (s) => ({ ...s, ...next }), replace: true });
  const ready = steps.filter(Boolean);
  const funnel = useFunnel(app, { steps: ready, days, window_hours: window });

  return (
    <>
      <PageHeader
        title="Funnels"
        description={
          funnel.data
            ? headline(funnel.data)
            : 'Pick the steps people should go through and see where they stop.'
        }
      />
      <Panel>
        <div className="flex flex-col gap-4 pt-4">
          <SavedRow app={app} active={steps} onOpen={(s, w) => set({ steps: s, window: w })} />
          <div className="flex flex-wrap items-center gap-2">
            {steps.map((step, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a step is its position; the same event may repeat
              <div key={i} className="flex items-center gap-1">
                <span className="num grid size-6 place-items-center rounded-full bg-muted text-xs">
                  {i + 1}
                </span>
                <EventSelect
                  app={app}
                  value={step || undefined}
                  onChange={(e) => set({ steps: steps.map((s, k) => (k === i ? (e ?? '') : s)) })}
                />
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Remove step ${i + 1}`}
                  onClick={() => set({ steps: steps.filter((_, k) => k !== i) })}
                >
                  <X />
                </Button>
              </div>
            ))}
            {steps.length < 10 && (
              <Button size="sm" variant="outline" onClick={() => set({ steps: [...steps, ''] })}>
                <Plus /> Add step
              </Button>
            )}
            <Select value={String(window)} onValueChange={(v) => set({ window: Number(v) })}>
              <SelectTrigger size="sm" className="ml-auto">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WINDOWS.map((w) => (
                  <SelectItem key={w.hours} value={String(w.hours)}>
                    {w.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <SaveButton app={app} steps={ready} window={window} />
          </div>
        </div>
      </Panel>
      {ready.length < 2 ? (
        <Panel>
          {saved.isPending ? (
            <PanelSkeleton />
          ) : (
            <PanelEmpty
              title="Add at least two steps"
              hint="For example: onboarding started, signed up, purchase. A person counts for a step when they did it after the step before, within the time window."
            />
          )}
        </Panel>
      ) : (
        <QueryState
          query={funnel}
          skeleton={
            <Panel>
              <PanelSkeleton rows={8} />
            </Panel>
          }
        >
          {(f) => <FunnelResult app={app} funnel={f} steps={ready} days={days} window={window} />}
        </QueryState>
      )}
    </>
  );
}

function headline(f: Funnel) {
  const start = f.steps[0]?.users ?? 0;
  const end = f.steps.at(-1)?.users ?? 0;
  const worst = [...f.dropoffs].sort((a, b) => b.users - a.users)[0];
  const at = worst && f.steps[worst.after_step];
  return `${pct(share(end, start))} of ${num(start)} people made it to the end.${
    worst?.users && at
      ? ` The biggest loss is before “${at.event}”: ${num(worst.users)} people.`
      : ''
  }`;
}

function FunnelResult({
  app,
  funnel,
  steps,
  days,
  window,
}: {
  app: string;
  funnel: Funnel;
  steps: string[];
  days: number;
  window: number;
}) {
  const { dropoffs } = funnel;
  const biggest = useMemo(
    () => [...dropoffs].sort((a, b) => b.users - a.users)[0]?.after_step ?? 1,
    [dropoffs],
  );
  const [picked, setPicked] = useState<number | null>(null);
  const gap = picked !== null && picked < funnel.steps.length ? picked : biggest;
  if (!funnel.steps[0]?.users)
    return (
      <Panel>
        <PanelEmpty
          title="Nobody did the first step in this period"
          hint="Try a longer period or another first step."
        />
      </Panel>
    );

  return (
    <div className="grid items-start gap-4 lg:grid-cols-12">
      <div className="flex min-w-0 flex-col gap-4 lg:col-span-8">
        <Panel title="Conversion" description="Click an amber node to see where those people went">
          <FunnelFlow
            steps={funnel.steps}
            dropoffs={dropoffs}
            selected={gap}
            onSelect={setPicked}
          />
        </Panel>
        <FunnelTable app={app} steps={steps} days={days} windowHours={window} />
      </div>
      <div className="min-w-0 lg:col-span-4">
        <StoppedPanel app={app} funnel={funnel} gap={gap} samples />
      </div>
    </div>
  );
}

function SavedRow({
  app,
  active,
  onOpen,
}: {
  app: string;
  active: string[];
  onOpen: (steps: string[], window: number) => void;
}) {
  const saved = useSavedFunnels(app);
  const del = useDeleteFunnel(app);
  if (!saved.data?.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-muted-foreground text-xs">Saved</span>
      {saved.data.map((f) => {
        const on = f.steps.join('\n') === active.join('\n');
        return (
          <span
            key={f.id}
            className={cn(
              'inline-flex items-center rounded-md border text-xs',
              on && 'border-primary bg-primary text-primary-foreground',
            )}
          >
            <button
              type="button"
              className="px-2 py-1"
              onClick={() => onOpen(f.steps, f.window_hours)}
            >
              {f.name}
            </button>
            <button
              type="button"
              aria-label={`Delete ${f.name}`}
              className="py-1 pr-1.5 opacity-60 hover:opacity-100"
              onClick={() => del.mutate(f.id)}
            >
              <X className="size-3" />
            </button>
          </span>
        );
      })}
    </div>
  );
}

function SaveButton({ app, steps, window }: { app: string; steps: string[]; window: number }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const save = useSaveFunnel(app);
  return (
    <>
      <Button size="sm" disabled={steps.length < 2} onClick={() => setOpen(true)}>
        <Save /> Save
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate(
                { name: name.trim(), steps, window_hours: window },
                {
                  onSuccess: () => {
                    setOpen(false);
                    setName('');
                  },
                },
              );
            }}
          >
            <DialogHeader>
              <DialogTitle>Save funnel</DialogTitle>
            </DialogHeader>
            <Input
              autoFocus
              placeholder="Onboarding to purchase"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            {save.error && <p className="text-down text-xs">{save.error.message}</p>}
            <DialogFooter>
              <Button type="submit" disabled={!name.trim() || save.isPending}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
