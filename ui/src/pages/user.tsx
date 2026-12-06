import { Link, useParams } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { Panel, PanelError, PanelSkeleton } from '@/components/app/panel';
import { Badge } from '@/components/ui/badge';
import { ago, dateTime, day, label, num, time } from '@/lib/format';
import { useUser } from '@/lib/queries';
import type { UserEvent, UserRow } from '@/lib/types';

type Session = { key: string; events: UserEvent[] };

/** Events grouped by day, then by session, newest first, as they come from the API. */
function group(events: UserEvent[]) {
  const days: { day: string; sessions: Session[] }[] = [];
  for (const e of events) {
    const d = e.ts.slice(0, 10);
    if (days.at(-1)?.day !== d) days.push({ day: d, sessions: [] });
    const sessions = days.at(-1)?.sessions ?? [];
    const sid = e.session_id ?? 'none';
    // A session can resume after another one, so the key carries its first event too.
    if (!sessions.at(-1)?.key.startsWith(`${sid}:`))
      sessions.push({ key: `${sid}:${e.uuid}`, events: [] });
    sessions.at(-1)?.events.push(e);
  }
  return days;
}

export function UserPage() {
  const { app, userId } = useParams({ from: '/apps/$app/users/$userId' });
  const user = useUser(app, userId);
  return (
    <>
      <Link
        to="/apps/$app/users"
        params={{ app }}
        search={(s) => ({ days: s.days })}
        className="-mb-3 inline-flex w-fit items-center gap-1 text-muted-foreground text-xs hover:text-foreground"
      >
        <ArrowLeft className="size-3" /> Users
      </Link>
      <PageHeader
        title={<span className="break-all font-mono text-xl">{userId}</span>}
        description={
          user.data &&
          `First seen ${ago(user.data.user.first_seen)}, last seen ${ago(user.data.user.last_seen)}. ${num(user.data.user.events)} events in ${num(user.data.user.sessions)} sessions.`
        }
      />
      {user.isPending ? (
        <Panel>
          <PanelSkeleton rows={10} className="pt-4" />
        </Panel>
      ) : user.isError ? (
        <Panel>
          <PanelError error={user.error} retry={() => user.refetch()} />
        </Panel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          <Facts user={user.data.user} />
          <Timeline events={user.data.events} />
        </div>
      )}
    </>
  );
}

function Facts({ user }: { user: UserRow }) {
  const facts: [string, string | number | null][] = [
    ['First seen', dateTime(user.first_seen)],
    ['Last seen', dateTime(user.last_seen)],
    ['Days active', user.active_days],
    ['Sessions', user.sessions],
    ['Events', user.events],
    ['App version', user.app_version],
    ['Device', user.device],
    ['OS', [user.os, user.os_version].filter(Boolean).join(' ') || null],
    ['Country', user.country],
    ['Ids merged', user.ids],
  ];
  return (
    <Panel
      className="h-fit lg:col-span-4"
      title="Person"
      action={user.identified && <Badge variant="secondary">Identified</Badge>}
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        {facts.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="num min-w-0 truncate text-right">{v ?? '—'}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

function Timeline({ events }: { events: UserEvent[] }) {
  return (
    <Panel
      className="lg:col-span-8"
      title="What they did"
      description={
        events.length >= 1000
          ? 'The latest 1,000 events, newest first.'
          : 'Newest first. Open an event to see its properties.'
      }
    >
      <ol className="flex flex-col gap-6">
        {group(events).map((d) => (
          <li key={d.day}>
            <h3 className="mb-2 font-medium text-muted-foreground text-xs">{day(d.day)}</h3>
            <ol className="flex flex-col gap-3">
              {d.sessions.map((s) => (
                <li key={s.key} className="rounded-lg border">
                  <div className="flex items-center justify-between border-b px-3 py-1.5 text-muted-foreground text-xs">
                    <span>Session · {s.events.length} events</span>
                    <span className="num">
                      {time(s.events.at(-1)?.ts ?? '')}–{time(s.events[0]?.ts ?? '')}
                    </span>
                  </div>
                  <ol className="divide-y">
                    {s.events.map((e) => (
                      <li key={e.uuid}>
                        <details className="group">
                          <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-1.5 text-sm hover:bg-accent">
                            <span className="num w-12 shrink-0 text-muted-foreground text-xs">
                              {time(e.ts)}
                            </span>
                            <span className="min-w-0 truncate">{label(e.event, e.props)}</span>
                          </summary>
                          <pre className="overflow-x-auto bg-muted/50 px-3 py-2 font-mono text-[11px] leading-relaxed">
                            {JSON.stringify(e.props ?? {}, null, 2)}
                          </pre>
                        </details>
                      </li>
                    ))}
                  </ol>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
