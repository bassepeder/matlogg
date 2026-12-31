import groups from './mvt-groups.json';

// A Matvaretabellen food falls back to its food group.

const BY_WORD: Record<string, string> = {
  ananas: '🍍',
  appelsin: '🍊',
  appelsiner: '🍊',
  aubergine: '🍆',
  avokado: '🥑',
  bacon: '🥓',
  bagels: '🥯',
  baguette: '🥖',
  banan: '🍌',
  bananer: '🍌',
  blåbær: '🫐',
  brokkoli: '🥦',
  brød: '🍞',
  chili: '🌶️',
  croissant: '🥐',
  druer: '🍇',
  egg: '🥚',
  eple: '🍎',
  epler: '🍎',
  fersken: '🍑',
  gulrot: '🥕',
  gulrøtter: '🥕',
  hamburger: '🍔',
  honning: '🍯',
  hvitløk: '🧄',
  hvitvin: '🍷',
  iskrem: '🍨',
  jordbær: '🍓',
  kalkun: '🍗',
  kirsebær: '🍒',
  kiwi: '🥝',
  klementin: '🍊',
  kokosnøtt: '🥥',
  krabbe: '🦀',
  kylling: '🍗',
  loff: '🍞',
  løk: '🧅',
  mais: '🌽',
  mango: '🥭',
  melon: '🍈',
  muffins: '🧁',
  nektarin: '🍑',
  nudler: '🍜',
  oliven: '🫒',
  olivenolje: '🫒',
  pannekaker: '🥞',
  paprika: '🫑',
  pasta: '🍝',
  peanøtter: '🥜',
  pizza: '🍕',
  pommes: '🍟',
  popcorn: '🍿',
  potet: '🥔',
  poteter: '🥔',
  pære: '🍐',
  pærer: '🍐',
  pølse: '🌭',
  reker: '🦐',
  ris: '🍚',
  rødvin: '🍷',
  sitron: '🍋',
  sitroner: '🍋',
  sjampinjong: '🍄',
  sjokolade: '🍫',
  smør: '🧈',
  sopp: '🍄',
  spaghetti: '🍝',
  sushi: '🍣',
  søtpotet: '🍠',
  taco: '🌮',
  te: '🍵',
  tomat: '🍅',
  tomater: '🍅',
  vafler: '🧇',
  vannmelon: '🍉',
  vin: '🍷',
  øl: '🍺',
};

// A longer id wins, like 4.3 (shellfish) over 4 (fish).
const BY_GROUP: Record<string, string> = {
  '1': '🥛',
  '1.4': '🧀',
  '2': '🥚',
  '3': '🥩',
  '3.1': '🍗',
  '3.5': '🥓',
  '3.7': '🍲',
  '4': '🐟',
  '4.3': '🦐',
  '5': '🌾',
  '5.3': '🥣',
  '5.5': '🍞',
  '5.6': '🍞',
  '5.7': '🍞',
  '5.8': '🍪',
  '5.9': '🥞',
  '5.10': '🍰',
  '5.12': '🥣',
  '6': '🥬',
  '7.1': '🍯',
  '7.2': '🍬',
  '7.3': '🍮',
  '7.4': '🍫',
  '8': '🧈',
  '8.2': '🫒',
  '8.3': '🥫',
  '9.1': '☕',
  '9.2': '🧃',
  '9.3': '🍺',
  '9.4': '🥤',
  '9.5': '🥛',
  '9.6': '💧',
  '10.5': '🍿',
  '10.6': '🥗',
  '10.7': '🧂',
  '10.9.1': '🥪',
  '10.9.2': '🍕',
  '10.9.3': '🥗',
  '10.9.4': '🍲',
  '10.10': '💊',
  '10.11': '🥫',
  '11': '🍼',
  '12': '🫘',
  '13': '🍎',
  '13.1': '🫐',
  '14': '🥜',
  '14.1': '🌱',
  '15': '🥔',
  '16': '🌿',
};

let groupOf: Map<string, string> | undefined;

function groupEmoji(id: string): string | undefined {
  groupOf ??= new Map(Object.entries(groups).flatMap(([group, ids]) => ids.map((i) => [`mvt:${i}`, group])));
  let group = groupOf.get(id);
  while (group) {
    if (BY_GROUP[group]) return BY_GROUP[group];
    group = group.includes('.') ? group.slice(0, group.lastIndexOf('.')) : undefined;
  }
  return undefined;
}

const STORAGE_KEY = 'matlogg.emoji';

export function emojiOn(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setEmojiOn(on: boolean) {
  try {
    if (on) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, '0');
  } catch {}
}

export function foodEmoji(name: string, id?: string): string | undefined {
  if (!emojiOn()) return undefined;
  const first = name.toLowerCase().match(/^\p{L}+/u)?.[0] ?? '';
  return BY_WORD[first] ?? (id ? groupEmoji(id) : undefined);
}

export const hasPicture = (image: string | undefined, name: string, id?: string) => !!image || !!foodEmoji(name, id);
