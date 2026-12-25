// Builds src/photos.json: freely licensed player photos from Wikipedia / Wikimedia Commons,
// with the author and licence each one must be credited with.
// Usage: node scripts/fetch-photos.cjs
const fs = require('fs');
const path = require('path');
const players = require('../src/players.json');

async function api(host, params) {
  const url = `https://${host}/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', ...params })}`;
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, { headers: { 'User-Agent': 'auction-photo-build/1.0' } });
    if (response.ok) return (await response.json()).query;
    if (attempt === 4) throw new Error(`${response.status} from ${host}`);
    await new Promise((done) => setTimeout(done, attempt * 5000));
  }
}

const chunks = (list) => Array.from({ length: Math.ceil(list.length / 50) }, (_, i) => list.slice(i * 50, i * 50 + 50));
const plain = (html = '') => html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** Looks up one article title per player; returns the ones that are a cricketer with a free photo. */
async function find(wanted) {
  const found = [];
  for (const batch of chunks(wanted)) {
    const q = await api('en.wikipedia.org', {
      redirects: 1, prop: 'pageimages|description', piprop: 'thumbnail|name', pithumbsize: 500, pilimit: 50, pilicense: 'free',
      titles: batch.map((w) => w.title).join('|'),
    });
    const moved = Object.fromEntries([...(q.normalized ?? []), ...(q.redirects ?? [])].map((m) => [m.from, m.to]));
    const pages = Object.fromEntries(Object.values(q.pages).map((p) => [p.title, p]));
    for (const { player, title } of batch) {
      let at = title;
      for (let hop = 0; moved[at] && hop < 3; hop++) at = moved[at];
      const page = pages[at];
      if (page?.thumbnail && /cricketer/i.test(page.description ?? '')) {
        found.push({ player, src: page.thumbnail.source, file: `File:${page.pageimage}`, about: page.description });
      }
    }
  }
  return found;
}

(async () => {
  const first = await find(players.map((player) => ({ player, title: player.name })));
  const have = new Set(first.map((f) => f.player.id));
  const second = await find(players.filter((p) => !have.has(p.id)).map((player) => ({ player, title: `${player.name} (cricketer)` })));
  const found = [...first, ...second];

  const info = {};
  for (const batch of chunks(found)) {
    const q = await api('commons.wikimedia.org', { prop: 'imageinfo', iiprop: 'extmetadata|url', titles: batch.map((f) => f.file).join('|') });
    const moved = Object.fromEntries((q.normalized ?? []).map((m) => [m.to, m.from]));
    for (const page of Object.values(q.pages)) if (page.imageinfo) info[moved[page.title] ?? page.title] = page.imageinfo[0];
  }

  const photos = {};
  for (const { player, src, file, about } of found) {
    const meta = info[file]?.extmetadata;
    if (!meta) continue; // no licence information, so no credit is possible
    photos[player.id] = {
      src,
      page: info[file].descriptionurl,
      author: plain(meta.Artist?.value).slice(0, 60) || 'Wikimedia Commons',
      licence: plain(meta.LicenseShortName?.value) || 'free licence',
    };
    console.log(`${player.name} (${player.country}) -> ${about}`);
  }
  fs.writeFileSync(path.join(__dirname, '..', 'src', 'photos.json'), JSON.stringify(photos, null, 1) + '\n');
  console.log(`${Object.keys(photos).length} of ${players.length} players have a photo`);
})();
