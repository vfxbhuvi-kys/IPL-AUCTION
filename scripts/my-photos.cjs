// Put photos you may use in public/players/, named after the player (virat-kohli.jpg), then run:
//   node scripts/my-photos.cjs
// It writes src/my-photos.json, and lists who still has no photo in players-without-photo.txt.
const fs = require('fs');
const path = require('path');
const players = require('../src/players.json');
const wiki = require('../src/photos.json');

const root = path.join(__dirname, '..');
const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const files = new Map(fs.readdirSync(path.join(root, 'public', 'players'))
  .filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
  .map((f) => [slug(f.replace(/\.[^.]+$/, '')), f]));

const mine = {};
for (const p of players) {
  const file = files.get(slug(p.name));
  if (file) mine[p.name] = `/players/${encodeURIComponent(file)}`;
  files.delete(slug(p.name));
}
// Marvel pictures go in public/heroes/, named after the character (iron-man.jpg).
const heroDir = path.join(root, 'public', 'heroes');
const heroNames = [...fs.readFileSync(path.join(root, 'src', 'heroes.ts'), 'utf8').matchAll(/\['([^']+)', '[^']+', \d+/g)].map((m) => m[1]);
for (const f of fs.existsSync(heroDir) ? fs.readdirSync(heroDir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)) : []) {
  const name = heroNames.find((n) => slug(n) === slug(f.replace(/\.[^.]+$/, '')));
  if (name) mine[name] = `/heroes/${encodeURIComponent(f)}`;
  else console.log(`No character matches: ${f}`);
}
fs.writeFileSync(path.join(root, 'src', 'my-photos.json'), JSON.stringify(mine, null, 1) + '\n');

const missing = players.filter((p) => !mine[p.name] && !wiki[p.id]);
fs.writeFileSync(path.join(root, 'players-without-photo.txt'), missing.map((p) => `${slug(p.name)}.jpg  (${p.name}, ${p.actualTeam})`).join('\n') + '\n');
console.log(`${Object.keys(mine).length} of your photos used, ${missing.length} players still have none.`);
if (files.size) console.log(`No player matches: ${[...files.values()].join(', ')}`);
