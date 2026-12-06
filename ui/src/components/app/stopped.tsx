import { Link } from '@tanstack/react-router';
import { BarList } from '@/components/app/bar-list';
import { Panel, PanelEmpty } from '@/components/app/panel';
import { num, pct, share } from '@/lib/format';
import type { Funnel } from '@/lib/types';

/** The last thing people did before leaving the funnel at gap `gap` (the step they never reached). */
export function StoppedPanel({
  app,
  funnel,
  gap,
  samples,
}: {
  app: string;
  funnel: Funnel;
  gap: number;
  samples?: boolean;
}) {
  const drop = funnel.dropoffs.find((d) => d.after_step === gap);
  const before = funnel.steps[gap - 1];
  const at = funnel.steps[gap];
  const top = drop?.last_action.reduce((a, b) => (b.users > a.users ? b : a), drop.last_action[0]);
  return (
    <Panel
      title={drop ? `Where the ${num(drop.users)} stopped` : 'Where they stopped'}
      description="Last screen seen"
    >
      {!drop?.users ? (
        <PanelEmpty title="Nobody stopped here" />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-muted-foreground text-sm">
            Did {before?.event} but not {at?.event}
          </p>
          <BarList
            numbered
            highlightTop
            items={drop.last_action.map((a) => ({
              key: a.action ?? '',
              label: a.action ?? 'Nothing after this step',
              value: a.users,
            }))}
          />
          {top && (
            <p className="border-t pt-3 text-sm">
              <span className="num font-medium">{num(top.users)}</span> of {num(drop.users)} left at{' '}
              <span className="font-medium">{top.action ?? 'this step'}</span>,{' '}
              <span className="num text-warn">{pct(share(top.users, drop.users))}</span>
            </p>
          )}
          {samples && drop.sample_users.length > 0 && (
            <div>
              <p className="mb-2 text-muted-foreground text-sm">Some of them</p>
              <div className="flex flex-wrap gap-1.5">
                {drop.sample_users.slice(0, 12).map((id) => (
                  <Link
                    key={id}
                    to="/apps/$app/users/$userId"
                    params={{ app, userId: id }}
                    className="max-w-40 truncate rounded-md border px-2 py-0.5 font-mono text-xs hover:bg-accent"
                  >
                    {id}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
