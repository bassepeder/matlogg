import { describe, expect, it } from 'vitest';

import { processing, ultraMarkers } from './processing';

// The product examples come from Trygg Mat's articles.
describe('negated hardening', () => {
  it('does not count oil that says it is not hardened', () => {
    expect(ultraMarkers('Vegetabilsk olje (uherdet)')).toEqual([]);
    expect(ultraMarkers('ikke herdet fett')).toEqual([]);
    expect(ultraMarkers('non-hydrogenated palm oil')).toEqual([]);
    expect(ultraMarkers('delvis herdet fett')).toEqual(['herdet']);
  });
});

describe('ultra-processed or not', () => {
  it('keeps ketchup made from tomato purée, sugar and vinegar clean', () => {
    expect(processing('Tomatpurè (80%), sukker, eddik, salt, krydderekstrakt.')).toEqual({ ultra: false, markers: [] });
  });

  it('flags ketchup with modified starch and flavouring, but not its preservatives', () => {
    expect(
      ultraMarkers(
        'Vann, tomatpuré 18 %, sukker, modifisert stivelse, eddik, salt, konserveringsmiddel (e202, e211), aroma.',
      ),
    ).toEqual(['modifisert stivelse', 'aroma']);
  });

  it('flags margarine for hardened fat, emulsifiers, colour and flavouring', () => {
    expect(
      ultraMarkers(
        'Rapsolje (49 %), vann, fullherdet kokos- og rapsolje, skummet melk, kokosolje, salt, emulgator (soyalecitin, ' +
          'monoglyserider av fettsyrer), konserveringsmiddel (kaliumsorbat), surhetsregulerende middel (melkesyre), ' +
          'vitamin a, vitamin d, fargestoff (betakaroten), naturlig aroma',
      ),
    ).toEqual(['fullherdet', 'emulgator', 'soyalecitin', 'monoglyserider', 'fargestoff', 'betakaroten', 'aroma']);
  });

  it('keeps butter with rapeseed oil clean', () => {
    expect(processing('Meierismør, 30 % rapsolje, vann, vitamin d')?.ultra).toBe(false);
    expect(processing('Solsikkeolje, vitamin E 150 mg')?.ultra).toBe(false);
  });

  it('flags crispbread with an emulsifier and keeps the plain one clean', () => {
    expect(
      processing(
        'Fullkornsrugmel 91%, linfrø 5,3%, hvetekim, rugkli 2,6%, salt, gjær, emulgator (mono- og diglyserider av fettsyrer).',
      )?.ultra,
    ).toBe(true);
    expect(processing('Fullkornsrugmel, gjær, salt')?.ultra).toBe(false);
  });

  it('flags sausages with mechanically deboned meat, dextrose and smoke flavouring', () => {
    expect(
      ultraMarkers(
        'Maskinelt utbenet kyllingkjøtt (44 %), vann, kjøtt av kalkun (22 %), potetmel, salt, kaliumklorid ' +
          '(salterstatter), dekstrose (mais),krydder, krydderekstrakt, røykaroma, antioksidant e315, ' +
          'konserveringsmiddel e326, e261, e250. skinnfri.',
      ),
    ).toEqual(['maskinelt utbenet', 'dekstrose', 'røykaroma']);
    expect(
      processing(
        'Svinekjøtt (84%), vann, potetmel, salt, sort pepper, hvitløk, muskat, ingefær, nellik, importert fåretarm',
      )?.ultra,
    ).toBe(false);
  });

  it('reads both spellings of mechanically deboned and any added protein', () => {
    expect(ultraMarkers('mekanisk utbeinet kyllingkjøtt, kalkun maskinutbenet, svineprotein, risprotein')).toEqual([
      'mekanisk utbeinet',
      'maskinutbenet',
      'svineprotein',
      'risprotein',
    ]);
  });

  it('flags grated cheese for its colouring alone', () => {
    expect(
      ultraMarkers(
        'Pasteurisert melk, syrekulturer, salt, potetmel, mikrobiell løpe, modningskultur og fargestoff (karotener)',
      ),
    ).toEqual(['fargestoff', 'karotener']);
  });

  it('reads E-numbers however they are written', () => {
    expect(ultraMarkers('sukker, E 471, e-322, E160a, (e1442), E330, E 300')).toEqual([
      'E471',
      'E322',
      'E160A',
      'E1442',
    ]);
  });

  it('reads English lists', () => {
    expect(ultraMarkers('Water, sugar, glucose-fructose syrup, natural flavouring, colour (caramel), salt')).toEqual([
      'glucose-fructose',
      'flavouring',
      'colour',
    ]);
  });

  it("doesn't mistake ordinary words for markers", () => {
    expect(processing('Agurk, sukker, eddik, salt, krydder, laktosefri melk, aromatisk pepper')?.ultra).toBe(false);
  });

  it('has no verdict without an ingredient list', () => {
    expect(processing(undefined)).toBeNull();
    expect(processing('  ')).toBeNull();
  });
});
