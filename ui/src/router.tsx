import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Navigate,
  Outlet,
  useParams,
  useSearch,
} from '@tanstack/react-router';
import { Shell } from '@/components/app/shell';
import { useApps } from '@/lib/queries';
import { PanelSkeleton } from './components/app/panel';
import { lastApp } from './lib/last-app';

const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];

const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

const rootRoute = createRootRoute({
  validateSearch: (s: Record<string, unknown>): { days?: Period } => {
    const d = Number(s.days) as Period;
    return PERIODS.includes(d) && d !== 30 ? { days: d } : {};
  },
  component: () => (
    <Shell>
      <Outlet />
    </Shell>
  ),
});

function Home() {
  const apps = useApps();
  if (apps.isPending) return <PanelSkeleton />;
  const names = apps.data?.apps.map((a) => a.app) ?? [];
  const app = names.find((a) => a === lastApp()) ?? names[0];
  return app ? <Navigate to="/apps/$app" params={{ app }} /> : <Navigate to="/apps" />;
}

const routes = [
  createRoute({ getParentRoute: () => rootRoute, path: '/', component: Home }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/apps',
    validateSearch: (s: Record<string, unknown>): { add?: boolean } =>
      s.add === true || s.add === 'true' ? { add: true } : {},
    component: lazyRouteComponent(() => import('./pages/apps'), 'AppsPage'),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/apps/$app',
    validateSearch: (s: Record<string, unknown>): { funnel?: string } =>
      text(s.funnel) ? { funnel: text(s.funnel) } : {},
    component: lazyRouteComponent(() => import('./pages/overview'), 'OverviewPage'),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/apps/$app/funnels',
    validateSearch: (s: Record<string, unknown>): { steps?: string[]; window?: number } => ({
      ...(Array.isArray(s.steps) && { steps: s.steps.filter((x) => typeof x === 'string') }),
      ...(Number(s.window) > 0 && { window: Number(s.window) }),
    }),
    component: lazyRouteComponent(() => import('./pages/funnels'), 'FunnelsPage'),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/apps/$app/retention',
    validateSearch: (
      s: Record<string, unknown>,
    ): { interval?: 'day'; start?: string; ret?: string } => ({
      ...(s.interval === 'day' && { interval: 'day' as const }),
      ...(text(s.start) && { start: text(s.start) }),
      ...(text(s.ret) && { ret: text(s.ret) }),
    }),
    component: lazyRouteComponent(() => import('./pages/retention'), 'RetentionPage'),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/apps/$app/users',
    component: lazyRouteComponent(() => import('./pages/users'), 'UsersPage'),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/apps/$app/users/$userId',
    component: lazyRouteComponent(() => import('./pages/user'), 'UserPage'),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/apps/$app/events',
    validateSearch: (s: Record<string, unknown>): { event?: string; property?: string } => ({
      ...(text(s.event) && { event: text(s.event) }),
      ...(text(s.property) && { property: text(s.property) }),
    }),
    component: lazyRouteComponent(() => import('./pages/events'), 'EventsPage'),
  }),
];

export const router = createRouter({
  routeTree: rootRoute.addChildren(routes),
  defaultPreload: 'intent',
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

/** The period every app page reads: ?days=7|30|90, 30 when absent. */
export const useDays = (): Period => useSearch({ strict: false }).days ?? 30;
export const useApp = () => useParams({ strict: false }).app;
