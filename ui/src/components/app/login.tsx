import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api, setKey } from '@/lib/api';

export function Login() {
  const [key, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/apps', {}, key.trim());
      setKey(key.trim());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-svh place-items-center p-6">
      <form
        onSubmit={submit}
        className="flex w-full max-w-sm flex-col gap-4 rounded-xl border bg-card p-6 shadow-xs"
      >
        <div>
          <Logo />
          <h1 className="mt-4 font-semibold text-lg tracking-tight">Open the dashboard</h1>
          <p className="mt-1 text-muted-foreground text-sm">
            Paste the STATS_API_KEY you set on the Worker. It stays in this browser.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="key">API key</Label>
          <Input
            id="key"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={key}
            onChange={(e) => setValue(e.target.value)}
            aria-invalid={Boolean(error)}
          />
          {error && <p className="text-down text-xs">{error}</p>}
        </div>
        <Button type="submit" disabled={!key.trim() || busy}>
          {busy ? 'Checking…' : 'Continue'}
        </Button>
      </form>
    </main>
  );
}

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2 font-semibold text-sm tracking-tight">
      <span className="grid size-6 place-items-center rounded-md bg-primary text-primary-foreground">
        <svg viewBox="0 0 16 16" className="size-3.5" fill="currentColor" aria-hidden>
          <rect x="2" y="8" width="3" height="6" rx="1" />
          <rect x="6.5" y="4" width="3" height="10" rx="1" />
          <rect x="11" y="2" width="3" height="12" rx="1" />
        </svg>
      </span>
      statsmcp
    </span>
  );
}
