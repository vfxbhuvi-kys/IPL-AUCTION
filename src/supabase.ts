import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** A request that hangs is dropped, so the screen can try again instead of staying stuck. */
const timedFetch: typeof fetch = (input, init) => {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 15000);
  init?.signal?.addEventListener('abort', () => abort.abort());
  return fetch(input, { ...init, signal: abort.signal }).finally(() => clearTimeout(timer));
};

export const supabase = url && key ? createClient(url, key, { global: { fetch: timedFetch } }) : null;
