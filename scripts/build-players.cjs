// Builds src/players.json from the iplt20players.com dataset (CC BY 4.0).
// Usage: node scripts/build-players.cjs <folder containing players.csv, player_seasons.csv, auction_bids.csv>
const fs = require('fs');
const path = require('path');

function readCsv(file) {
  const text = fs.readFileSync(path.join(process.argv[2], file), 'utf8').replace(/^\ufeff/, '');
  const rows = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell.replace(/\r$/, '')); cell = ''; rows.push([]); }
    else cell += c;
  }
  const [head, ...body] = rows.filter((r) => r.length > 1);
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const people = new Map(readCsv('players.csv').map((p) => [p.player_id, p]));
const seasons = readCsv('player_seasons.csv');
const auction = new Map(readCsv('auction_bids.csv').filter((b) => b.season === '2027').map((b) => [b.player_id, b]));
const last = new Map(seasons.filter((s) => s.season === '2026').map((s) => [s.player_id, s]));

// The auction published base prices only for players it sold; retained and traded
// players get an opening price from their real salary.
const openingPrice = (cr) => (cr >= 10 ? 2 : cr >= 5 ? 1.5 : cr >= 2 ? 1 : cr >= 0.75 ? 0.5 : 0.3);
const roles = { Batter: 'Batter', Bowler: 'Bowler', Wicketkeeper: 'WK-Batter' };

const players = seasons
  .filter((s) => s.season === '2027' && s.price_lakh && !s.left_ipl)
  .map((s) => {
    const person = people.get(s.player_id);
    const sale = auction.get(s.player_id);
    const form = last.get(s.player_id);
    const price = Number(s.price_lakh) / 100;
    const number = (v) => (v === undefined || v === '' ? 0 : Number(v));
    return {
      id: Number(s.player_id),
      name: person.name,
      country: person.country,
      role: roles[person.role] ?? 'All-rounder',
      base: sale?.base_price_lakh ? Number(sale.base_price_lakh) / 100 : openingPrice(price),
      batting: person.batting_hand === 'left' ? 'LHB' : person.batting_hand === 'right' ? 'RHB' : '',
      bowling: person.bowling_style,
      overseas: person.country !== 'India',
      actualSoldPrice: price,
      actualTeam: s.team,
      how: s.how,
      form: form && number(form.matches) > 0
        ? { matches: number(form.matches), runs: number(form.runs), strikeRate: number(form.strike_rate), wickets: number(form.wickets), economy: number(form.economy) }
        : null,
    };
  })
  .sort((a, b) => b.actualSoldPrice - a.actualSoldPrice || a.name.localeCompare(b.name));

fs.writeFileSync(path.join(__dirname, '..', 'src', 'players.json'), '[\n' + players.map((p) => JSON.stringify(p)).join(',\n') + '\n]\n');
const tally = (key) => players.reduce((t, p) => ({ ...t, [p[key]]: (t[p[key]] ?? 0) + 1 }), {});
console.log(players.length, 'players', tally('how'), tally('actualTeam'), tally('role'));
console.log(players.slice(0, 8).map((p) => `${p.name} ${p.actualTeam} ${p.actualSoldPrice}`).join('; '));
console.log('unknown country:', players.filter((p) => !p.country).length, 'with form:', players.filter((p) => p.form).length);
