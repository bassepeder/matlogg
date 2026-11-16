import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  lookupBarcode,
  lookupOpenFoodFacts,
  lookupVetduat,
  parseOpenFoodFacts,
  parseVetduatDeklarasjon,
  parseVetduatProduct,
  lookupKassal,
  offBrand,
  offSearchQuery,
  parseKassal,
  searchKassal,
  searchOpenFoodFacts,
  vetduatFallbackQuery,
  searchVetduat,
  apiUrl,
} from './lookup';

const APP_ORIGIN = 'https://bassepeder.github.io';

describe('apiUrl', () => {
  it('returns the worker only on allowed origins', () => {
    expect(apiUrl(APP_ORIGIN)).toBe('https://matlogg-api.bassepeder.workers.dev');
    expect(apiUrl('http://localhost:5173')).toBe('https://matlogg-api.bassepeder.workers.dev');
    expect(apiUrl('https://someone.github.io')).toBe('');
    expect(apiUrl(undefined)).toBe('');
  });
});

// Copied from a real Open Food Facts response.
const offProduct = {
  code: '7037610239097',
  product_name: 'Brownies',
  brands: 'Orkla foods norge',
  product_quantity: '450',
  product_quantity_unit: 'g',
  serving_quantity: '45',
  serving_size: '1 stk (45 g)',
  nutriments: {
    'energy-kcal_100g': 390,
    proteins_100g: 4.8,
    carbohydrates_100g: 64,
    fat_100g: 12,
    sugars_100g: 48,
    'saturated-fat_100g': 1.4,
    salt_100g: 0.47,
  },
};

// Captured from the live VetDuAt API (POST /api/products/search, then GET /api/products/{guid}).
const vetduatProduct = {
  epDnr: 2465334,
  fellesProduktnavn: 'Grandiosa Pepperoni 500g',
  pakninger: [
    {
      gtin: 7039010019828,
      gln: 7080000083435,
      markedsnavn: 'Grandiosa Pepperoni 500g',
      varemerke: '',
      firmaNavn: 'ORKLA FOODS NORGE AS',
      mengde: 500,
      mengdetypeenhet: 'gram',
      harBilde: true,
      isBasispakning: true,
      deklarasjonListe: [
        'Energi kj pr 100=975.0000',
        'Energi kcal pr 100=233.0000',
        'Fett (totalt) pr 100=8.3000',
        'Mettede fettsyrer pr 100=4.5000',
        'Karbohydrater pr 100=28.0000',
        'Sukkerarter pr 100=3.1000',
        'Protein pr 100=11.0000',
        'Salt pr 100=1.0000',
      ],
    },
  ],
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('parseOpenFoodFacts', () => {
  it('maps per-100 g nutriments, serving and package size', () => {
    const { food } = parseOpenFoodFacts('7037610239097', offProduct);
    expect(food).toMatchObject({
      id: 'ean:7037610239097',
      source: 'openfoodfacts',
      name: 'Brownies',
      brand: 'Orkla foods norge',
      packageGrams: 450,
      portions: [{ label: '1 stk (45 g)', grams: 45 }],
      per100: { kcal: 390, protein: 4.8, carbs: 64, fat: 12, sugar: 48, satFat: 1.4, salt: 0.47 },
    });
    expect(food?.per100.fiber).toBeUndefined();
  });

  it('keeps the ingredient list without allergen marks', () => {
    const { food } = parseOpenFoodFacts('1', { ...offProduct, ingredients_text: 'Hvetemel, _melk_, sukker' });
    expect(food?.ingredientList).toBe('Hvetemel, melk, sukker');
  });

  it('builds the picture address when search leaves it out', () => {
    const images = { selected: { front: { en: { rev: 7 } } } };
    const p = { ...offProduct, image_front_small_url: undefined, lang: 'hu', images };
    expect(parseOpenFoodFacts('5998200749667', p).food?.image).toBe(
      'https://images.openfoodfacts.org/images/products/599/820/074/9667/front_en.7.200.jpg',
    );
    expect(parseOpenFoodFacts('20465384', p).food?.image).toBe(
      'https://images.openfoodfacts.org/images/products/20465384/front_en.7.200.jpg',
    );
  });

  it('prefers the Norwegian product name', () => {
    const { food } = parseOpenFoodFacts('1', { ...offProduct, product_name_nb: 'Brownies med sjokolade' });
    expect(food?.name).toBe('Brownies med sjokolade');
  });
});

describe('parseVetduatDeklarasjon', () => {
  it('maps the declaration lines to nutrients', () => {
    const n = parseVetduatDeklarasjon(vetduatProduct.pakninger[0].deklarasjonListe);
    expect(n).toMatchObject({ kcal: 233, protein: 11, carbs: 28, fat: 8.3, sugar: 3.1, satFat: 4.5, salt: 1 });
  });

  it('derives kcal from kJ when the kcal line is missing', () => {
    const n = parseVetduatDeklarasjon(['Energi kj pr 100=975.0000', 'Protein pr 100=11.0000']);
    expect(n.kcal).toBe(233);
  });
});

describe('parseVetduatProduct', () => {
  it('reads the base package and builds a proxied image URL', () => {
    const { food } = parseVetduatProduct(vetduatProduct, 'https://proxy.test');
    expect(food).toMatchObject({
      id: 'ean:7039010019828',
      source: 'vetduat',
      name: 'Grandiosa Pepperoni 500g',
      brand: undefined,
      packageGrams: 500,
      image: 'https://proxy.test/api/images/medium/7039010019828/7080000083435',
      per100: { kcal: 233, protein: 11, carbs: 28, fat: 8.3, sugar: 3.1, satFat: 4.5, salt: 1 },
    });
  });

  it('drops the zero from a barcode padded to 14 digits', () => {
    const padded = { ...vetduatProduct, pakninger: [{ ...vetduatProduct.pakninger[0], gtin: '07039010019828' }] };
    expect(parseVetduatProduct(padded, 'https://proxy.test').food?.id).toBe('ean:7039010019828');
  });

  it('returns only partial data when nutrition is missing', () => {
    const noNutrition = { ...vetduatProduct, pakninger: [{ ...vetduatProduct.pakninger[0], deklarasjonListe: [] }] };
    const r = parseVetduatProduct(noNutrition, 'https://proxy.test');
    expect(r.food).toBeUndefined();
    expect(r.partial).toMatchObject({ ean: '7039010019828', name: 'Grandiosa Pepperoni 500g' });
  });
});

describe('lookupVetduat', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('searches, then fetches the product, through the proxy', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.includes('/api/products/search')
        ? json({ products: [{ variantIdentityGuid: 'guid-1' }] })
        : json(vetduatProduct),
    );
    vi.stubGlobal('fetch', fetchMock);
    const r = await lookupVetduat('7039010019828', 'https://proxy.test');
    expect(r?.food?.source).toBe('vetduat');
    expect(fetchMock.mock.calls[0][0]).toBe('https://proxy.test/api/products/search');
    expect(fetchMock.mock.calls[1][0]).toBe('https://proxy.test/api/products/guid-1');
  });

  it('returns null when the search has no hit', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ products: [] })),
    );
    expect(await lookupVetduat('000', 'https://proxy.test')).toBeNull();
  });
});

describe('searchVetduat', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('searches by name and fetches nutrition for each hit', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.includes('/api/products/search')
        ? json({ products: [{ variantIdentityGuid: 'a' }, { variantIdentityGuid: 'b' }] })
        : json(vetduatProduct),
    );
    vi.stubGlobal('fetch', fetchMock);
    const results = await searchVetduat('yt proteinmelk', 'https://proxy.test');
    expect(results).toHaveLength(2);
    expect(results.every((r) => r.food?.source === 'vetduat')).toBe(true);
  });

  it('tries again without number-only words when nothing is found', async () => {
    const searches: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (!String(url).endsWith('/api/products/search')) return json(vetduatProduct);
        const { search } = JSON.parse(String(init?.body));
        searches.push(search);
        return json({ products: search === 'rema aioli' ? [{ variantIdentityGuid: 'a' }] : [] });
      }),
    );
    const results = await searchVetduat('rema 1000 aioli', 'https://proxy.test');
    expect(searches).toEqual(['rema 1000 aioli', 'rema aioli']);
    expect(results).toHaveLength(1);
    expect(vetduatFallbackQuery('tine melk')).toBeNull();
    expect(vetduatFallbackQuery('1000')).toBeNull();
  });

  it('leaves out catering packs', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.includes('/api/products/search')
        ? json({
            products: [
              { variantIdentityGuid: 'a' },
              { variantIdentityGuid: 'sack', erStorhusholdningsprodukt: true },
              { variantIdentityGuid: 'b' },
            ],
          })
        : json(vetduatProduct),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(await searchVetduat('havregryn', 'https://proxy.test', 1)).toHaveLength(1);
    expect(fetchMock.mock.calls.map(([url]) => url).filter((u) => u.includes('sack'))).toEqual([]);
    expect(await searchVetduat('havregryn', 'https://proxy.test')).toHaveLength(2);
  });

  it('returns an empty list with no proxy', async () => {
    expect(await searchVetduat('x', '')).toEqual([]);
  });

  it('times out after 10 s', async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal(
        'fetch',
        vi.fn(
          (_url: string, init: RequestInit) =>
            new Promise((_, reject) =>
              init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))),
            ),
        ),
      );
      // This is awaited below, once the clock has moved past the timeout.
      // oxlint-disable-next-line vitest/valid-expect
      const result = expect(searchVetduat('yt proteinmelk', 'https://proxy.test')).rejects.toThrow(/took too long/);
      await vi.advanceTimersByTimeAsync(9_999);
      await vi.advanceTimersByTimeAsync(1);
      await result;
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('searchOpenFoodFacts', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('puts hits without nutrition last', async () => {
    const fetchMock = vi.fn(async (_url: string) =>
      json({
        hits: [
          { code: '1', product_name: 'No data', brands: ['xx:xtra'] },
          { code: '2' },
          { ...offProduct, code: '7035620021275', product_name: 'Blåbær', brands: ['xx:first-price'] },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const results = await searchOpenFoodFacts('blåbær first price');
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.host).toBe('search.openfoodfacts.org');
    expect(url.searchParams.get('q')).toBe(offSearchQuery('blåbær first price'));
    expect(results.map((r) => [r.food?.source, r.food?.name, r.food?.brand])).toEqual([
      ['openfoodfacts', 'Blåbær', 'First Price'],
      [undefined, undefined, undefined],
    ]);
    expect(results[1].partial).toMatchObject({ ean: '1', name: 'No data', brand: 'Xtra' });
  });

  it('builds the search query', () => {
    expect(offSearchQuery(' Rema 1000  juice! ')).toBe(
      'countries:"en:norway" AND (rema* OR brands:*rema*) AND (1000* OR brands:*1000*) AND (juice* OR brands:*juice*)',
    );
  });

  it('cleans up brand tags', () => {
    expect(offBrand(['xx:rema-1000', 'xx:prima'])).toBe('Rema 1000');
    expect(offBrand(['tine-sa'])).toBe('Tine Sa');
    expect(offBrand(['xx:TINE'])).toBe('TINE');
    expect(offBrand(['r', 'rema-1000', 'primad'])).toBe('Rema 1000');
    expect(offBrand(['q'])).toBe('Q');
    expect(offBrand('First Price, Unil')).toBe('First Price');
    expect(offBrand([])).toBeUndefined();
  });

  it('reports rate limiting as busy', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({}, 429)),
    );
    await expect(searchOpenFoodFacts('melk')).rejects.toMatchObject({
      kind: 'busy',
      message: expect.stringMatching(/unavailable right now/),
    });
  });

  it('treats a blocked response while online as busy', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    await expect(searchOpenFoodFacts('melk')).rejects.toMatchObject({ kind: 'busy' });
  });
});

describe('lookupBarcode', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses VetDuAt first when a proxy is set', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/api/products/search')) return json({ products: [{ variantIdentityGuid: 'guid-1' }] });
      if (url.includes('/api/products/')) return json(vetduatProduct);
      return json({ status: 1, product: offProduct });
    });
    vi.stubGlobal('fetch', fetchMock);
    const r = await lookupBarcode('7039010019828', 'https://proxy.test');
    expect(r.food?.source).toBe('vetduat');
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes('openfoodfacts'))).toBe(false);
  });

  it('falls back to Open Food Facts when VetDuAt has no hit', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('/api/products/search') ? json({ products: [] }) : json({ status: 1, product: offProduct }),
      ),
    );
    const r = await lookupBarcode('7037610239097', 'https://proxy.test');
    expect(r.food?.source).toBe('openfoodfacts');
  });

  it('keeps the VetDuAt name when Open Food Facts has the nutrition', async () => {
    const noNutrition = { ...vetduatProduct, pakninger: [{ ...vetduatProduct.pakninger[0], deklarasjonListe: [] }] };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/products/search')) return json({ products: [{ variantIdentityGuid: 'guid-1' }] });
        if (url.includes('/api/products/')) return json(noNutrition);
        return json({ status: 1, product: offProduct });
      }),
    );
    const r = await lookupBarcode('7039010019828', 'https://proxy.test');
    expect(r.food?.source).toBe('openfoodfacts');
    expect(r.food?.name).toBe('Grandiosa Pepperoni 500g');
  });

  it('takes the picture from Open Food Facts when VetDuAt and Kassalapp have none', async () => {
    const noPicture = { ...vetduatProduct, pakninger: [{ ...vetduatProduct.pakninger[0], harBilde: false }] };
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/api/products/search')) return json({ products: [{ variantIdentityGuid: 'guid-1' }] });
      if (url.includes('/api/products/')) return json(noPicture);
      return json({ status: 1, product: { ...offProduct, image_front_small_url: 'https://off.test/p.jpg' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const r = await lookupBarcode('7039010019828', 'https://proxy.test');
    expect(r.food).toMatchObject({
      source: 'vetduat',
      name: 'Grandiosa Pepperoni 500g',
      image: 'https://off.test/p.jpg',
    });
  });

  it('warns about a failing proxy when Open Food Facts answers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('proxy.test') ? json({}, 502) : json({ status: 1, product: offProduct }),
      ),
    );
    const r = await lookupBarcode('7037610239097', 'https://proxy.test');
    expect(r.food?.source).toBe('openfoodfacts');
    expect(r.warnings?.[0]).toMatch(/VetDuAt answered with an error/);
  });

  it('only asks Open Food Facts without a proxy', async () => {
    const fetchMock = vi.fn(async () => json({ status: 0 }, 404));
    vi.stubGlobal('fetch', fetchMock);
    const r = await lookupBarcode('123456789012');
    expect(r.food).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws when every source fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('offline');
      }),
    );
    await expect(lookupBarcode('7037610239097', 'https://proxy.test')).rejects.toThrow(/Could not reach/);
  });
});

describe('barcode lookup matches the scanned code', () => {
  afterEach(() => vi.unstubAllGlobals());
  const multipack = {
    ...vetduatProduct,
    pakninger: [
      { ...vetduatProduct.pakninger[0] },
      {
        ...vetduatProduct.pakninger[0],
        gtin: 7039010019835,
        isBasispakning: false,
        markedsnavn: 'Grandiosa Pepperoni 3-pk',
      },
    ],
  };
  const vetduat = (products: Record<string, unknown>) =>
    vi.fn(async (url: string) =>
      url.includes('/search')
        ? json({ products: Object.keys(products).map((g) => ({ variantIdentityGuid: g })) })
        : json(products[url.split('/').pop()!]),
    );

  it('reads the package with the scanned barcode', async () => {
    vi.stubGlobal('fetch', vetduat({ g1: multipack }));
    const r = await lookupVetduat('7039010019835', 'https://proxy.test');
    expect(r?.food).toMatchObject({ id: 'ean:7039010019835', ean: '7039010019835', name: 'Grandiosa Pepperoni 3-pk' });
  });

  it('skips search hits that do not have the scanned barcode', async () => {
    vi.stubGlobal(
      'fetch',
      vetduat({
        other: { ...vetduatProduct, pakninger: [{ ...vetduatProduct.pakninger[0], gtin: 123 }] },
        g1: vetduatProduct,
      }),
    );
    expect((await lookupVetduat('7039010019828', 'https://proxy.test'))?.food?.ean).toBe('7039010019828');
  });

  it('returns null instead of a different product', async () => {
    vi.stubGlobal(
      'fetch',
      vetduat({ other: { ...vetduatProduct, pakninger: [{ ...vetduatProduct.pakninger[0], gtin: 123 }] } }),
    );
    expect(await lookupVetduat('7039010019828', 'https://proxy.test')).toBeNull();
  });

  it('matches codes with a dropped leading zero', async () => {
    vi.stubGlobal(
      'fetch',
      vetduat({ g1: { ...vetduatProduct, pakninger: [{ ...vetduatProduct.pakninger[0], gtin: 7039010019828 }] } }),
    );
    expect((await lookupVetduat('07039010019828', 'https://proxy.test'))?.food?.id).toBe('ean:07039010019828');
  });
});

describe('Open Food Facts barcode lookup', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('treats an unknown barcode (404) as not found', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ status: 0 }, 404)),
    );
    expect(await lookupOpenFoodFacts('123')).toBeNull();
  });

  it('times out', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))),
      ),
    );
    const p = lookupOpenFoodFacts('123');
    // This is awaited below, once the clock has moved past the timeout.
    // oxlint-disable-next-line vitest/valid-expect
    const check = expect(p).rejects.toMatchObject({ kind: 'timeout' });
    await vi.advanceTimersByTimeAsync(10_000);
    await check;
  });
});

describe('Kassalapp', () => {
  afterEach(() => vi.unstubAllGlobals());

  // Captured from the live API (GET /products and GET /products/ean/{ean}).
  const nutrition = [
    { code: 'energi_kcal', amount: 102 },
    { code: 'energi_kj', amount: 432 },
    { code: 'fett_totalt', amount: 0.8 },
    { code: 'mettet_fett', amount: 0.3 },
    { code: 'karbohydrater', amount: 0 },
    { code: 'sukkerarter', amount: 0 },
    { code: 'protein', amount: 24 },
    { code: 'salt', amount: 0.9 },
  ];
  const tuna = {
    name: 'Tunfisk i Vann 185g Rema 1000',
    brand: 'REMA 1000',
    ean: '7032069727508',
    image: 'https://img.test/t.jpg',
    weight: 185,
    weight_unit: 'g',
    nutrition,
  };

  it('reads a product with nutrition per 100 g', () => {
    expect(parseKassal(tuna.ean, tuna).food).toMatchObject({
      id: 'ean:7032069727508',
      source: 'kassalapp',
      name: 'Tunfisk i Vann 185g Rema 1000',
      brand: 'REMA 1000',
      packageGrams: 185,
      per100: { kcal: 102, protein: 24, carbs: 0, fat: 0.8, satFat: 0.3, salt: 0.9 },
    });
  });

  it('derives kcal from kJ and keeps name-only products as partial', () => {
    expect(
      parseKassal('1', { name: 'X', nutrition: nutrition.filter((n) => n.code !== 'energi_kcal') }).food?.per100.kcal,
    ).toBe(103);
    const r = parseKassal('2', { name: 'Kjøttdeig', brand: 'Xtra', weight: 0, nutrition: [] });
    expect(r.food).toBeUndefined();
    expect(r.partial).toMatchObject({ ean: '2', name: 'Kjøttdeig', brand: 'Xtra', packageGrams: undefined });
    const old = { ...tuna, image: 'https://api.vetduat.no/api/images/large/7032069727508' };
    expect(parseKassal(tuna.ean, old, nutrition, 'https://proxy.test').food?.image).toBe(
      'https://proxy.test/api/images/gtin/7032069727508',
    );
    expect(parseKassal(tuna.ean, tuna, nutrition, 'https://proxy.test').food?.image).toBe(tuna.image);
    const zeros = nutrition.map((n) => ({ ...n, amount: 0 }));
    expect(parseKassal('3', { name: 'Havregryn', nutrition: zeros }).food).toBeUndefined();
  });

  it('turns the HTML in Kassalapp ingredient lists into plain text', () => {
    const ingredients = 'Kremfl&#248;te, <b>hvetemel</b>, bringeb&#230;raroma &amp; salt';
    expect(parseKassal(tuna.ean, { ...tuna, ingredients }).food?.ingredientList).toBe(
      'Kremfløte, hvetemel, bringebæraroma & salt',
    );
  });

  it('puts complete hits first', async () => {
    const fetchMock = vi.fn(async (_url: string) =>
      json({ data: [{ name: 'No data', ean: '9' }, tuna, { name: 'No barcode' }] }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const results = await searchKassal('rema 1000 tunfisk', 'https://proxy.test');
    expect(fetchMock.mock.calls[0][0]).toBe('https://proxy.test/kassal/search?q=rema+1000+tunfisk');
    expect(results.map((r) => r.food?.name ?? r.partial?.name)).toEqual(['Tunfisk i Vann 185g Rema 1000', 'No data']);
  });

  it('leaves out catering packs no shop sells', async () => {
    const sack = {
      ...tuna,
      name: 'Havregryn Lettkokt Sekk 25kg',
      ean: '1',
      weight: 25,
      weight_unit: 'kg',
      store: null,
    };
    const tub = { ...tuna, name: 'Cottage Cheese 2,5kg Tine', ean: '2', weight: 2.5, weight_unit: 'kg' };
    const bag = {
      ...tuna,
      name: 'Poteter 10kg',
      ean: '3',
      weight: 10,
      weight_unit: 'kg',
      store: { name: 'Rema 1000' },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ data: [tuna, sack, tub, bag] })),
    );
    const names = (await searchKassal('x', 'https://proxy.test')).map((r) => r.food?.name);
    expect(names).toEqual(['Tunfisk i Vann 185g Rema 1000', 'Poteter 10kg']);
  });

  it('returns nothing when the worker has no key', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ error: 'not_configured' }, 501)),
    );
    expect(await searchKassal('melk', 'https://proxy.test')).toEqual([]);
    expect(await lookupKassal('7032069727508', 'https://proxy.test')).toBeUndefined();
  });

  it('reports rate limiting as busy', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({}, 429)),
    );
    await expect(searchKassal('melk', 'https://proxy.test')).rejects.toMatchObject({ kind: 'busy' });
  });

  it('picks the best-named listing for a barcode', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        json({
          data: {
            ean: tuna.ean,
            products: [
              { name: 'Tunfisk', brand: 'R' },
              { ...tuna, nutrition: undefined },
            ],
            nutrition,
          },
        }),
      ),
    );
    const r = await lookupKassal(tuna.ean, 'https://proxy.test');
    expect(r?.food).toMatchObject({ name: 'Tunfisk i Vann 185g Rema 1000', brand: 'REMA 1000', per100: { kcal: 102 } });
  });

  it('is asked before Open Food Facts', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        calls.push(url);
        if (url.includes('/api/products/search')) return json({ products: [] });
        if (url.includes('openfoodfacts')) return json({ status: 1, product: offProduct });
        return json({ data: { products: [tuna], nutrition } });
      }),
    );
    const r = await lookupBarcode(tuna.ean, 'https://proxy.test');
    expect(r.food?.source).toBe('kassalapp');
    expect(calls.some((url) => url.includes('openfoodfacts'))).toBe(false);
  });

  it('gets the picture from Open Food Facts when it has the nutrition but no picture', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/products/search')) return json({ products: [] });
        if (url.includes('openfoodfacts'))
          return json({ status: 1, product: { ...offProduct, image_front_small_url: 'https://off.test/p.jpg' } });
        return json({ data: { products: [{ ...tuna, image: null }], nutrition } });
      }),
    );
    const r = await lookupBarcode(tuna.ean, 'https://proxy.test');
    expect(r.food).toMatchObject({ source: 'kassalapp', name: tuna.name, image: 'https://off.test/p.jpg' });
  });

  it('throws when Open Food Facts is down and there is no Kassalapp', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/products/search')) return json({ products: [] });
        if (url.includes('openfoodfacts')) return json({}, 500);
        return json({ error: 'not_configured' }, 501);
      }),
    );
    await expect(lookupBarcode('123', 'https://proxy.test')).rejects.toBeInstanceOf(Error);
  });
});
