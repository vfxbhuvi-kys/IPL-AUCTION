// After refreshing src/players.json: node scripts/price-migration.cjs 0033
// Writes a migration that brings the database's retention prices up to date.
const fs = require('fs');
const players = require('../src/players.json');
const number = process.argv[2];
if (!/^\d{4}$/.test(number)) throw new Error('Give the next migration number, for example 0033.');
fs.writeFileSync(`supabase/migrations/${number}_retention_prices.sql`, `-- Every player's real team and price, from src/players.json. Retention prices come from here.
insert into public.player_prices(player_id,team,price_cr) values
${players.map((p) => ` ('${p.id}','${p.actualTeam}',${p.actualSoldPrice})`).join(',\n')}
on conflict (player_id) do update set team=excluded.team, price_cr=excluded.price_cr;
`);
