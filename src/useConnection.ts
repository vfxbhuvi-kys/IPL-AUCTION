import { useEffect, useState } from 'react';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Whether the auction server can be reached. A phone can show Wi-Fi or signal and still have no internet. */
export function useConnection() {
  const [connected, setConnected] = useState(() => navigator.onLine);

  useEffect(() => {
    let latest = 0;
    const check = async () => {
      const ticket = ++latest;
      let reached = navigator.onLine;
      if (reached && url && key) {
        const abort = new AbortController();
        const timer = window.setTimeout(() => abort.abort(), 5000);
        try { await fetch(`${url}/auth/v1/health`, { headers: { apikey: key }, cache: 'no-store', signal: abort.signal }); }
        catch { reached = false; }
        window.clearTimeout(timer);
      }
      if (ticket === latest) setConnected(reached);
    };
    void check();
    const timer = window.setInterval(check, 15000);
    window.addEventListener('online', check);
    window.addEventListener('offline', check);
    return () => {
      latest = -1;
      window.clearInterval(timer);
      window.removeEventListener('online', check);
      window.removeEventListener('offline', check);
    };
  }, []);

  return connected;
}
