import { useSyncExternalStore } from 'react';

import portionNamesEn from './portion-names.en.json';

export type Lang = 'en' | 'nb';
export type LangSetting = 'auto' | Lang;

const en = {
  'nav.diary': 'Diary',
  'nav.week': 'Week',
  'week.this': 'This week',
  'week.number': 'Week {n}',
  'week.prev': 'Previous week',
  'week.next': 'Next week',
  'week.kcalPerDay': 'kcal per day on average',
  'week.overGoal': 'over goal',
  'week.underGoal': 'under goal',
  'week.averageAria': 'Average per day this week',
  'week.averageHint': 'Average of {n} finished days with entries. Empty days and today are left out.',
  'week.averageHintOne': 'Based on 1 finished day with entries. Empty days and today are left out.',
  'week.noAverage':
    'No finished days with entries this week yet. The average shows up once a day with entries is over.',
  'week.emptyWeek': 'Nothing logged this week.',
  'week.chartTitle': 'Calories per day',
  'week.goalLine': 'goal {kcal}',
  'week.nothing': 'Nothing logged',
  'week.modeAria': 'How much to show',
  'week.mode.week': 'Week',
  'week.mode.month': 'Month',
  'week.mode.quarter': '3 months',
  'week.weeks': '{n} weeks',
  'week.within': 'Days within goal',
  'week.withinValue': '{n} of {total}',
  'week.trendWeight': 'Trend weight',
  'week.perWeekTitle': 'Average calories per week',
  'week.perWeekHint': 'Each bar is a week, by its week number. Tap one to open that week.',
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
  'group.title': 'Edit recipe entry',
  'group.open': 'Change amount of {name}',
  'group.hint':
    'Changes the amount of every ingredient line together. Tap a single line in the diary to change just that one.',
  'group.delete': 'Delete whole recipe',
  'group.confirmDelete': 'Delete all of “{name}” from the diary?',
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
  'recipes.title': 'Recipe for {meal}',
  'recipes.empty': 'No recipes yet. Make one from the foods you use, and log it here in one go.',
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

  'quick.title': 'Quick add to {meal}',
  'quick.editTitle': 'Edit quick add',
  'quick.description': 'Description (optional)',
  'quick.placeholder': 'e.g. Lunch at work',
  'quick.kcal': 'Calories (kcal)',
  'quick.fromMacros': '{kcal} from macros',
  'quick.carbs': 'Carbs (g)',
  'quick.add': 'Add {kcal} kcal',
  'quick.errNegative': 'Calories can’t be negative.',

  'food.title': 'Food',
  'food.new': 'New food',
  'food.edit': 'Edit food',
  'food.gone': 'This food no longer exists.',
  'food.notFound':
    'Barcode {ean} wasn’t found. Enter the values from the label (per 100 g) and it will be saved for next time.',
  'food.noNutrition': 'No nutrition data was found for this product. Copy the values from the label (per 100 g).',
  'food.name': 'Name',
  'food.brand': 'Brand',
  'food.barcode': 'Barcode',
  'food.per100': 'Per 100 g',
  'food.estimate': 'Macros add up to about {kcal} kcal.',
  'food.estimateUsed': 'That will be used if you leave energy empty.',
  'food.sizes': 'Sizes (optional)',
  'food.servingName': 'Serving name',
  'food.servingPlaceholder': 'e.g. slice',
  'food.servingGrams': 'Serving (g)',
  'food.packageGrams': 'Package (g)',
  'food.delete': 'Delete food',
  'food.confirmDelete': 'Delete “{name}”? Entries you already logged keep their values.',
  'food.errName': 'Give the food a name.',
  'food.errKcal': 'Enter the energy (kcal) per 100 g, or the macros.',
  'food.errBarcode': 'This barcode is already used by “{name}”. Edit that food instead, or clear the barcode here.',
  'food.saveContinue': 'Save and continue',
  'food.save': 'Save food',

  'recipe.new': 'New recipe',
  'recipe.edit': 'Edit recipe',
  'recipe.namePlaceholder': 'e.g. Cottage cheese with apple & peanut butter',
  'recipe.servings': 'Servings',
  'recipe.cookedGrams': 'Cooked weight (g)',
  'recipe.save': 'Save recipe',
  'recipe.cookedHint':
    'Optional. Fill in cooked weight if cooking changes it; otherwise the ingredients are added up: {grams} g.',
  'recipe.ingredients': 'Ingredients',
  'recipe.addPhoto': 'Add a photo',
  'recipe.changePhoto': 'Change photo',
  'recipe.removePhoto': 'Remove photo',
  'food.productPhoto': 'Use the product’s picture',
  'recipe.photoFailed': 'Could not read that picture. Try another one.',
  'recipe.addIngredient': 'Add ingredient',
  'recipe.noIngredients': 'No ingredients yet. Add what goes into it, with amounts.',
  'recipe.whole': 'Whole recipe ({grams} g)',
  'recipe.perServing': 'Per serving ({grams} g)',
  'recipe.delete': 'Delete recipe',
  'recipe.errIngredients': 'Add at least one ingredient.',
  'ingredient.add': 'Add ingredient',
  'ingredient.edit': 'Change ingredient',
  'ingredient.remove': 'Remove',
  'ingredient.notFound': '{code} wasn’t found. Create it under My foods first, then add it here.',
  'ingredient.scanTitle': 'Scan ingredient',
  'ingredient.addButton': 'Add {grams} g',


  'foods.title': 'My foods',
  'foods.kindAria': 'What to list',
  'foods.kind.all': 'All',
  'foods.kind.recipes': 'Recipes',
  'foods.kind.own': 'My own',
  'foods.kind.products': 'Products',
  'foods.new': 'New food',
  'foods.hint': 'Foods you created, scanned or have logged. Edit one to fix wrong values; past entries keep theirs.',
  'foods.filter': 'Filter',
  'foods.noMatches': 'No matches.',
  'foods.empty': 'Nothing here yet. Scan a barcode or create a food.',

  'scan.title': 'Scan barcode',
  'scan.looking': 'Looking up {code}…',
  'scan.notFoundWarn': '{code} wasn’t found, and a source failed: {warnings}',
  'scan.retry': 'Try again',
  'scan.manual': 'Enter manually',
  'scan.another': 'Scan another',
  'scan.typeLabel': 'Or type the barcode',
  'scan.placeholder': 'e.g. 7038010009457',
  'scan.lookup': 'Look up',
  'scan.offOnly': 'Looking up in Open Food Facts only.',

  'camera.starting': 'Starting camera…',
  'camera.https': 'The camera needs a secure (HTTPS) connection. Type the barcode below.',
  'camera.denied': 'Camera access was denied. Allow it in your browser settings, or type the barcode below.',
  'camera.none': 'No camera found. Type the barcode below.',
  'camera.busy': 'The camera is in use by another app.',
  'camera.failed': 'Could not start the camera: {message}',

  'lookup.offUnreachable': 'Could not reach Open Food Facts. Check your connection.',
  'lookup.offError': 'Open Food Facts error (HTTP {status})',
  'lookup.offTimeout': 'Open Food Facts took too long to answer. Try again.',
  'lookup.offSearchBusy':
    'Open Food Facts search is unavailable right now (it limits searches when busy). Scanning barcodes still works.',
  'lookup.kassalUnreachable': 'Could not reach Kassalapp.',
  'lookup.kassalError': 'Kassalapp error (HTTP {status})',
  'lookup.kassalTimeout': 'Kassalapp took too long to answer. Try again.',
  'lookup.kassalBusy': 'Kassalapp has had too many searches for now. Try again in a minute.',
  'lookup.vetduatUnreachable': 'Could not reach VetDuAt. Check your connection.',
  'lookup.vetduatError': 'VetDuAt answered with an error (HTTP {status})',
  'lookup.vetduatTimeout': 'VetDuAt took too long to answer. Try again.',
  'mvt.loadError': 'Could not load Matvaretabellen (HTTP {status})',

} as const;

export type MessageKey = keyof typeof en;

const nb: Record<MessageKey, string> = {
  'nav.diary': 'Dagbok',
  'nav.week': 'Uke',
  'week.this': 'Denne uken',
  'week.number': 'Uke {n}',
  'week.prev': 'Forrige uke',
  'week.next': 'Neste uke',
  'week.kcalPerDay': 'kcal per dag i snitt',
  'week.overGoal': 'over målet',
  'week.underGoal': 'under målet',
  'week.averageAria': 'Snitt per dag denne uken',
  'week.averageHint': 'Snitt av {n} hele dager med føringer. Tomme dager og i dag er ikke med.',
  'week.averageHintOne': 'Basert på 1 hel dag med føringer. Tomme dager og i dag er ikke med.',
  'week.noAverage': 'Ingen hele dager med føringer denne uken ennå. Snittet vises når en dag med føringer er over.',
  'week.emptyWeek': 'Ingenting ført denne uken.',
  'week.chartTitle': 'Kalorier per dag',
  'week.goalLine': 'mål {kcal}',
  'week.nothing': 'Ingenting ført',
  'week.modeAria': 'Hvor mye som vises',
  'week.mode.week': 'Uke',
  'week.mode.month': 'Måned',
  'week.mode.quarter': '3 mnd',
  'week.weeks': '{n} uker',
  'week.within': 'Dager innenfor målet',
  'week.withinValue': '{n} av {total}',
  'week.trendWeight': 'Trendvekt',
  'week.perWeekTitle': 'Snitt kalorier per uke',
  'week.perWeekHint': 'Hver stolpe er en uke, med ukenummer. Trykk på en for å åpne den uken.',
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
  'group.title': 'Rediger oppskrift i dagboken',
  'group.open': 'Endre mengde for {name}',
  'group.hint': 'Endrer mengden på alle ingredienslinjene samtidig. Trykk på én linje i dagboken for å endre bare den.',
  'group.delete': 'Slett hele oppskriften',
  'group.confirmDelete': 'Slette hele «{name}» fra dagboken?',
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
  'recipes.title': 'Oppskrift til {meal}',
  'recipes.empty': 'Ingen oppskrifter ennå. Lag en av matvarene du bruker, og legg den til her på én gang.',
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

  'quick.title': 'Hurtigregistrering i {meal}',
  'quick.editTitle': 'Rediger hurtigregistrering',
  'quick.description': 'Beskrivelse (valgfritt)',
  'quick.placeholder': 'f.eks. Lunsj på jobben',
  'quick.kcal': 'Kalorier (kcal)',
  'quick.fromMacros': '{kcal} fra makroene',
  'quick.carbs': 'Karbo (g)',
  'quick.add': 'Legg til {kcal} kcal',
  'quick.errNegative': 'Kalorier kan ikke være negative.',

  'food.title': 'Matvare',
  'food.new': 'Ny matvare',
  'food.edit': 'Rediger matvare',
  'food.gone': 'Denne matvaren finnes ikke lenger.',
  'food.notFound':
    'Fant ikke strekkoden {ean}. Legg inn verdiene fra etiketten (per 100 g), så er den lagret til neste gang.',
  'food.noNutrition': 'Fant ikke næringsinnhold for dette produktet. Skriv av verdiene fra etiketten (per 100 g).',
  'food.name': 'Navn',
  'food.brand': 'Merke',
  'food.barcode': 'Strekkode',
  'food.per100': 'Per 100 g',
  'food.estimate': 'Makroene tilsvarer omtrent {kcal} kcal.',
  'food.estimateUsed': 'Det brukes hvis du lar energi stå tomt.',
  'food.sizes': 'Størrelser (valgfritt)',
  'food.servingName': 'Porsjonsnavn',
  'food.servingPlaceholder': 'f.eks. skive',
  'food.servingGrams': 'Porsjon (g)',
  'food.packageGrams': 'Pakke (g)',
  'food.delete': 'Slett matvare',
  'food.confirmDelete': 'Slette «{name}»? Oppføringer du allerede har logget, beholder verdiene sine.',
  'food.errName': 'Gi matvaren et navn.',
  'food.errKcal': 'Legg inn energi (kcal) per 100 g, eller makroene.',
  'food.errBarcode':
    'Denne strekkoden brukes allerede av «{name}». Rediger den matvaren i stedet, eller fjern strekkoden her.',
  'food.saveContinue': 'Lagre og fortsett',
  'food.save': 'Lagre matvare',

  'recipe.new': 'Ny oppskrift',
  'recipe.edit': 'Rediger oppskrift',
  'recipe.namePlaceholder': 'f.eks. Cottage cheese med eple og peanøttsmør',
  'recipe.servings': 'Porsjoner',
  'recipe.cookedGrams': 'Ferdig vekt (g)',
  'recipe.save': 'Lagre oppskrift',
  'recipe.cookedHint':
    'Valgfritt. Fyll inn ferdig vekt hvis tilberedningen endrer den; ellers summeres ingrediensene: {grams} g.',
  'recipe.ingredients': 'Ingredienser',
  'recipe.addPhoto': 'Legg til bilde',
  'recipe.changePhoto': 'Bytt bilde',
  'recipe.removePhoto': 'Fjern bilde',
  'food.productPhoto': 'Bruk produktbildet',
  'recipe.photoFailed': 'Fikk ikke lest det bildet. Prøv et annet.',
  'recipe.addIngredient': 'Legg til ingrediens',
  'recipe.noIngredients': 'Ingen ingredienser ennå. Legg til det som går i den, med mengde.',
  'recipe.whole': 'Hele oppskriften ({grams} g)',
  'recipe.perServing': 'Per porsjon ({grams} g)',
  'recipe.delete': 'Slett oppskrift',
  'recipe.errIngredients': 'Legg til minst én ingrediens.',
  'ingredient.add': 'Legg til ingrediens',
  'ingredient.edit': 'Endre ingrediens',
  'ingredient.remove': 'Fjern',
  'ingredient.notFound': 'Fant ikke {code}. Lag matvaren under Mine matvarer først, og legg den til her etterpå.',
  'ingredient.scanTitle': 'Skann ingrediens',
  'ingredient.addButton': 'Legg til {grams} g',


  'foods.title': 'Mine matvarer',
  'foods.kindAria': 'Hva som vises',
  'foods.kind.all': 'Alle',
  'foods.kind.recipes': 'Oppskrifter',
  'foods.kind.own': 'Egne',
  'foods.kind.products': 'Produkter',
  'foods.new': 'Ny matvare',
  'foods.hint':
    'Matvarer du har laget, skannet eller ført. Rediger en for å rette feil verdier; tidligere oppføringer beholder sine.',
  'foods.filter': 'Filtrer',
  'foods.noMatches': 'Ingen treff.',
  'foods.empty': 'Ingenting her ennå. Skann en strekkode eller lag en matvare.',

  'scan.title': 'Skann strekkode',
  'scan.looking': 'Slår opp {code}…',
  'scan.notFoundWarn': 'Fant ikke {code}, og en kilde feilet: {warnings}',
  'scan.retry': 'Prøv igjen',
  'scan.manual': 'Legg inn manuelt',
  'scan.another': 'Skann en annen',
  'scan.typeLabel': 'Eller skriv inn strekkoden',
  'scan.placeholder': 'f.eks. 7038010009457',
  'scan.lookup': 'Slå opp',
  'scan.offOnly': 'Slår bare opp i Open Food Facts.',

  'camera.starting': 'Starter kameraet…',
  'camera.https': 'Kameraet krever en sikker (HTTPS) tilkobling. Skriv inn strekkoden nedenfor.',
  'camera.denied':
    'Tilgang til kameraet ble avvist. Tillat det i nettleserinnstillingene, eller skriv inn strekkoden nedenfor.',
  'camera.none': 'Fant ikke noe kamera. Skriv inn strekkoden nedenfor.',
  'camera.busy': 'Kameraet brukes av en annen app.',
  'camera.failed': 'Kunne ikke starte kameraet: {message}',

  'lookup.offUnreachable': 'Fikk ikke kontakt med Open Food Facts. Sjekk nettforbindelsen.',
  'lookup.offError': 'Feil fra Open Food Facts (HTTP {status})',
  'lookup.offTimeout': 'Open Food Facts brukte for lang tid på å svare. Prøv igjen.',
  'lookup.offSearchBusy':
    'Open Food Facts-søket er utilgjengelig akkurat nå (de begrenser søk ved høy pågang). Strekkodeskanning virker fortsatt.',
  'lookup.kassalUnreachable': 'Fikk ikke kontakt med Kassalapp.',
  'lookup.kassalError': 'Feil fra Kassalapp (HTTP {status})',
  'lookup.kassalTimeout': 'Kassalapp brukte for lang tid på å svare. Prøv igjen.',
  'lookup.kassalBusy': 'Kassalapp har fått for mange søk akkurat nå. Prøv igjen om et minutt.',
  'lookup.vetduatUnreachable': 'Fikk ikke kontakt med VetDuAt. Sjekk tilkoblingen.',
  'lookup.vetduatError': 'VetDuAt svarte med en feil (HTTP {status})',
  'lookup.vetduatTimeout': 'VetDuAt brukte for lang tid på å svare. Prøv igjen.',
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
