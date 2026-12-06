import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, post } from './api';
import type {
  Apps,
  BreakdownRow,
  Cohort,
  CreatedApp,
  EventRow,
  Funnel,
  FunnelGroup,
  Overview,
  PropertyKey,
  Rows,
  SavedFunnel,
  UserDetail,
  UserRow,
} from './types';

const qs = (params: Record<string, string | number | undefined>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') s.set(k, String(v));
  return s.size ? `?${s}` : '';
};
const at = (app: string, path: string) => `/apps/${encodeURIComponent(app)}/${path}`;

export const useApps = () => useQuery({ queryKey: ['apps'], queryFn: () => api<Apps>('/apps') });

export function useCreateApp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (app: string) => post<CreatedApp>('/apps', { app }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['apps'] }),
  });
}

export const useOverview = (app: string, days: number) =>
  useQuery({
    queryKey: ['overview', app, days],
    queryFn: () => api<Overview>(at(app, `overview${qs({ days })}`)),
    placeholderData: keepPreviousData,
  });

export const useEvents = (app: string, days: number) =>
  useQuery({
    queryKey: ['events', app, days],
    queryFn: () => api<Rows<EventRow>>(at(app, `events${qs({ days })}`)),
    placeholderData: keepPreviousData,
    select: (d) => d.rows,
  });

export const useBreakdown = (
  app: string,
  a: { property: string; event?: string | undefined; days: number; limit?: number },
) =>
  useQuery({
    queryKey: ['breakdown', app, a],
    queryFn: () => api<Rows<BreakdownRow>>(at(app, `breakdown${qs(a)}`)),
    placeholderData: keepPreviousData,
    select: (d) => d.rows,
  });

export const useProperties = (app: string, event?: string) =>
  useQuery({
    queryKey: ['properties', app, event],
    queryFn: () => api<Rows<PropertyKey>>(at(app, `properties${qs({ event })}`)),
    select: (d) => d.rows,
  });

export const useFunnel = (
  app: string,
  a: { steps: string[]; days: number; window_hours: number },
) =>
  useQuery({
    queryKey: ['funnel', app, a],
    queryFn: () => post<Funnel>(at(app, 'funnel'), a),
    enabled: a.steps.length >= 2,
    placeholderData: keepPreviousData,
  });

export const useFunnelBreakdown = (
  app: string,
  a: { steps: string[]; days: number; window_hours: number; property: string },
) =>
  useQuery({
    queryKey: ['funnel-breakdown', app, a],
    queryFn: () => post<Rows<FunnelGroup>>(at(app, 'funnel/breakdown'), a),
    enabled: a.steps.length >= 2,
    placeholderData: keepPreviousData,
    select: (d) => d.rows,
  });

export const useRetention = (
  app: string,
  a: { interval: 'day' | 'week'; periods: number; start_event?: string; return_event?: string },
) =>
  useQuery({
    queryKey: ['retention', app, a],
    queryFn: () => api<Rows<Cohort>>(at(app, `retention${qs(a)}`)),
    placeholderData: keepPreviousData,
    select: (d) => d.rows,
  });

export const useUsers = (app: string, days: number) =>
  useQuery({
    queryKey: ['users', app, days],
    queryFn: () => api<Rows<UserRow>>(at(app, `users${qs({ days })}`)),
    placeholderData: keepPreviousData,
    select: (d) => d.rows,
  });

export const useUser = (app: string, id: string) =>
  useQuery({
    queryKey: ['user', app, id],
    queryFn: () => api<UserDetail>(at(app, `users/${encodeURIComponent(id)}`)),
  });

export const useSavedFunnels = (app: string) =>
  useQuery({
    queryKey: ['funnels', app],
    queryFn: () => api<Rows<SavedFunnel>>(at(app, 'funnels')),
    select: (d) => d.rows,
  });

export function useSaveFunnel(app: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (f: { name: string; steps: string[]; window_hours: number }) =>
      post<{ id: string }>(at(app, 'funnels'), f),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['funnels', app] }),
  });
}

export function useDeleteFunnel(app: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(at(app, `funnels/${id}`), { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['funnels', app] }),
  });
}
