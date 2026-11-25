// One NOVA marker in the ingredient list makes a product ultra-processed.

const L = '\\p{L}';

const WORDS = [
  // Flavourings
  'aroma(?!tisk)',
  `(?<!${L})flavou?r(?:ing)?s?(?!${L})`,
  'smaksforsterker',
  'flavou?r enhancer',
  'glutamat',
  // Sugars and sweeteners
  'dekstrose',
  'dextrose',
  'druesukker',
  'stivelsessukker',
  `(?<!${L})glukose`,
  `(?<!${L})glucose`,
  `(?<!${L})fruktose`,
  `(?<!${L})fructose`,
  'maissirup',
  'corn syrup',
  'maltodekstrin',
  'maltodextrin',
  `(?<!${L})dekstrin`,
  `(?<!${L})dextrin`,
  'polydekstrose',
  'polydextrose',
  'inver[ts]?sukker',
  'invert sugar',
  'oligofruktose',
  'oligofructose',
  `(?<!${L})inulin`,
  'steviol',
  `(?<!${L})stevia`,
  'sukralose',
  'sucralose',
  'aspartam',
  'acesulfam',
  'sakkarin',
  'saccharin',
  'syklamat',
  'cyclamate',
  'maltitol',
  'sorbitol',
  'xylitol',
  'isomalt',
  'erytritol',
  'erythritol',
  'søtstoff',
  'søtningsstoff',
  'sweetener',
  // Emulsifiers, thickeners and stabilisers
  'emulgator',
  'emulsifier',
  'fortykningsmiddel',
  'thickener',
  'thickening agent',
  'stabilisator',
  'stabili[sz]er',
  'geleringsmiddel',
  'gelling agent',
  'konsistensmiddel',
  'lecitin',
  'lecithin',
  'mono-? og diglyserid',
  'mono-? and diglycerides',
  'monoglyserid',
  'monoglyceride',
  '(?:di|tri|poly)fosfat',
  '(?:di|tri|poly)phosphate',
  'guarkjernemel',
  'guar gum',
  'xant[ah]ngummi',
  'xanthan',
  'johannesbrødkjernemel',
  'locust bean gum',
  'karragenan',
  'carrageenan',
  `(?<!${L})pektin`,
  `(?<!${L})pectin`,
  `(?<!${L})agar(?!${L})`,
  `(?<!${L})alginat`,
  `(?<!${L})alginate`,
  'cellulose',
  'gummi arabicum',
  'gum arabic',
  'modifisert (?:mais|potet|hvete|tapioka)?stivelse',
  'modified (?:maize |corn |potato |tapioca )?starch',
  // Colours
  'fargestoff',
  `(?<!${L})colou?rs?(?!${L})`,
  `(?<!${L})colou?ring`,
  'karamellfarge',
  'sukkerkulør',
  'karoten',
  'carotene',
  'annatto',
  'kurkumin',
  'curcumin',
  `(?<!${L})karmin`,
  `(?<!${L})carmine`,
  'antocyan',
  'anthocyanin',
  'klorofyll',
  'chlorophyll',
  'lykopen',
  'lycopene',
  `(?<!${L})lutein`,
  'titandioksid',
  'titanium dioxide',
  // Refined protein
  `(?<=${L})protein`,
  'proteinisolat',
  'milk protein',
  'whey protein',
  'mysepulver',
  'whey powder',
  'soy protein',
  'pea protein',
  'wheat protein',
  'protein isolate',
  'kaseinat',
  'caseinate',
  'hvetegluten',
  'glutenmel',
  'wheat gluten',
  'hydrolysert',
  'hydroly[sz]ed',
  // Mechanically separated meat
  '(?:mekanisk|maskinelt) utbei?net',
  'maskinutbei?net',
  'mechanically separated',
  // Extruded grain
  'ekstrudert',
  'extruded',
  // Hardened oils
  '(?<!u|ikke[ -])herdet',
  '(?<!non[ -]?|un|not )hydrogenated',
  '(?<!u|ikke[ -])hydrogenert',
  'omestret',
  'interesterified',
];

const WORD_RE = new RegExp(WORDS.join('|'), 'giu');

// "Vitamin E 400" is not an E number.
const E_RE = /(?<![\p{L}\d]|vitamin\s)e\s?-?(\d{3,4})[a-j]?(?![\d\p{L}])/giu;

function isMarkerNumber(n: number): boolean {
  return (
    // colours
    (n >= 100 && n < 200) ||
    // lecithin
    n === 322 ||
    // emulsifiers, thickeners, stabilisers
    (n >= 400 && n < 500) ||
    // flavour enhancers
    (n >= 620 && n < 650) ||
    // glazing agents
    (n >= 900 && n <= 904) ||
    // sweeteners
    (n >= 950 && n < 970) ||
    // polydextrose
    n === 1200 ||
    // modified starch
    (n >= 1400 && n < 1500)
  );
}

const isWordChar = (c: string | undefined) => !!c && /[\p{L}-]/u.test(c);

function wordAround(text: string, start: number, end: number): [number, number] {
  while (start > 0 && isWordChar(text[start - 1])) start--;
  while (end < text.length && isWordChar(text[end])) end++;
  return [start, end];
}

export function ultraMarkers(ingredients: string): string[] {
  const found: { start: number; end: number; label: string }[] = [];
  for (const m of ingredients.matchAll(WORD_RE)) {
    const [start, end] = wordAround(ingredients, m.index, m.index + m[0].length);
    found.push({ start, end, label: ingredients.slice(start, end).replace(/^-|-$/g, '').toLocaleLowerCase('nb') });
  }
  for (const m of ingredients.matchAll(E_RE)) {
    if (isMarkerNumber(Number(m[1]))) {
      found.push({ start: m.index, end: m.index + m[0].length, label: m[0].replace(/[\s-]/g, '').toUpperCase() });
    }
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const labels: string[] = [];
  let reached = -1;
  for (const f of found) {
    if (f.start < reached) continue;
    reached = f.end;
    if (!labels.includes(f.label)) labels.push(f.label);
  }
  return labels;
}

export interface Processing {
  ultra: boolean;
  markers: string[];
}

export function processing(ingredients: string | undefined): Processing | null {
  const text = ingredients?.trim();
  if (!text) return null;
  const markers = ultraMarkers(text);
  return { ultra: markers.length > 0, markers };
}
