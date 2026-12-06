import { Link, useMatches, useNavigate } from '@tanstack/react-router';
import {
  Activity,
  ChevronsUpDown,
  Filter,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Moon,
  Plus,
  Repeat,
  Sun,
  Users,
} from 'lucide-react';
import { type ReactNode, useEffect } from 'react';
import { useTheme } from '@/components/theme-provider';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Separator } from '@/components/ui/separator';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar';
import { setKey, useKey } from '@/lib/api';
import { ago } from '@/lib/format';
import { lastApp, rememberApp } from '@/lib/last-app';
import { useApps } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { useApp } from '@/router';
import { Login, Logo } from './login';

const APP_PAGES = [
  { to: '/apps/$app', label: 'Overview', icon: LayoutDashboard },
  { to: '/apps/$app/funnels', label: 'Funnels', icon: Filter },
  { to: '/apps/$app/retention', label: 'Retention', icon: Repeat },
  { to: '/apps/$app/users', label: 'Users', icon: Users },
  { to: '/apps/$app/events', label: 'Events', icon: Activity },
] as const;

export function Shell({ children }: { children: ReactNode }) {
  const key = useKey();
  if (!key) return <Login />;
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="min-w-0">
        <Header />
        <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-5 p-4 text-[0.9375rem] md:p-8 md:pt-6">
          {children}
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}

const COLORS = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3', 'bg-chart-4', 'bg-chart-5', 'bg-warn'];

/** A coloured square with the app's first letter; the colour is stable per name. */
function Initial({ name, className }: { name: string; className?: string }) {
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORS.length;
  return (
    <span
      className={cn(
        'grid size-6 shrink-0 place-items-center rounded-md font-semibold text-[11px] text-white uppercase',
        COLORS[hue],
        className,
      )}
    >
      {name.slice(0, 1)}
    </span>
  );
}

/** The selected page reads as a raised white card, like a tab on the sidebar's grey. */
const NAV =
  'h-9 text-[0.9375rem] border border-transparent data-[active=true]:border-border data-[active=true]:bg-background data-[active=true]:shadow-xs data-[active=true]:font-medium';

function AppSwitcher({ app }: { app: string | undefined }) {
  const apps = useApps();
  const navigate = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton
          size="lg"
          className="border bg-background shadow-xs data-[state=open]:bg-background group-data-[collapsible=icon]:border-0"
        >
          {app ? <Initial name={app} className="size-8 text-sm" /> : <Logo />}
          {app && (
            <span className="flex min-w-0 flex-col text-left leading-tight">
              <span className="truncate font-medium">{app}</span>
              <span className="text-muted-foreground text-xs">
                {apps.data?.apps.length ?? 0} apps in statsmcp
              </span>
            </span>
          )}
          <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-(--radix-dropdown-menu-trigger-width) min-w-56"
      >
        <DropdownMenuLabel className="text-muted-foreground text-xs">Apps</DropdownMenuLabel>
        {apps.data?.apps.map((a) => (
          <DropdownMenuItem
            key={a.app}
            onSelect={() => navigate({ to: '/apps/$app', params: { app: a.app }, search: true })}
          >
            <Initial name={a.app} />
            <span className="truncate">{a.app}</span>
            <span className="num ml-auto text-muted-foreground text-xs">{a.users_7d} users</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate({ to: '/apps', search: { add: true } })}>
          <Plus className="size-4" />
          Add app
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AppSidebar() {
  const app = useApp() ?? lastApp() ?? undefined;
  const page = useMatches().at(-1)?.routeId;
  const { theme, setTheme } = useTheme();
  const dark =
    theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    if (app) rememberApp(app);
  }, [app]);

  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <AppSwitcher app={app} />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className="text-[0.8125rem]">Workspace</SidebarGroupLabel>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                isActive={page === '/apps'}
                tooltip="All apps"
                className={NAV}
              >
                <Link to="/apps">
                  <LayoutGrid />
                  All apps
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
        {app && (
          <SidebarGroup>
            <SidebarGroupLabel className="text-[0.8125rem]">{app}</SidebarGroupLabel>
            <SidebarMenu>
              {APP_PAGES.map((p) => (
                <SidebarMenuItem key={p.to}>
                  <SidebarMenuButton
                    asChild
                    tooltip={p.label}
                    className={NAV}
                    isActive={
                      page === p.to ||
                      (p.to === '/apps/$app/users' && page === '/apps/$app/users/$userId')
                    }
                  >
                    <Link to={p.to} params={{ app }} search={(s) => ({ days: s.days })}>
                      <p.icon />
                      {p.label}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        )}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              className={NAV}
              tooltip="Theme"
              onClick={() => setTheme(dark ? 'light' : 'dark')}
            >
              {dark ? <Sun /> : <Moon />}
              {dark ? 'Light mode' : 'Dark mode'}
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton className={NAV} tooltip="Sign out" onClick={() => setKey(null)}>
              <LogOut />
              Sign out
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

const TITLES: Record<string, string> = Object.fromEntries([
  ...APP_PAGES.map((p) => [p.to, p.label]),
  ['/apps/$app/users/$userId', 'User'],
]);

function Header() {
  const app = useApp();
  const page = useMatches().at(-1)?.routeId ?? '';
  const apps = useApps();
  const last = apps.data?.apps.find((a) => a.app === app)?.last_event_at;

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
      <SidebarTrigger className="-ml-1" />
      <Separator
        orientation="vertical"
        className="mr-1 data-vertical:h-4 data-vertical:self-center"
      />
      <Breadcrumb className="min-w-0">
        <BreadcrumbList className="text-[0.9375rem]">
          <BreadcrumbItem>
            {app ? (
              <BreadcrumbLink asChild>
                <Link to="/apps">Apps</Link>
              </BreadcrumbLink>
            ) : (
              <BreadcrumbPage>Apps</BreadcrumbPage>
            )}
          </BreadcrumbItem>
          {app && (
            <>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbLink asChild>
                  <Link to="/apps/$app" params={{ app }} search={(s) => ({ days: s.days })}>
                    {app}
                  </Link>
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator className="hidden sm:block" />
              <BreadcrumbItem className="hidden sm:inline-flex">
                <BreadcrumbPage>{TITLES[page]}</BreadcrumbPage>
              </BreadcrumbItem>
            </>
          )}
        </BreadcrumbList>
      </Breadcrumb>
      {app && (
        <span className="ml-auto hidden truncate text-muted-foreground text-sm sm:block">
          {last ? `Last event ${ago(last)}` : 'No events yet'}
        </span>
      )}
    </header>
  );
}
