// Builds src/vehicles.json: cars and bikes with freely licensed photos from Wikipedia / Wikimedia Commons.
// Usage: node scripts/build-vehicles.cjs
// Power (hp) and top speed (km/h) are approximate, and the opening price (₹ crore) is a game value.
const fs = require('fs');
const path = require('path');

// Wikipedia title | country | type | hp | top speed | opening price. The brand is the first word unless given as "Brand: title".
const CARS = `
Ferrari F40|Italy|Supercar|471|324|12
Ferrari F50|Italy|Supercar|512|325|14
Enzo Ferrari (automobile)=Ferrari: Enzo|Italy|Hypercar|651|355|15
LaFerrari=Ferrari: LaFerrari|Italy|Hypercar|950|350|16
Ferrari SF90 Stradale|Italy|Supercar|986|340|7
Ferrari 488|Italy|Supercar|661|330|4
Ferrari F8|Italy|Supercar|710|340|4.5
Ferrari 458|Italy|Supercar|562|325|3.5
Ferrari Testarossa|Italy|Classic|385|290|3
Ferrari 250 GTO|Italy|Classic|296|280|20
Ferrari 812 Superfast|Italy|Sports|789|340|5
Ferrari Roma|Italy|Sports|612|320|3.8
Ferrari Purosangue|Italy|SUV|715|310|10
Lamborghini Miura|Italy|Classic|380|285|10
Lamborghini Countach|Italy|Classic|449|295|6
Lamborghini Diablo|Italy|Supercar|485|325|4
Lamborghini Murciélago|Italy|Supercar|572|330|3.5
Lamborghini Gallardo|Italy|Supercar|493|310|2
Lamborghini Aventador|Italy|Supercar|690|350|6
Lamborghini Huracán|Italy|Supercar|602|325|3.5
Lamborghini Revuelto|Italy|Hypercar|1001|350|9
Lamborghini Urus|Italy|SUV|641|305|4
Maserati MC20|Italy|Supercar|621|325|3.6
Maserati GranTurismo|Italy|Sports|454|300|2.5
Alfa Romeo Giulia (952)=Alfa Romeo: Giulia|Italy|Sedan|505|307|1.4
Alfa Romeo 4C|Italy|Sports|237|258|0.9
Fiat 500 (2007)=Fiat: 500|Italy|Hatchback|99|182|0.3
Pagani Zonda|Italy|Hypercar|602|345|14
Pagani Huayra|Italy|Hypercar|720|370|15
Pagani Utopia|Italy|Hypercar|852|350|16
Lancia Stratos|Italy|Classic|190|230|4
Bugatti Veyron|France|Hypercar|987|407|15
Bugatti Chiron|France|Hypercar|1479|420|18
Bugatti EB 110|France|Classic|553|343|12
Alpine A110 (2017)=Alpine: A110|France|Sports|249|250|0.9
Peugeot 205|France|Hatchback|128|206|0.3
Renault 5|France|Classic|108|185|0.3
Citroën DS|France|Classic|109|170|0.5
Porsche 911|Germany|Sports|443|308|2
Porsche 918 Spyder|Germany|Hypercar|875|345|14
Porsche Carrera GT|Germany|Supercar|603|330|10
Porsche 959|Germany|Classic|444|317|9
Porsche Taycan|Germany|Electric|751|260|1.8
Porsche Cayenne|Germany|SUV|348|248|1.4
Porsche Panamera|Germany|Sedan|348|272|1.7
Porsche 718 Cayman|Germany|Sports|295|275|1.3
BMW M3|Germany|Sedan|473|290|1.3
BMW M5|Germany|Sedan|600|305|2
BMW M1|Germany|Classic|273|260|5
BMW i8|Germany|Electric|369|250|2.2
BMW X5|Germany|SUV|335|243|1
BMW Z4|Germany|Sports|382|250|0.9
BMW 3 Series|Germany|Sedan|255|250|0.6
BMW 7 Series|Germany|Luxury|375|250|1.8
Mercedes-Benz 300 SL|Germany|Classic|212|250|14
Mercedes-AMG GT|Germany|Sports|523|312|2.7
Mercedes-Benz SLR McLaren|Germany|Supercar|617|334|5
Mercedes-Benz SLS AMG|Germany|Supercar|563|317|4
Mercedes-AMG One|Germany|Hypercar|1049|352|18
Mercedes-Benz G-Class|Germany|SUV|577|220|2.6
Mercedes-Benz S-Class|Germany|Luxury|429|250|1.8
Mercedes-Benz E-Class|Germany|Sedan|255|250|0.8
Audi R8|Germany|Supercar|602|330|2.7
Audi Quattro|Germany|Classic|197|222|1
Audi TT|Germany|Sports|228|250|0.6
Audi RS 6|Germany|Sedan|591|305|2.2
Audi e-tron GT|Germany|Electric|637|250|1.7
Volkswagen Golf GTI=Volkswagen: Golf GTI|Germany|Hatchback|241|250|0.5
Volkswagen Beetle|Germany|Classic|40|130|0.3
Volkswagen Polo|Germany|Hatchback|108|190|0.3
McLaren F1|United Kingdom|Hypercar|618|386|20
McLaren P1|United Kingdom|Hypercar|903|350|15
McLaren 720S|United Kingdom|Supercar|710|341|4.7
McLaren Senna|United Kingdom|Hypercar|789|335|10
McLaren Artura|United Kingdom|Supercar|671|330|5
Aston Martin DB5|United Kingdom|Classic|282|233|7
Aston Martin DB11|United Kingdom|Sports|600|322|3.3
Aston Martin Vantage (2018)=Aston Martin: Vantage|United Kingdom|Sports|503|314|3
Aston Martin DBX|United Kingdom|SUV|542|291|3.8
Aston Martin Valkyrie|United Kingdom|Hypercar|1139|355|18
Rolls-Royce Phantom VIII=Rolls-Royce: Phantom|United Kingdom|Luxury|563|250|9.5
Rolls-Royce Ghost|United Kingdom|Luxury|563|250|7
Rolls-Royce Cullinan|United Kingdom|SUV|563|250|7
Rolls-Royce Spectre|United Kingdom|Electric|577|250|7.5
Bentley Continental GT|United Kingdom|Luxury|626|333|4
Bentley Bentayga|United Kingdom|SUV|542|290|4
Jaguar E-Type|United Kingdom|Classic|265|241|2.5
Jaguar XJ220|United Kingdom|Supercar|542|349|5
Jaguar F-Type|United Kingdom|Sports|444|300|1.3
Land Rover Defender|United Kingdom|SUV|395|209|1
Range Rover|United Kingdom|SUV|523|250|2.4
Lotus Elise|United Kingdom|Sports|217|234|0.8
Lotus Evija|United Kingdom|Electric|1973|350|17
Mini Hatch=Mini: Hatch|United Kingdom|Hatchback|189|235|0.5
Ariel Atom|United Kingdom|Sports|320|250|1.2
Ford GT|United States|Supercar|647|348|7
Ford GT40|United States|Classic|380|322|18
Ford Mustang|United States|Sports|450|250|0.8
Ford F-Series=Ford: F-150|United States|Pickup|400|180|0.8
Ford Bronco|United States|SUV|330|180|0.9
Chevrolet Corvette (C8)=Chevrolet: Corvette|United States|Supercar|495|312|1.5
Chevrolet Camaro|United States|Sports|455|290|0.8
Dodge Viper|United States|Sports|645|332|2
Dodge Challenger|United States|Sports|717|320|1.2
Dodge Charger (1966)=Dodge: Charger (classic)|United States|Classic|425|225|1.5
Shelby Cobra=Shelby: Cobra|United States|Classic|425|264|8
Tesla Model S|United States|Electric|1020|322|1.6
Tesla Model 3|United States|Electric|510|261|0.6
Tesla Model X|United States|Electric|1020|262|1.7
Tesla Model Y|United States|Electric|384|217|0.7
Tesla Cybertruck|United States|Pickup|845|209|1.4
Cadillac Escalade|United States|SUV|420|180|1.5
Hummer H1|United States|SUV|300|134|1.3
Jeep Wrangler|United States|SUV|285|180|0.7
GMC Hummer EV|United States|Pickup|1000|171|1.6
Hennessey Venom GT|United States|Hypercar|1244|435|12
SSC Tuatara|United States|Hypercar|1750|455|16
Nissan GT-R|Japan|Sports|565|315|2.1
Nissan Skyline GT-R|Japan|Classic|276|250|1.5
Nissan Fairlady Z|Japan|Sports|400|250|0.9
Nissan Patrol|Japan|SUV|400|210|1
Toyota Supra|Japan|Sports|382|250|0.9
Toyota 2000GT|Japan|Classic|150|217|8
Toyota AE86|Japan|Classic|128|200|0.5
Toyota Land Cruiser|Japan|SUV|409|210|2.1
Toyota Fortuner|Japan|SUV|201|180|0.5
Toyota Hilux|Japan|Pickup|201|175|0.4
Toyota Camry|Japan|Sedan|227|210|0.5
Toyota Prius|Japan|Hatchback|194|180|0.4
Toyota Innova|Japan|MPV|172|170|0.3
Lexus LFA|Japan|Supercar|553|325|8
Lexus LC|Japan|Sports|471|270|2.3
Lexus LX|Japan|SUV|409|210|2.8
Honda NSX|Japan|Supercar|573|308|2.5
Honda S2000|Japan|Sports|237|241|0.7
Honda Civic Type R|Japan|Hatchback|315|275|0.8
Honda City|Japan|Sedan|119|190|0.3
Mazda RX-7|Japan|Classic|276|250|0.9
Mazda MX-5|Japan|Sports|181|219|0.5
Mazda 787B|Japan|Race car|700|350|14
Subaru Impreza|Japan|Sedan|305|255|0.6
Mitsubishi Lancer Evolution|Japan|Sedan|291|250|0.8
Mitsubishi Pajero|Japan|SUV|187|180|0.5
Suzuki Jimny|Japan|SUV|101|145|0.3
Suzuki Swift|Japan|Hatchback|89|170|0.3
Hyundai Creta|South Korea|SUV|158|195|0.3
Hyundai Ioniq 5 N=Hyundai: Ioniq 5 N|South Korea|Electric|641|260|0.9
Kia Stinger|South Korea|Sedan|365|270|0.8
Genesis G90=Genesis: G90|South Korea|Luxury|409|250|1.5
Mahindra Thar|India|SUV|150|155|0.3
Mahindra Scorpio|India|SUV|172|165|0.3
Mahindra XUV700|India|SUV|197|200|0.3
Tata Nano|India|Hatchback|38|105|0.3
Tata Nexon|India|SUV|118|180|0.3
Tata Safari|India|SUV|168|175|0.3
Hindustan Ambassador|India|Classic|74|145|0.3
Maruti 800=Maruti: 800|India|Classic|37|144|0.3
Volvo XC90|Sweden|SUV|455|210|1
Volvo P1800|Sweden|Classic|115|190|0.6
Koenigsegg Agera|Sweden|Hypercar|1160|430|16
Koenigsegg Regera|Sweden|Hypercar|1500|410|18
Koenigsegg Jesko|Sweden|Hypercar|1578|480|19
Koenigsegg Gemera|Sweden|Hypercar|1381|400|15
Rimac Nevera|Croatia|Electric|1888|412|17
Spyker C8|Netherlands|Sports|400|300|2.5
W Motors Lykan HyperSport=W Motors: Lykan HyperSport|United Arab Emirates|Hypercar|770|395|17
BYD Seal|China|Electric|523|180|0.5
Yangwang U9=Yangwang: U9|China|Electric|1287|391|2.5
`;

const BIKES = `
Ducati Panigale V4|Italy|Superbike|214|299|0.7
Ducati 1299|Italy|Superbike|205|299|0.6
Ducati 916|Italy|Classic|114|260|0.6
Ducati Monster|Italy|Naked|111|225|0.3
Ducati Diavel|Italy|Cruiser|162|270|0.5
Ducati Multistrada|Italy|Adventure|170|270|0.4
Ducati Streetfighter|Italy|Naked|208|275|0.6
Ducati Scrambler|Italy|Retro|73|200|0.3
Ducati Desmosedici RR|Italy|Superbike|200|302|1.5
Ducati Hypermotard|Italy|Supermoto|114|225|0.4
MV Agusta F4 series=MV Agusta: F4|Italy|Superbike|205|305|0.8
MV Agusta Brutale series=MV Agusta: Brutale|Italy|Naked|208|300|0.6
Aprilia RSV4|Italy|Superbike|217|305|0.6
Aprilia Tuono|Italy|Naked|175|280|0.5
Aprilia RS 660|Italy|Sports|100|220|0.35
Moto Guzzi V7|Italy|Retro|65|180|0.3
Vespa 946=Vespa: 946|Italy|Scooter|12|100|0.3
Benelli TNT 600=Benelli: TNT 600|Italy|Naked|85|210|0.3
Bimota Tesi 3D=Bimota: Tesi 3D|Italy|Superbike|95|225|0.7
BMW S1000RR|Germany|Superbike|205|303|0.6
BMW R1250GS|Germany|Adventure|134|225|0.45
BMW K1600|Germany|Touring|160|220|0.6
BMW R nineT|Germany|Retro|109|215|0.4
BMW R 18|Germany|Cruiser|91|180|0.5
BMW HP4|Germany|Superbike|212|300|1.6
BMW G310R|Germany|Naked|34|145|0.3
Honda CBR1000RR|Japan|Superbike|214|299|0.6
Honda RC213V-S|Japan|Superbike|159|280|2
Honda Gold Wing|Japan|Touring|125|180|0.6
Honda Africa Twin|Japan|Adventure|101|195|0.35
Honda CB750|Japan|Classic|67|200|0.4
Honda Super Cub|Japan|Scooter|9|90|0.3
Honda VFR750R|Japan|Classic|118|270|0.7
Honda CB650R|Japan|Naked|94|230|0.3
Honda Rebel series=Honda: Rebel 1100|Japan|Cruiser|87|180|0.3
Yamaha YZF-R1|Japan|Superbike|197|299|0.5
Yamaha YZF-R6|Japan|Sports|117|260|0.4
Yamaha YZF-R15|Japan|Sports|18|140|0.3
Yamaha VMAX|Japan|Cruiser|197|220|0.55
Yamaha MT-09|Japan|Naked|117|225|0.35
Yamaha RD350|Japan|Classic|39|170|0.3
Yamaha RX 100|Japan|Classic|11|100|0.3
Yamaha XSR900=Yamaha: XSR900|Japan|Retro|117|220|0.35
Suzuki Hayabusa|Japan|Sports|187|299|0.55
Suzuki GSX-R1000|Japan|Superbike|199|299|0.5
Suzuki GSX-R750|Japan|Sports|148|285|0.4
Suzuki Katana|Japan|Retro|150|240|0.35
Suzuki V-Strom 1000=Suzuki: V-Strom|Japan|Adventure|106|210|0.3
Suzuki Boulevard M109R|Japan|Cruiser|127|220|0.4
Kawasaki Ninja H2|Japan|Superbike|228|337|1
Kawasaki Ninja ZX-10R|Japan|Superbike|200|299|0.55
Kawasaki Ninja ZX-6R|Japan|Sports|128|260|0.4
Kawasaki Ninja ZX-14=Kawasaki: Ninja ZX-14R|Japan|Sports|207|299|0.6
Kawasaki Ninja 300|Japan|Sports|39|180|0.3
Kawasaki Z1000|Japan|Naked|142|250|0.4
Kawasaki Z900|Japan|Naked|123|240|0.3
Kawasaki Versys 1000|Japan|Adventure|118|215|0.35
Kawasaki W800|Japan|Retro|47|165|0.3
Harley-Davidson Sportster|United States|Cruiser|90|180|0.4
Harley-Davidson Fat Boy=Harley-Davidson: Fat Boy|United States|Cruiser|93|180|0.5
Harley-Davidson Softail|United States|Cruiser|93|180|0.45
Harley-Davidson Street 750|United States|Cruiser|57|160|0.3
Harley-Davidson VRSC=Harley-Davidson: V-Rod|United States|Cruiser|125|225|0.5
Harley-Davidson LiveWire|United States|Electric|105|177|0.6
Harley-Davidson CVO|United States|Touring|115|180|0.9
Indian Scout (motorcycle)=Indian: Scout|United States|Cruiser|100|200|0.35
Indian Chief (motorcycle)=Indian: Chief|United States|Cruiser|89|180|0.5
Buell 1125R|United States|Sports|146|260|0.4
Zero SR/F|United States|Electric|110|200|0.35
Triumph Bonneville|United Kingdom|Retro|79|185|0.35
Triumph Speed Triple|United Kingdom|Naked|178|250|0.45
Triumph Daytona 675|United Kingdom|Sports|126|265|0.4
Triumph Rocket 3|United Kingdom|Cruiser|165|220|0.6
Triumph Tiger 900=Triumph: Tiger 900|United Kingdom|Adventure|94|195|0.35
Norton Commando|United Kingdom|Classic|60|185|0.5
Brough Superior SS100|United Kingdom|Classic|45|160|2.5
Vincent Black Shadow|United Kingdom|Classic|55|200|3
BSA Gold Star|United Kingdom|Classic|42|170|0.6
KTM 1290 Super Duke R|Austria|Naked|177|270|0.55
KTM 390 series=KTM: 390 Duke|Austria|Naked|44|170|0.3
KTM 1190 Adventure|Austria|Adventure|148|250|0.45
Husqvarna Vitpilen 401=Husqvarna: Vitpilen 401|Austria|Retro|43|165|0.3
Royal Enfield Bullet|India|Classic|27|130|0.3
Royal Enfield Classic|India|Retro|20|120|0.3
Royal Enfield Himalayan|India|Adventure|40|150|0.3
Royal Enfield Interceptor 650=Royal Enfield: Interceptor 650|India|Retro|47|170|0.3
Bajaj Pulsar|India|Sports|40|154|0.3
Hero Splendor|India|Commuter|8|90|0.3
TVS Apache|India|Sports|34|163|0.3
Jawa 250|Czech Republic|Classic|17|125|0.3
Energica Ego|Italy|Electric|145|240|0.5
Arch KRGT-1|United States|Cruiser|124|220|0.9
Confederate Wraith=Confederate: Wraith|United States|Naked|125|260|1.2
Lightning LS-218|United States|Electric|200|350|0.8
Ural (motorcycle)=Ural: Sidecar|Russia|Classic|41|110|0.3
`;

const rows = (kind, text) => text.trim().split('\n').map((line) => {
  const [name, country, type, hp, speed, base] = line.split('|');
  const [title, shown] = name.split('=');
  let brand, model;
  if (shown) [brand, model] = shown.split(': ');
  else {
    brand = ['Alfa Romeo', 'Aston Martin', 'Land Rover', 'MV Agusta', 'Royal Enfield', 'Moto Guzzi'].find((b) => title.startsWith(b)) ?? title.split(' ')[0];
    model = title.slice(brand.length).trim() || title;
    if (title === 'Range Rover') [brand, model] = ['Land Rover', 'Range Rover'];
  }
  const full = model.startsWith(brand) ? model : `${brand} ${model}`;
  const id = `${kind}-${full.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
  return { title, id, kind, name: full, brand, country, type, hp: Number(hp), speed: Number(speed), base: Number(base) };
});

async function api(host, params) {
  const url = `https://${host}/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', ...params })}`;
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, { headers: { 'User-Agent': 'auction-photo-build/1.0' } });
    if (response.ok) return (await response.json()).query;
    if (attempt === 4) throw new Error(`${response.status} from ${host}`);
    await new Promise((done) => setTimeout(done, attempt * 5000));
  }
}

const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));
const plain = (html = '') => html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

(async () => {
  const all = [...rows('car', CARS), ...rows('bike', BIKES)];
  const found = [];
  for (const batch of chunks(all, 40)) {
    const q = await api('en.wikipedia.org', {
      redirects: 1, prop: 'pageimages', piprop: 'thumbnail|name', pithumbsize: 500, pilimit: 50, pilicense: 'free',
      titles: batch.map((v) => v.title).join('|'),
    });
    const moved = Object.fromEntries([...(q.normalized ?? []), ...(q.redirects ?? [])].map((m) => [m.from, m.to]));
    const pages = Object.fromEntries(Object.values(q.pages).map((p) => [p.title, p]));
    for (const vehicle of batch) {
      let at = vehicle.title;
      for (let hop = 0; moved[at] && hop < 3; hop++) at = moved[at];
      const page = pages[at];
      if (page?.thumbnail && !/logo|\.svg/i.test(page.pageimage)) found.push({ vehicle, src: page.thumbnail.source, file: `File:${page.pageimage}` });
    }
  }

  const info = {};
  for (const batch of chunks(found, 40)) {
    const q = await api('commons.wikimedia.org', { prop: 'imageinfo', iiprop: 'extmetadata|url', titles: batch.map((f) => f.file).join('|') });
    const moved = Object.fromEntries((q.normalized ?? []).map((m) => [m.to, m.from]));
    for (const page of Object.values(q.pages)) if (page.imageinfo) info[moved[page.title] ?? page.title] = page.imageinfo[0];
  }

  const out = [];
  for (const { vehicle, src, file } of found) {
    const meta = info[file]?.extmetadata;
    if (!meta) continue; // no licence information, so no credit is possible
    const { title, ...v } = vehicle;
    out.push({
      ...v,
      photo: {
        src: src.split('?')[0], page: info[file].descriptionurl,
        author: plain(meta.Artist?.value).slice(0, 60) || 'Wikimedia Commons',
        licence: plain(meta.LicenseShortName?.value) || 'free licence',
      },
    });
  }
  fs.writeFileSync(path.join(__dirname, '..', 'src', 'vehicles.json'), JSON.stringify(out, null, 1) + '\n');
  const have = new Set(out.map((v) => v.id));
  console.log(`${out.filter((v) => v.kind === 'car').length} cars, ${out.filter((v) => v.kind === 'bike').length} bikes`);
  console.log('No photo:', all.filter((v) => !have.has(v.id)).map((v) => v.title).join('; '));
  for (const v of out) console.log(`${v.id} <- ${decodeURIComponent(v.photo.src.split('/').pop()).slice(0, 70)}`);
})();
