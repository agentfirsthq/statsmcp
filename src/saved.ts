export interface SavedFunnel {
  id: string;
  name: string;
  steps: string[];
  window_hours: number;
  created_at: string;
}

export async function listFunnels(db: D1Database, app: string): Promise<SavedFunnel[]> {
  const { results } = await db
    .prepare(
      'SELECT id, name, steps, window_hours, created_at FROM saved_funnels WHERE app = ? ORDER BY created_at',
    )
    .bind(app)
    .all<{ id: string; name: string; steps: string; window_hours: number; created_at: number }>();
  return results.map((r) => ({
    ...r,
    steps: JSON.parse(r.steps) as string[],
    created_at: new Date(r.created_at).toISOString(),
  }));
}

export async function saveFunnel(
  db: D1Database,
  app: string,
  f: { name: string; steps: string[]; window_hours: number },
) {
  const id = crypto.randomUUID();
  await db
    .prepare(
      'INSERT INTO saved_funnels (id, app, name, steps, window_hours, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .bind(id, app, f.name, JSON.stringify(f.steps), f.window_hours, Date.now())
    .run();
  return { id };
}

export async function deleteFunnel(db: D1Database, app: string, id: string) {
  const res = await db
    .prepare('DELETE FROM saved_funnels WHERE app = ? AND id = ?')
    .bind(app, id)
    .run();
  return { deleted: res.meta.changes > 0 };
}
