import { useSyncExternalStore } from 'react';

import portionNamesEn from './portion-names.en.json';

export type Lang = 'en' | 'nb';
export type LangSetting = 'auto' | Lang;

const en = {
  'nav.diary': 'Diary',
  'nav.week': 'Week',
  'nav.body': 'Body',
  'search.friends': 'Friends’ recipes',
  'nav.foods': 'Foods',
  'nav.settings': 'Settings',
  'nav.main': 'Main',

  'common.back': 'Back',
  'common.loading': 'Loading…',
  'common.save': 'Save',
  'common.close': 'Close',
  'common.cancel': 'Cancel',

  'day.today': 'Today',
  'day.yesterday': 'Yesterday',
  'day.tomorrow': 'Tomorrow',
  'day.prev': 'Previous day',
  'day.next': 'Next day',
  'day.goToday': 'Go to today',
  'cal.open': 'Choose date',
  'cal.close': 'Close',
  'cal.prevMonth': 'Previous month',
  'cal.nextMonth': 'Next month',
  'cal.within': 'Within goal',
  'cal.over': 'Over goal',

  'meal.breakfast': 'Breakfast',
  'meal.lunch': 'Lunch',
  'meal.dinner': 'Dinner',
  'meal.snacks': 'Snacks',
  'meal.label': 'Meal',

  'source.matvaretabellen': 'Matvaretabellen',
  'source.openfoodfacts': 'Open Food Facts',
  'source.vetduat': 'VetDuAt',
  'source.kassalapp': 'Kassalapp',
  'source.custom': 'My food',
  'source.quick': 'Quick add',
  'source.recipe': 'Recipe',

  'summary.aria': 'Daily summary',
  'summary.left': 'kcal left',
  'summary.over': 'kcal over',
  'summary.eaten': 'eaten',
  'summary.goal': 'goal',
  'summary.eatenBig': 'kcal eaten',
  'summary.leftShort': 'left',
  'summary.modeEaten': 'Eaten',
  'summary.modeLeft': 'Left',
  'summary.modeAria': 'Show eaten or left',
  'summary.gLeft': '{g} g left',
  'summary.gOver': '{g} g over',
  'summary.more': 'More nutrients',
  'summary.sugar': 'Sugars',
  'summary.satFat': 'Saturated fat',
  'summary.fiber': 'Fiber',
  'summary.salt': 'Salt',
  'summary.missing': '{n} without a value',

  'macro.protein': 'Protein',
  'macro.carbs': 'Carbs',
  'macro.fat': 'Fat',
  'macro.kcalShort': 'kcal',
  'macro.proteinShort': 'protein',
  'macro.carbsShort': 'carbs',
  'macro.fatShort': 'fat',

  'unit.grams': 'grams',
  'unit.package': 'package',
  'unit.serving': 'serving',
  'unit.recipe': 'whole recipe',
  'unit.kcal': 'kcal',
  'unit.protein': 'g protein',
  'unit.kcalPer100': 'kcal/100 g',
  'unit.kcalPerServing': 'kcal/serving',
  'unit.kcalPerRecipe': 'kcal/recipe',

  'diary.addFood': 'Add food',
  'diary.copyYesterday': 'Copy {count} from yesterday · {kcal} kcal',
  'diary.usual': 'The usual: {names} · {kcal} kcal',
  'diary.delete': 'Delete',
  'diary.fromRecipe': 'From {name}',
  'diary.deleteRecipe': 'Delete all of {name}',
  'diary.deleted': 'Deleted “{name}”',
  'diary.undo': 'Undo',

  'add.to': 'Add to',
  'add.search': 'Search foods',
  'add.scan': 'Scan',
  'add.create': 'Create food',
  'add.quick': 'Quick add',
  'add.recipe': 'Recipes',
  'add.recent': 'Recent',
  'add.emptyCount':
    'Search {count} foods from Matvaretabellen, Norwegian grocery products and your own, or scan a barcode.',
  'add.empty': 'Search Matvaretabellen, Norwegian grocery products and your own foods, or scan a barcode.',
  'add.noNutrition': 'no nutrition data, add it from the label',
  'add.keyHint': 'Norwegian grocery products cannot be searched from this copy of the app.',
  'search.filterAria': 'Filter results by source',
  'search.all': 'All',
  'search.mine': 'My foods',
  'search.mineShort': 'Mine',
  'search.vetduat': 'Groceries (VetDuAt)',
  'search.searchingIn': 'Searching {source}…',
  'search.showAll': 'Show all {count}',
  'search.noMatches': 'No matches.',
  'search.noMatchesAnywhere': 'No matches in any source.',
  'search.generic': 'In general: {words}',
  'search.genericHint': 'Not the exact product, but the values are usually close for basic foods.',
  'search.retry': 'Try again',

  'log.addTo': 'Add to {meal}',
  'log.addFood': 'Add food',
  'log.edit': 'Edit entry',
  'log.entry': 'Entry',
  'log.entryGone': 'This entry no longer exists.',
  'log.foodGone': 'This food could not be found.',
  'log.editFood': 'Edit food',
  'log.amount': 'Amount',
  'log.quantity': 'Quantity',
  'log.unit': 'Unit',
  'log.per100': 'Per 100 g',
  'log.delete': 'Delete entry',
  'log.addButton': 'Add {kcal} kcal to {meal}',

  'nutr.energy': 'Energy',
  'nutr.protein': 'Protein',
  'nutr.carbs': 'Carbs',
  'nutr.sugar': 'of which sugars',
  'nutr.fat': 'Fat',
  'nutr.satFat': 'of which saturated',
  'nutr.fiber': 'Fiber',
  'nutr.salt': 'Salt',

  'field.kcal': 'Energy (kcal)',
  'field.protein': 'Protein (g)',
  'field.carbs': 'Carbohydrates (g)',
  'field.sugar': 'of which sugars (g)',
  'field.fat': 'Fat (g)',
  'field.satFat': 'of which saturated (g)',
  'field.fiber': 'Fiber (g)',
  'field.salt': 'Salt (g)',








  'mvt.loadError': 'Could not load Matvaretabellen (HTTP {status})',

} as const;

export type MessageKey = keyof typeof en;

const nb: Record<MessageKey, string> = {
  'nav.diary': 'Dagbok',
  'nav.week': 'Uke',
  'nav.body': 'Kropp',
  'search.friends': 'Venners oppskrifter',
  'nav.foods': 'Matvarer',
  'nav.settings': 'Innstillinger',
  'nav.main': 'Hovedmeny',

  'common.back': 'Tilbake',
  'common.loading': 'Laster…',
  'common.save': 'Lagre',
  'common.close': 'Lukk',
  'common.cancel': 'Avbryt',

  'day.today': 'I dag',
  'day.yesterday': 'I går',
  'day.tomorrow': 'I morgen',
  'day.prev': 'Forrige dag',
  'day.next': 'Neste dag',
  'day.goToday': 'Gå til i dag',
  'cal.open': 'Velg dato',
  'cal.close': 'Lukk',
  'cal.prevMonth': 'Forrige måned',
  'cal.nextMonth': 'Neste måned',
  'cal.within': 'Innenfor målet',
  'cal.over': 'Over målet',

  'meal.breakfast': 'Frokost',
  'meal.lunch': 'Lunsj',
  'meal.dinner': 'Middag',
  'meal.snacks': 'Mellommåltid',
  'meal.label': 'Måltid',

  'source.matvaretabellen': 'Matvaretabellen',
  'source.openfoodfacts': 'Open Food Facts',
  'source.vetduat': 'VetDuAt',
  'source.kassalapp': 'Kassalapp',
  'source.custom': 'Min matvare',
  'source.quick': 'Hurtigregistrering',
  'source.recipe': 'Oppskrift',

  'summary.aria': 'Dagens oppsummering',
  'summary.left': 'kcal igjen',
  'summary.over': 'kcal over',
  'summary.eaten': 'spist',
  'summary.goal': 'mål',
  'summary.eatenBig': 'kcal spist',
  'summary.leftShort': 'igjen',
  'summary.modeEaten': 'Spist',
  'summary.modeLeft': 'Igjen',
  'summary.modeAria': 'Vis spist eller igjen',
  'summary.gLeft': '{g} g igjen',
  'summary.gOver': '{g} g over',
  'summary.more': 'Flere næringsstoffer',
  'summary.sugar': 'Sukkerarter',
  'summary.satFat': 'Mettet fett',
  'summary.fiber': 'Kostfiber',
  'summary.salt': 'Salt',
  'summary.missing': '{n} uten verdi',

  'macro.protein': 'Protein',
  'macro.carbs': 'Karbohydrater',
  'macro.fat': 'Fett',
  'macro.kcalShort': 'kcal',
  'macro.proteinShort': 'protein',
  'macro.carbsShort': 'karbo',
  'macro.fatShort': 'fett',

  'unit.grams': 'gram',
  'unit.package': 'pakke',
  'unit.serving': 'porsjon',
  'unit.recipe': 'hele oppskriften',
  'unit.kcal': 'kcal',
  'unit.protein': 'g protein',
  'unit.kcalPer100': 'kcal/100 g',
  'unit.kcalPerServing': 'kcal/porsjon',
  'unit.kcalPerRecipe': 'kcal/oppskrift',

  'diary.addFood': 'Legg til mat',
  'diary.copyYesterday': 'Kopier {count} fra i går · {kcal} kcal',
  'diary.usual': 'Det vanlige: {names} · {kcal} kcal',
  'diary.delete': 'Slett',
  'diary.fromRecipe': 'Fra {name}',
  'diary.deleteRecipe': 'Slett hele {name}',
  'diary.deleted': 'Slettet «{name}»',
  'diary.undo': 'Angre',

  'add.to': 'Legg til i',
  'add.search': 'Søk etter mat',
  'add.scan': 'Skann',
  'add.create': 'Ny matvare',
  'add.quick': 'Hurtig',
  'add.recipe': 'Oppskrifter',
  'add.recent': 'Nylig brukt',
  'add.emptyCount':
    'Søk blant {count} matvarer fra Matvaretabellen, norske dagligvarer og dine egne, eller skann en strekkode.',
  'add.empty': 'Søk i Matvaretabellen, norske dagligvarer og dine egne matvarer, eller skann en strekkode.',
  'add.noNutrition': 'mangler næringsinnhold, legg det inn fra etiketten',
  'add.keyHint': 'Norske dagligvareprodukter kan ikke søkes opp fra denne kopien av appen.',
  'search.filterAria': 'Filtrer treff etter kilde',
  'search.all': 'Alle',
  'search.mine': 'Mine matvarer',
  'search.mineShort': 'Mine',
  'search.vetduat': 'Dagligvarer (VetDuAt)',
  'search.searchingIn': 'Søker i {source}…',
  'search.showAll': 'Vis alle {count}',
  'search.noMatches': 'Ingen treff.',
  'search.noMatchesAnywhere': 'Ingen treff i noen kilder.',
  'search.generic': 'Generelt: {words}',
  'search.genericHint': 'Ikke akkurat dette produktet, men verdiene er som regel nær for basisvarer.',
  'search.retry': 'Prøv igjen',

  'log.addTo': 'Legg til i {meal}',
  'log.addFood': 'Legg til mat',
  'log.edit': 'Rediger oppføring',
  'log.entry': 'Oppføring',
  'log.entryGone': 'Denne oppføringen finnes ikke lenger.',
  'log.foodGone': 'Fant ikke denne matvaren.',
  'log.editFood': 'Rediger matvare',
  'log.amount': 'Mengde',
  'log.quantity': 'Antall',
  'log.unit': 'Enhet',
  'log.per100': 'Per 100 g',
  'log.delete': 'Slett oppføring',
  'log.addButton': 'Legg til {kcal} kcal i {meal}',

  'nutr.energy': 'Energi',
  'nutr.protein': 'Protein',
  'nutr.carbs': 'Karbohydrater',
  'nutr.sugar': 'hvorav sukkerarter',
  'nutr.fat': 'Fett',
  'nutr.satFat': 'hvorav mettede fettsyrer',
  'nutr.fiber': 'Kostfiber',
  'nutr.salt': 'Salt',

  'field.kcal': 'Energi (kcal)',
  'field.protein': 'Protein (g)',
  'field.carbs': 'Karbohydrater (g)',
  'field.sugar': 'hvorav sukkerarter (g)',
  'field.fat': 'Fett (g)',
  'field.satFat': 'hvorav mettede fettsyrer (g)',
  'field.fiber': 'Kostfiber (g)',
  'field.salt': 'Salt (g)',








  'mvt.loadError': 'Kunne ikke laste Matvaretabellen (HTTP {status})',

};

const MESSAGES: Record<Lang, Record<MessageKey, string>> = { en, nb };

const STORAGE_KEY = 'matlogg.lang';
const listeners = new Set<() => void>();

function readSetting(): LangSetting {
  try {
    const v = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (v === 'en' || v === 'nb') return v;
  } catch {}
  return 'auto';
}

export function detectLang(languages: readonly string[] = globalThis.navigator?.languages ?? []): Lang {
  for (const l of languages) {
    const code = l.toLowerCase().slice(0, 2);
    if (code === 'nb' || code === 'no' || code === 'nn') return 'nb';
    if (code === 'en') return 'en';
  }
  return 'en';
}

let setting: LangSetting = readSetting();
let lang: Lang = setting === 'auto' ? detectLang() : setting;

function applyDocumentLang() {
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}
applyDocumentLang();

export function getLang(): Lang {
  return lang;
}

export function getLangSetting(): LangSetting {
  return setting;
}

export function setLangSetting(next: LangSetting) {
  setting = next;
  try {
    if (next === 'auto') localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, next);
  } catch {}
  lang = next === 'auto' ? detectLang() : next;
  applyDocumentLang();
  for (const l of listeners) l();
}

export function useLang(): Lang {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, getLang);
}

export function locale(): string {
  return lang === 'nb' ? 'nb-NO' : 'en-GB';
}

export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const text = MESSAGES[lang][key] ?? en[key];
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

const PORTIONS_EN: Record<string, string> = portionNamesEn;
const BUILT_IN_UNITS: Record<string, MessageKey> = {
  package: 'unit.package',
  serving: 'unit.serving',
  recipe: 'unit.recipe',
  __kcal: 'unit.kcal',
  __protein: 'unit.protein',
};

export function portionLabel(label: string): string {
  if (BUILT_IN_UNITS[label]) return t(BUILT_IN_UNITS[label]);
  if (lang === 'en') return PORTIONS_EN[label] ?? label;
  return label;
}
