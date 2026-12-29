// Adds to src/photos.json by searching Wikimedia Commons (free licences only) for players who
// have no Wikipedia photo. A file must name the player and be about cricket to be accepted.
// Usage: node scripts/search-photos.cjs   (run after fetch-photos.cjs)
const fs = require('fs');
const path = require('path');
const players = require('../src/players.json');
const out = path.join(__dirname, '..', 'src', 'photos.json');
const photos = require(out);

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const plain = (html = '') => html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const words = (text) => ` ${text.toLowerCase().replace(/[^a-z]+/g, ' ')} `;

async function search(name) {
  const url = `https://commons.wikimedia.org/w/api.php?${new URLSearchParams({
    action: 'query', format: 'json', generator: 'search', gsrnamespace: '6', gsrlimit: '10', gsrsearch: `"${name}"`,
    prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiurlwidth: '500',
  })}`;
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, { headers: { 'User-Agent': 'auction-photo-build/1.0' } }).catch(() => ({ ok: false, status: 'no connection' }));
    if (response.ok) return Object.values((await response.json()).query?.pages ?? {}).sort((a, b) => a.index - b.index);
    if (attempt === 5) throw new Error(`${response.status} from Commons`);
    await wait(attempt * 15000);
  }
}

(async () => {
  for (const player of players.filter((p) => !photos[p.id])) {
    const hit = (await search(player.name)).find((page) => {
      const info = page.imageinfo?.[0];
      const meta = info?.extmetadata;
      return info?.mime === 'image/jpeg' && words(page.title).includes(words(player.name))
        && /cricket|ipl|premier league|T20/i.test(`${meta?.Categories?.value} ${meta?.ImageDescription?.value}`);
    });
    if (hit) {
      const info = hit.imageinfo[0];
      photos[player.id] = {
        src: info.thumburl,
        page: info.descriptionurl,
        author: plain(info.extmetadata.Artist?.value).slice(0, 60) || 'Wikimedia Commons',
        licence: plain(info.extmetadata.LicenseShortName?.value) || 'free licence',
      };
      console.log(`${player.name} -> ${hit.title}`);
      fs.writeFileSync(out, JSON.stringify(photos, null, 1) + '\n');
    }
    await wait(1500);
  }
  console.log(`${Object.keys(photos).length} of ${players.length} players have a photo`);
})();
