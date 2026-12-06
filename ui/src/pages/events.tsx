import { useNavigate, useSearch } from '@tanstack/react-router';
import { BarList } from '@/components/app/bar-list';
import { Delta } from '@/components/app/delta';
import { PageHeader } from '@/components/app/page-header';
import { Panel, PanelEmpty, PanelSkeleton, QueryState } from '@/components/app/panel';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { label, num, valueLabel } from '@/lib/format';
import { useBreakdown, useEvents, useProperties } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { useApp, useDays } from '@/router';

const BUILT_IN = ['app_version', 'os', 'os_version', 'device', 'country', 'lib'];

export function EventsPage() {
  const app = useApp() as string;
  const days = useDays();
  const search = useSearch({ from: '/apps/$app/events' });
  const navigate = useNavigate({ from: '/apps/$app/events' });
  const events = useEvents(app, days);
  const selected = search.event ?? events.data?.[0]?.event;

  return (
    <>
      <PageHeader
        title="Events"
        description="Everything the app sends, with the change against the previous period. Pick one to break it down."
      />
      <div className="grid gap-4 lg:grid-cols-12">
        <Panel className="lg:col-span-7">
          <QueryState
            query={events}
            skeleton={<PanelSkeleton rows={10} className="pt-4" />}
            isEmpty={(d) => d.length === 0}
            empty={<PanelEmpty title="No events in this period" />}
          >
            {(rows) => (
              <div className="-mx-5">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">Event</TableHead>
                      <TableHead className="text-right">People</TableHead>
                      <TableHead className="text-right">Count</TableHead>
                      <TableHead className="pr-5 text-right">Change</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r) => (
                      <TableRow
                        key={r.event}
                        data-state={r.event === selected ? 'selected' : undefined}
                        className="num cursor-pointer"
                        onClick={() =>
                          navigate({
                            search: (s) => ({ ...s, event: r.event, property: undefined }),
                          })
                        }
                      >
                        <TableCell className="max-w-72 truncate pl-5">
                          <button type="button" className="text-left">
                            {label(r.event)}
                          </button>
                        </TableCell>
                        <TableCell className="text-right">{num(r.users)}</TableCell>
                        <TableCell className="text-right text-muted-foreground">
                          {num(r.count)}
                        </TableCell>
                        <TableCell className="pr-5 text-right">
                          {r.count === 0 ? (
                            <span className="text-muted-foreground text-xs">stopped</span>
                          ) : (
                            <Delta value={r.change_pct} />
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </QueryState>
        </Panel>
        {selected && (
          <EventBreakdown
            app={app}
            days={days}
            event={selected}
            property={search.property}
            setProperty={(property) =>
              navigate({ search: (s) => ({ ...s, event: selected, property }), replace: true })
            }
          />
        )}
      </div>
    </>
  );
}

function EventBreakdown({
  app,
  days,
  event,
  property,
  setProperty,
}: {
  app: string;
  days: number;
  event: string;
  property: string | undefined;
  setProperty: (p: string) => void;
}) {
  const props = useProperties(app, event);
  const custom = props.data?.map((p) => p.key) ?? [];
  const chosen = property ?? custom[0] ?? 'app_version';
  const rows = useBreakdown(app, { property: chosen, event, days, limit: 15 });
  return (
    <Panel
      className={cn('h-fit lg:sticky lg:top-4 lg:col-span-5')}
      title={<span className="break-all">{label(event)}</span>}
      description="People who did it, by value."
      action={
        <Select value={chosen} onValueChange={setProperty}>
          <SelectTrigger size="sm" className="max-w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {custom.map((k) => (
              <SelectItem key={k} value={k}>
                {k}
              </SelectItem>
            ))}
            {BUILT_IN.map((k) => (
              <SelectItem key={k} value={k}>
                {k}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    >
      <QueryState
        query={rows}
        isEmpty={(d) => d.length === 0}
        empty={<PanelEmpty title="No values" />}
      >
        {(d) => (
          <BarList
            items={d.map((r) => ({
              key: valueLabel(r.value),
              label: valueLabel(r.value),
              value: r.users,
            }))}
          />
        )}
      </QueryState>
    </Panel>
  );
}
