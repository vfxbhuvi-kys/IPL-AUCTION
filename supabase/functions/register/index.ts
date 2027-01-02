// Creates a username + password account. Usernames are stored as addresses on a
// reserved ".invalid" domain, so no email is ever sent and none needs confirming.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Asks Have I Been Pwned. Only the first five characters of the password's hash leave this server.
// If the service cannot be reached, sign-up still works.
async function leaked(password: string) {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(password));
  const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  try {
    const found = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, { signal: AbortSignal.timeout(3000) });
    return found.ok && (await found.text()).includes(`${hash.slice(5)}:`);
  } catch { return false; }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (request.method !== 'POST') return reply(405, { error: 'Use POST.' });

  const body = await request.json().catch(() => null);
  const username = String(body?.username ?? '').trim();
  const password = String(body?.password ?? '');
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return reply(400, { error: 'Usernames are 3 to 20 letters, numbers or underscores.' });
  if (password.length < 8 || password.length > 72) return reply(400, { error: 'Passwords are 8 to 72 characters.' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  // If the limit cannot be checked, sign-up still works.
  // Set by Cloudflare in front of the function, so a visitor cannot fake it as they can x-forwarded-for.
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const { data: allowed } = await admin.rpc('allow_signup', { p_ip: ip });
  if (allowed === false) return reply(429, { error: 'Too many new accounts from this network. Try again in an hour.' });

  if (await leaked(password)) return reply(400, { error: 'That password has appeared in a data leak. Choose another.' });

  const { error } = await admin.auth.admin.createUser({
    email: `${username.toLowerCase()}@players.auction-arena.invalid`,
    password,
    email_confirm: true,
    user_metadata: { full_name: username },
  });
  if (!error) return reply(201, {});
  if (error.code === 'email_exists') return reply(409, { error: 'That username is taken.' });
  console.error(error);
  return reply(500, { error: 'Could not create the account. Try again.' });
});
