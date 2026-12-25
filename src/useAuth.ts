import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';

export type Credentials = { mode: 'login' | 'register'; username: string; password: string };

/** Must match the address built in supabase/functions/register. */
const address = (username: string) => `${username.trim().toLowerCase()}@players.auction-arena.invalid`;

export function useAuth() {
  const [userId, setUserId] = useState('');
  const [name, setName] = useState('');
  const [ready, setReady] = useState(!supabase);

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? '');
      setName(String(session?.user.user_metadata?.full_name ?? ''));
      setReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  /** Returns a message to show, or an empty string on success. */
  const signIn = useCallback(async ({ mode, username, password }: Credentials) => {
    if (!supabase) return 'The auction is not connected.';
    if (mode === 'register') {
      const { error } = await supabase.functions.invoke('register', { body: { username: username.trim(), password } });
      if (error) {
        const body = await error.context?.json?.().catch(() => null);
        return body?.error ?? 'Could not reach the server. Check your connection and try again.';
      }
    }
    const { error } = await supabase.auth.signInWithPassword({ email: address(username), password });
    if (!error) return '';
    return error.code === 'invalid_credentials' ? 'Wrong username or password.' : error.message;
  }, []);

  const signOut = useCallback(async () => { await supabase?.auth.signOut(); }, []);

  return { userId, name, ready, signIn, signOut };
}
