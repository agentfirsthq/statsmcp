import { useLayoutEffect, useRef, useState } from 'react';
import { num, pct } from '@/lib/format';
import type { Dropoff, FunnelStep } from '@/lib/types';
import { cn } from '@/lib/utils';

const H = 240; // height of the first step
const GAP = 64; // room under the steps where the stopped bands land
const NODE = 5;
const RIGHT = 150; // room right of the last column for its labels
const LABELS = 64;

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e?.contentRect.width ?? 0));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

const digits = (p: number | null) => (p !== null && p < 10 ? 1 : 0);

/**
 * A funnel drawn as a flow: who continues runs flat along the top, who stops bends down into an amber
 * node under the next step. Clicking a stopped node picks that gap.
 */
export function FunnelFlow({
  steps,
  dropoffs,
  selected,
  onSelect,
}: {
  steps: FunnelStep[];
  dropoffs: Dropoff[];
  selected: number;
  onSelect: (afterStep: number) => void;
}) {
  const [ref, width] = useWidth();
  const first = steps[0]?.users ?? 0;
  const n = steps.length;
  const span = Math.max(width - RIGHT, 1);
  const x = (i: number) => (n > 1 ? (i * span) / (n - 1) : 0);
  const h = (users: number) => (first ? Math.max((users / first) * H, users ? 2 : 0) : 0);
  const bottom = H + GAP;

  // note: below 600px the flow scrolls sideways instead of squeezing labels into each other
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <div
        ref={ref}
        className="relative w-full min-w-[600px]"
        style={{ height: LABELS + bottom + 8 }}
      >
        {steps.map((s, i) => (
          <div
            key={s.step}
            className="absolute top-0 min-w-0 pr-3"
            style={{ left: x(i), width: i === n - 1 ? RIGHT : span / (n - 1) }}
          >
            <div className="truncate text-muted-foreground text-sm" title={s.event}>
              {s.event}
            </div>
            <div className="num mt-0.5 flex items-baseline gap-1.5">
              <span className="font-medium text-2xl tracking-tight">{num(s.users)}</span>
              <span className="text-muted-foreground text-sm">
                {pct(s.pct_of_first, digits(s.pct_of_first))}
              </span>
            </div>
          </div>
        ))}
        {width > 0 && (
          <svg
            className="absolute left-0"
            style={{ top: LABELS }}
            width={width}
            height={bottom + 8}
            role="img"
            aria-label="Funnel flow"
          >
            {steps.slice(1).map((s, k) => {
              const i = k + 1;
              const x0 = x(k) + NODE;
              const x1 = x(i);
              const xm = (x0 + x1) / 2;
              const kept = h(s.users);
              const was = h(steps[k]?.users ?? 0);
              const d = was - kept;
              const active = selected === i;
              const last = i === n - 1;
              return (
                <g key={s.step}>
                  <rect
                    x={x0}
                    y={0}
                    width={x1 - x0}
                    height={kept}
                    className={last ? 'fill-up-soft/60' : 'fill-muted'}
                  />
                  {d > 0 && (
                    // biome-ignore lint/a11y/noStaticElementInteractions: the labelled button below is the keyboard path
                    <path
                      d={`M${x0},${kept} C${xm},${kept} ${xm},${bottom - d} ${x1},${bottom - d}
                        L${x1},${bottom} C${xm},${bottom} ${xm},${was} ${x0},${was} Z`}
                      className={cn(
                        'cursor-pointer transition-colors',
                        active ? 'fill-warn/25' : 'fill-warn-soft hover:fill-warn/15',
                      )}
                      onClick={() => onSelect(i)}
                    />
                  )}
                </g>
              );
            })}
            {steps.map((s, i) => (
              <rect
                key={s.step}
                x={x(i)}
                y={0}
                width={NODE}
                height={h(s.users)}
                rx={1.5}
                className={i === n - 1 ? 'fill-up' : 'fill-bar'}
              />
            ))}
            {steps.slice(1).map((s, k) => {
              const d = h(steps[k]?.users ?? 0) - h(s.users);
              if (d <= 0) return null;
              return (
                <rect
                  key={s.step}
                  x={x(k + 1)}
                  y={bottom - d}
                  width={NODE}
                  height={d}
                  rx={1.5}
                  className={cn('fill-warn', selected !== k + 1 && 'opacity-50')}
                />
              );
            })}
          </svg>
        )}
        {width > 0 &&
          steps.slice(1).map((s, k) => {
            const i = k + 1;
            const drop = dropoffs.find((x) => x.after_step === i);
            if (!drop?.users) return null;
            const d = h(steps[k]?.users ?? 0) - h(s.users);
            const prev = steps[k]?.users ?? 0;
            return (
              <button
                key={s.step}
                type="button"
                onClick={() => onSelect(i)}
                className={cn(
                  'absolute rounded-md px-1.5 py-0.5 text-left text-sm leading-snug transition-colors hover:bg-warn-soft',
                  selected === i && 'bg-warn-soft',
                )}
                style={{ left: x(i) + NODE + 6, top: LABELS + bottom - Math.max(d, 40) }}
              >
                <span className="num block font-medium text-warn">{num(drop.users)} stopped</span>
                <span className="num block text-muted-foreground">
                  {pct(prev ? (drop.users / prev) * 100 : null)} of {num(prev)}
                </span>
              </button>
            );
          })}
      </div>
    </div>
  );
}
