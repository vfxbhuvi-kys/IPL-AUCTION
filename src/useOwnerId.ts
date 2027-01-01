import { useEffect, useState } from 'react';
import { supabase } from './supabase';

/** Asks the server which account owns the site. Stays empty if the database cannot say yet. */
export function useOwnerId(userId: string) {
  const [owner, setOwner] = useState('');
  useEffect(() => {
    if (!supabase || !userId) return;
    let gone = false;
    supabase.rpc('owner_id').then(({ data }) => { if (!gone && data) setOwner(data as string); });
    return () => { gone = true; };
  }, [userId]);
  return owner;
}
