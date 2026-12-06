import { Link } from '@tanstack/react-router';
import { ArrowDown, ArrowUp, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Panel, PanelEmpty, PanelSkeleton, QueryState } from '@/components/app/panel';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ago, num } from '@/lib/format';
import { useUsers } from '@/lib/queries';
import type { UserRow } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useApp, useDays } from '@/router';

type Col = keyof UserRow;
const COLUMNS: { key: Col; label: string; numeric?: boolean; className?: string }[] = [
  { key: 'user_id', label: 'User' },
  { key: 'last_seen', label: 'Last seen' },
  { key: 'first_seen', label: 'First seen', className: 'hidden md:table-cell' },
  { key: 'sessions', label: 'Sessions', numeric: true },
  { key: 'active_days', label: 'Days active', numeric: true, className: 'hidden sm:table-cell' },
  { key: 'events', label: 'Events', numeric: true },
  { key: 'app_version', label: 'Version', className: 'hidden lg:table-cell' },
  { key: 'country', label: 'Country', className: 'hidden lg:table-cell' },
];

export function UsersPage() {
  const app = useApp() as string;
  const days = useDays();
  const users = useUsers(app, days);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ key: Col; desc: boolean }>({ key: 'last_seen', desc: true });

  return (
    <>
      <PageHeader
        title="Users"
        description={
          users.data
            ? users.data.length >= 500
              ? `The 500 people seen most recently in the last ${days} days.`
              : `${num(users.data.length)} people were active in the last ${days} days.`
            : 'Everyone who used the app in this period.'
        }
      />
      <Panel
        title={
          <InputGroup className="h-8 w-64">
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput
              placeholder="Find by id, version, country…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </InputGroup>
        }
      >
        <QueryState
          query={users}
          skeleton={<PanelSkeleton rows={10} />}
          isEmpty={(d) => d.length === 0}
          empty={<PanelEmpty title="No users in this period" hint="Try a longer period." />}
        >
          {(rows) => <UsersTable app={app} rows={rows} q={q} sort={sort} setSort={setSort} />}
        </QueryState>
      </Panel>
    </>
  );
}

function UsersTable({
  app,
  rows,
  q,
  sort,
  setSort,
}: {
  app: string;
  rows: UserRow[];
  q: string;
  sort: { key: Col; desc: boolean };
  setSort: (s: { key: Col; desc: boolean }) => void;
}) {
  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const hit = needle
      ? rows.filter((r) =>
          [r.user_id, r.app_version, r.country, r.os, r.device].some((v) =>
            v?.toLowerCase().includes(needle),
          ),
        )
      : rows;
    const dir = sort.desc ? -1 : 1;
    return [...hit].sort((a, b) => {
      const x = a[sort.key] ?? '';
      const y = b[sort.key] ?? '';
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });
  }, [rows, q, sort]);

  if (!visible.length)
    return <PanelEmpty title="No one matches" hint={`Nothing contains “${q}”.`} />;
  return (
    <div className="-mx-5 max-h-[70vh] overflow-auto">
      <Table>
        <TableHeader className="sticky top-0 z-10 bg-card">
          <TableRow>
            {COLUMNS.map((c) => (
              <TableHead
                key={c.key}
                className={cn(c.numeric && 'text-right', c.className, 'first:pl-5 last:pr-5')}
                aria-sort={
                  sort.key === c.key ? (sort.desc ? 'descending' : 'ascending') : undefined
                }
              >
                <button
                  type="button"
                  className="inline-flex items-center gap-1 hover:text-foreground"
                  onClick={() =>
                    setSort({
                      key: c.key,
                      desc: sort.key === c.key ? !sort.desc : c.key !== 'user_id',
                    })
                  }
                >
                  {c.label}
                  {sort.key === c.key &&
                    (sort.desc ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />)}
                </button>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((u) => (
            <TableRow key={u.user_id} className="num">
              <TableCell className="max-w-56 pl-5">
                <Link
                  to="/apps/$app/users/$userId"
                  params={{ app, userId: u.user_id }}
                  className="block truncate font-mono text-xs hover:underline"
                >
                  {u.user_id}
                </Link>
              </TableCell>
              <TableCell className="text-muted-foreground">{ago(u.last_seen)}</TableCell>
              <TableCell className="hidden text-muted-foreground md:table-cell">
                {ago(u.first_seen)}
              </TableCell>
              <TableCell className="text-right">{num(u.sessions)}</TableCell>
              <TableCell className="hidden text-right sm:table-cell">
                {num(u.active_days)}
              </TableCell>
              <TableCell className="text-right">{num(u.events)}</TableCell>
              <TableCell className="hidden text-muted-foreground lg:table-cell">
                {u.app_version ?? '—'}
              </TableCell>
              <TableCell className="hidden pr-5 text-muted-foreground lg:table-cell">
                {u.country ?? '—'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
