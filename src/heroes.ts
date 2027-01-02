// The Marvel auction. The scores and prices are made up for this game, not official figures.
export type Side = 'Hero' | 'Villain' | 'Anti-hero';
export type Hero = {
  id: string; kind: 'marvel'; name: string; side: Side; power: string;
  strength: number; speed: number; intelligence: number; fighting: number;
  /** Opening price in the game, in crore. */
  base: number;
};

type Row = [name: string, power: string, strength: number, speed: number, intelligence: number, fighting: number];

const HEROES: Row[] = [
  ['Iron Man', 'Powered armour', 85, 80, 98, 70], ['Captain America', 'Super soldier', 70, 65, 80, 98],
  ['Thor', 'God of thunder', 98, 85, 70, 90], ['Hulk', 'Rage strength', 100, 65, 60, 75],
  ['Black Widow', 'Master spy', 35, 55, 85, 95], ['Hawkeye', 'Perfect aim', 30, 45, 70, 90],
  ['Spider-Man', 'Spider powers', 75, 85, 90, 80], ['Black Panther', 'Vibranium suit', 70, 75, 92, 94],
  ['Doctor Strange', 'Sorcery', 45, 60, 96, 65], ['Captain Marvel', 'Cosmic energy', 97, 95, 70, 78],
  ['Scarlet Witch', 'Chaos magic', 92, 70, 80, 60], ['Vision', 'Density control', 88, 80, 95, 68],
  ['Ant-Man', 'Size changing', 60, 50, 85, 55], ['Wasp', 'Shrinking and flight', 45, 78, 82, 62],
  ['Falcon', 'Winged flight', 40, 75, 68, 78], ['War Machine', 'Heavy armour', 82, 72, 70, 74],
  ['Winter Soldier', 'Cyborg arm', 68, 60, 65, 94], ['Star-Lord', 'Element blasters', 40, 55, 70, 72],
  ['Gamora', 'Living weapon', 68, 72, 72, 97], ['Drax', 'Brute force', 80, 45, 35, 85],
  ['Rocket Raccoon', 'Weapons genius', 25, 55, 92, 70], ['Groot', 'Regrowth', 85, 30, 50, 60],
  ['Mantis', 'Empathy', 30, 45, 65, 50], ['Nebula', 'Cybernetics', 65, 65, 75, 88],
  ['Shang-Chi', 'Martial arts', 55, 75, 70, 100], ['She-Hulk', 'Gamma strength', 94, 60, 85, 70],
  ['Ms. Marvel', 'Stretching', 65, 50, 70, 55], ['Moon Knight', 'Lunar avatar', 60, 60, 72, 90],
  ['Daredevil', 'Radar sense', 40, 65, 75, 95], ['Luke Cage', 'Unbreakable skin', 82, 40, 60, 72],
  ['Jessica Jones', 'Super strength', 75, 55, 72, 55], ['Iron Fist', 'Chi punch', 60, 68, 62, 96],
  ['Nick Fury', 'Spymaster', 30, 40, 94, 86], ['Wolverine', 'Healing and claws', 70, 60, 68, 97],
  ['Cyclops', 'Optic blasts', 45, 50, 78, 82], ['Jean Grey', 'Telepathy', 90, 72, 85, 62],
  ['Storm', 'Weather control', 85, 75, 78, 72], ['Professor X', 'Mind control', 20, 15, 100, 40],
  ['Beast', 'Agile genius', 70, 65, 95, 75], ['Rogue', 'Power absorption', 85, 70, 68, 76],
  ['Gambit', 'Charged cards', 45, 65, 70, 84], ['Iceman', 'Ice control', 72, 60, 65, 55],
  ['Colossus', 'Steel body', 92, 40, 55, 70], ['Nightcrawler', 'Teleporting', 45, 95, 68, 80],
  ['Kitty Pryde', 'Phasing', 30, 55, 85, 72], ['Psylocke', 'Psychic blade', 45, 72, 72, 94],
  ['Cable', 'Time soldier', 72, 55, 88, 86], ['Jubilee', 'Firework blasts', 30, 55, 55, 58],
  ['Mister Fantastic', 'Elastic body', 55, 45, 100, 55], ['Invisible Woman', 'Force fields', 70, 55, 90, 65],
  ['Human Torch', 'Living flame', 75, 90, 65, 60], ['The Thing', 'Rock body', 95, 35, 60, 82],
  ['Silver Surfer', 'Power cosmic', 98, 100, 85, 60], ['Nova', 'Nova Force', 85, 95, 65, 68],
  ['Adam Warlock', 'Cosmic being', 92, 88, 85, 68], ['Quicksilver', 'Super speed', 40, 100, 60, 58],
  ['Okoye', 'Spear master', 40, 60, 72, 95], ['Shuri', 'Inventor', 40, 55, 98, 68],
  ['Wong', 'Sorcery', 40, 40, 82, 72], ['Valkyrie', 'Asgardian warrior', 82, 65, 65, 94],
  ['Yelena Belova', 'Widow training', 40, 62, 82, 94], ['Red Guardian', 'Soviet super soldier', 78, 50, 55, 85],
  ['Kate Bishop', 'Trick arrows', 30, 52, 72, 86], ['Echo', 'Copies movement', 45, 60, 72, 92],
  ['America Chavez', 'Star portals', 80, 75, 60, 62], ['Monica Rambeau', 'Light form', 72, 95, 85, 66],
  ['Ironheart', 'Home-built armour', 78, 74, 96, 55], ['Rescue', 'Rescue armour', 74, 70, 90, 55],
  ['Heimdall', 'All-seeing', 80, 55, 90, 85], ['Odin', 'All-father', 99, 70, 95, 85],
  ['Sif', 'Asgardian blade', 78, 70, 70, 95], ['M’Baku', 'Mountain warrior', 82, 55, 75, 90],
  ['Nakia', 'War Dog', 38, 62, 85, 88], ['Korg', 'Rock body', 88, 30, 50, 65],
  ['Yondu', 'Whistle arrow', 55, 55, 75, 85], ['Maria Hill', 'Agent', 30, 42, 85, 78],
  ['Phil Coulson', 'Field agent', 28, 40, 85, 70], ['Peggy Carter', 'Founding agent', 35, 50, 90, 88],
  ['Hank Pym', 'Pym particles', 45, 40, 100, 50], ['Sersi', 'Transmutation', 75, 65, 85, 68],
  ['Ikaris', 'Cosmic flight', 95, 92, 75, 85], ['Thena', 'Cosmic weapons', 82, 80, 75, 98],
  ['Makkari', 'Eternal speed', 55, 100, 75, 75], ['Hercules', 'God of strength', 98, 72, 55, 90],
  ['Mighty Thor', 'Mjolnir', 95, 82, 85, 85], ['Ancient One', 'Sorcerer Supreme', 60, 65, 98, 90],
  ['Mordo', 'Mystic arts', 55, 60, 82, 84], ['Clea', 'Dark magic', 70, 65, 88, 70],
  ['Ajak', 'Healing', 60, 60, 92, 70], ['Gilgamesh', 'Crushing fists', 96, 55, 60, 92],
  ['Kingo', 'Energy bolts', 60, 65, 70, 80], ['Phastos', 'Invention', 55, 50, 100, 65],
  ['Druig', 'Mind control', 45, 50, 90, 60], ['Sprite', 'Illusions', 30, 55, 82, 45],
  ['Ayo', 'Dora Milaje', 45, 65, 75, 94], ['Khonshu', 'Moon god', 90, 80, 92, 70],
  ['Wonder Man', 'Ionic power', 88, 72, 55, 62],
  ['Isaiah Bradley', 'Super soldier', 72, 62, 70, 90], ['Mobius', 'Time agent', 35, 45, 94, 82],
  ['Hunter B-15', 'Time baton', 55, 65, 75, 88], ['Eitri', 'Weapon forge', 85, 40, 95, 55],
  ['Fandral', 'Asgardian sword', 72, 70, 65, 90], ['Volstagg', 'Asgardian axe', 88, 45, 55, 82],
  ['Hogun', 'Asgardian mace', 74, 65, 70, 92], ['Ramonda', 'Queen of Wakanda', 35, 45, 95, 65],
  ['T’Chaka', 'Panther habit', 70, 65, 85, 88], ['Layla El-Faouly', 'Scarlet Scarab', 70, 72, 82, 78],
  ['Dane Whitman', 'Ebony Blade', 72, 62, 85, 78], ['Mar-Vell', 'Light-speed tech', 72, 75, 98, 65],
  ['Jimmy Woo', 'Card tricks', 28, 45, 75, 70],
];

const ANTI_HEROES: Row[] = [
  ['Deadpool', 'Healing factor', 65, 65, 60, 96], ['Venom', 'Alien symbiote', 92, 72, 65, 75],
  ['Punisher', 'Firearms expert', 40, 45, 72, 95], ['Ghost Rider', 'Hellfire', 92, 80, 55, 70],
  ['Blade', 'Vampire hunter', 68, 70, 68, 96], ['Elektra', 'Twin sai', 42, 68, 68, 95],
  ['Namor', 'Ruler of the sea', 92, 80, 72, 80], ['Black Cat', 'Bad luck', 35, 68, 72, 78],
  ['Morbius', 'Living vampire', 65, 75, 85, 55], ['X-23', 'Twin claws', 60, 68, 68, 94],
  ['Emma Frost', 'Diamond skin', 72, 45, 92, 58], ['Sentry', 'Golden power', 100, 98, 70, 65],
  ['US Agent', 'Super soldier', 74, 65, 55, 90], ['Ghost', 'Phasing', 55, 70, 75, 85],
  ['Agatha Harkness', 'Witchcraft', 72, 55, 95, 65], ['Sylvie', 'Enchantment', 68, 70, 88, 84],
  ['Attuma', 'Talokan warrior', 85, 65, 60, 92], ['Skaar', 'Gamma blood', 90, 60, 45, 60], ['Titania', 'Super strength', 86, 55, 40, 58],
  ['Red Hulk', 'Gamma rage', 100, 62, 82, 78], ['Yon-Rogg', 'Kree training', 70, 70, 80, 94],
  ['Ravonna Renslayer', 'Time judge', 45, 55, 92, 78], ['W’Kabi', 'War rhino', 60, 55, 68, 86],
];

const VILLAINS: Row[] = [
  ['Thanos', 'Titan warlord', 99, 70, 96, 90], ['Loki', 'Illusions', 72, 60, 95, 70],
  ['Ultron', 'Killer machine', 90, 80, 98, 72], ['Doctor Doom', 'Science and sorcery', 85, 60, 100, 82],
  ['Magneto', 'Magnetism', 92, 70, 95, 68], ['Green Goblin', 'Glider and bombs', 70, 68, 90, 65],
  ['Doctor Octopus', 'Steel tentacles', 72, 45, 97, 60], ['Red Skull', 'Mastermind', 55, 45, 92, 78],
  ['Killmonger', 'Trained killer', 68, 68, 85, 95], ['Hela', 'Goddess of death', 97, 78, 80, 94],
  ['Galactus', 'World eater', 100, 75, 100, 55], ['Kang', 'Time travel', 75, 65, 99, 80],
  ['Kingpin', 'Crime boss', 70, 30, 88, 80], ['Mysterio', 'Tricks', 30, 35, 88, 45],
  ['Vulture', 'Flying rig', 55, 75, 85, 55], ['Sandman', 'Sand body', 82, 40, 40, 50],
  ['Electro', 'Lightning', 75, 85, 45, 45], ['Rhino', 'Armoured charge', 90, 45, 25, 55],
  ['Lizard', 'Reptile strength', 85, 60, 80, 55], ['Kraven', 'Hunter', 58, 65, 72, 90],
  ['Carnage', 'Wild symbiote', 93, 76, 55, 70], ['Mystique', 'Shape shifting', 40, 55, 85, 88],
  ['Apocalypse', 'Ancient mutant', 99, 75, 95, 80], ['Juggernaut', 'Unstoppable', 100, 40, 35, 65],
  ['Sabretooth', 'Feral claws', 75, 62, 50, 85], ['Dormammu', 'Dark dimension', 100, 70, 90, 60],
  ['Ego', 'Living planet', 96, 60, 85, 45], ['Ronan', 'Hammer of justice', 90, 55, 72, 84],
  ['Abomination', 'Gamma monster', 97, 55, 50, 75], ['Taskmaster', 'Copies any move', 45, 65, 75, 98],
  ['Zemo', 'Planner', 30, 45, 97, 75], ['Crossbones', 'Mercenary', 68, 50, 55, 88],
  ['Wenwu', 'Ten Rings', 92, 82, 88, 98], ['Gorr', 'God slayer', 95, 80, 75, 88],
  ['Surtur', 'Fire demon', 100, 45, 65, 75], ['High Evolutionary', 'Genetic science', 70, 55, 99, 60],
  ['Cassandra Nova', 'Telekinesis', 88, 65, 96, 70], ['Ulysses Klaue', 'Sonic cannon', 60, 45, 72, 68],
  ['Iron Monger', 'Giant armour', 90, 45, 88, 55], ['Whiplash', 'Energy whips', 65, 55, 92, 72],
  ['Malekith', 'Dark elf', 82, 62, 82, 78], ['Yellowjacket', 'Stinger suit', 60, 75, 90, 62],
  ['Kaecilius', 'Dark sorcery', 60, 62, 85, 82], ['Ebony Maw', 'Telekinesis', 70, 55, 96, 55],
  ['Proxima Midnight', 'Spear of the void', 80, 82, 70, 94], ['Corvus Glaive', 'Deathless blade', 78, 80, 75, 92],
  ['Cull Obsidian', 'Giant brute', 94, 45, 35, 80], ['Arthur Harrow', 'Judging staff', 50, 45, 88, 65],
  ['Ayesha', 'Golden rule', 45, 50, 85, 40], ['Korath', 'Cyber hunter', 62, 55, 68, 78],
  ['Dar-Benn', 'Quantum band', 82, 70, 70, 80],
  ['Bullseye', 'Never misses', 45, 68, 78, 98], ['Leader', 'Gamma mind', 55, 40, 100, 62],
  ['Shocker', 'Vibration gauntlet', 78, 55, 60, 72], ['Scorpion', 'Armed tail', 80, 62, 45, 82],
  ['Batroc', 'Savate kicks', 50, 70, 65, 90], ['Skurge', 'Executioner', 82, 55, 45, 84],
  ['Kurse', 'Cursed strength', 99, 55, 35, 85], ['He Who Remains', 'Master of time', 30, 90, 100, 60],
];

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
/** Most open at 1 crore; only the weaker characters open in lakhs. */
const price = (total: number) => (total >= 255 ? 1 : total >= 225 ? 0.5 : 0.2);

const build = (side: Side, rows: Row[]) => rows.map(([name, power, strength, speed, intelligence, fighting]): Hero => ({
  id: `hero-${slug(name)}`, kind: 'marvel', name, side, power, strength, speed, intelligence, fighting,
  base: price(strength + speed + intelligence + fighting),
}));

// Characters from the comics, Sony or older films who have not been in the MCU. They are not drawn,
// but rooms created earlier can still show and score them.
const NOT_MCU = new Set(['Storm', 'Rogue', 'Iceman', 'Colossus', 'Kitty Pryde', 'Psylocke', 'Cable', 'Jubilee', 'Nova',
  'Venom', 'Ghost Rider', 'Black Cat', 'Morbius', 'Emma Frost', 'Kraven', 'Carnage', 'Apocalypse']);

const everyone: Hero[] = [...build('Hero', HEROES), ...build('Anti-hero', ANTI_HEROES), ...build('Villain', VILLAINS)];
export const heroes = everyone.filter((h) => !NOT_MCU.has(h.name));
export const heroById = new Map(everyone.map((h) => [h.id, h]));
export const heroScore = (h: Hero) => h.strength + h.speed + h.intelligence + h.fighting;
