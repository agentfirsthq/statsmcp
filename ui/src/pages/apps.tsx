import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Check, Copy, Plus } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Panel, PanelEmpty, PanelSkeleton, QueryState } from '@/components/app/panel';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ago, num } from '@/lib/format';
import { useApps, useCreateApp } from '@/lib/queries';

export function AppsPage() {
  const apps = useApps();
  const search = useSearch({ from: '/apps' });
  const navigate = useNavigate({ from: '/apps' });
  const [setup, setSetup] = useState<{ app: string; token: string } | null>(null);
  const host = apps.data?.host ?? location.origin;

  return (
    <>
      <PageHeader
        title="Apps"
        description="Each app has its own token. Events from every app land in one database and stay apart."
        action={
          <Button onClick={() => navigate({ search: { add: true } })}>
            <Plus /> Add app
          </Button>
        }
      />
      <Panel>
        <QueryState
          query={apps}
          skeleton={<PanelSkeleton rows={4} className="pt-4" />}
          isEmpty={(d) => d.apps.length === 0}
          empty={
            <PanelEmpty
              title="No apps yet"
              hint="Add one to get a token, then point any PostHog SDK at this Worker."
            />
          }
        >
          {(d) => (
            <div className="-mx-5">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">App</TableHead>
                    <TableHead className="text-right">Users, 7 days</TableHead>
                    <TableHead className="text-right">Events, 7 days</TableHead>
                    <TableHead className="hidden sm:table-cell">Last event</TableHead>
                    <TableHead className="pr-5" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.apps.map((a) => (
                    <TableRow key={a.app} className="num">
                      <TableCell className="pl-5 font-medium">
                        <Link to="/apps/$app" params={{ app: a.app }} className="hover:underline">
                          {a.app}
                        </Link>
                      </TableCell>
                      <TableCell className="text-right">{num(a.users_7d)}</TableCell>
                      <TableCell className="text-right">{num(a.events_7d)}</TableCell>
                      <TableCell className="hidden text-muted-foreground sm:table-cell">
                        {ago(a.last_event_at)}
                      </TableCell>
                      <TableCell className="pr-5 text-right">
                        <Button size="sm" variant="ghost" onClick={() => setSetup(a)}>
                          Setup
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </QueryState>
      </Panel>
      <AddApp
        open={Boolean(search.add)}
        onClose={() => navigate({ search: {} })}
        onCreated={(a) => {
          navigate({ search: {} });
          setSetup(a);
        }}
      />
      <Dialog open={Boolean(setup)} onOpenChange={(o) => !o && setSetup(null)}>
        <DialogContent className="sm:max-w-xl">
          {setup && <SetupGuide app={setup.app} token={setup.token} host={host} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function AddApp({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (a: { app: string; token: string }) => void;
}) {
  const [name, setName] = useState('');
  const create = useCreateApp();
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate(name.trim(), {
              onSuccess: (a) => {
                setName('');
                onCreated(a);
              },
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>Add app</DialogTitle>
            <DialogDescription>A short id: lowercase letters, digits, - and _.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="app-name">App id</Label>
            <Input
              id="app-name"
              autoFocus
              placeholder="my-ios-app"
              value={name}
              onChange={(e) => setName(e.target.value.toLowerCase())}
              aria-invalid={Boolean(create.error)}
            />
            {create.error && <p className="text-down text-xs">{create.error.message}</p>}
          </div>
          <Button type="submit" disabled={!name.trim() || create.isPending}>
            {create.isPending ? 'Creating…' : 'Create app'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const snippets = (token: string, host: string) => ({
  iOS: `import PostHog

let config = PostHogConfig(apiKey: "${token}", host: "${host}")
config.preloadFeatureFlags = false
config.sessionReplay = false
PostHogSDK.shared.setup(config)`,
  Android: `val config = PostHogAndroidConfig(apiKey = "${token}", host = "${host}").apply {
    preloadFeatureFlags = false
    sessionReplay = false
}
PostHogAndroid.setup(context, config)`,
  Web: `posthog.init('${token}', {
  api_host: '${host}',
  person_profiles: 'identified_only',
  disable_session_recording: true,
  disable_surveys: true,
})`,
});

function SetupGuide({ app, token, host }: { app: string; token: string; host: string }) {
  const code = snippets(token, host);
  return (
    <>
      <DialogHeader>
        <DialogTitle>Send events from {app}</DialogTitle>
        <DialogDescription>
          Use the PostHog SDK you already know. Only the token and host change.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-2 text-sm">
        <CopyField label="Token" value={token} />
        <CopyField label="Host" value={host} />
      </div>
      <Tabs defaultValue="iOS" className="min-w-0">
        <TabsList>
          {Object.keys(code).map((k) => (
            <TabsTrigger key={k} value={k}>
              {k}
            </TabsTrigger>
          ))}
        </TabsList>
        {Object.entries(code).map(([k, v]) => (
          <TabsContent key={k} value={k} className="relative">
            <pre className="overflow-x-auto rounded-lg border bg-muted/50 p-3 pr-12 font-mono text-xs leading-relaxed">
              {v}
            </pre>
            <CopyButton value={v} className="absolute top-2 right-2" />
          </TabsContent>
        ))}
      </Tabs>
    </>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border px-3 py-1.5">
      <span className="w-12 shrink-0 text-muted-foreground text-xs">{label}</span>
      <code className="min-w-0 flex-1 truncate font-mono text-xs">{value}</code>
      <CopyButton value={value} />
    </div>
  );
}

function CopyButton({ value, className }: { value: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      className={className}
      aria-label="Copy"
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? <Check /> : <Copy />}
    </Button>
  );
}
