import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';

import { Icon } from '../components/Icon';
import { TopBar } from '../components/Layout';
import { PhotoPicker } from '../components/PhotoPicker';
import { db, newId } from '../lib/db';
import { focusOnMount } from '../lib/focus';
import { useOnce } from '../lib/hooks';
import { t, type MessageKey } from '../lib/i18n';
import { isPhoto } from '../lib/image';
import { readLabel } from '../lib/label';
import { apiUrl } from '../lib/lookup';
import { kcalFromMacros, OPTIONAL_NUTRIENTS, parseNum, toInput } from '../lib/nutrition';
import { back, replace, useConfirmLeave } from '../lib/router';
import { shareFood } from '../lib/share';
import type { Food, Nutrients } from '../lib/types';
import { logPath } from './AddView';

const FIELDS: { key: keyof Nutrients; label: MessageKey; indent?: boolean }[] = [
  { key: 'kcal', label: 'field.kcal' },
  { key: 'protein', label: 'field.protein' },
  { key: 'carbs', label: 'field.carbs' },
  { key: 'sugar', label: 'field.sugar', indent: true },
  { key: 'fat', label: 'field.fat' },
  { key: 'satFat', label: 'field.satFat', indent: true },
  { key: 'fiber', label: 'field.fiber' },
  { key: 'salt', label: 'field.salt' },
];

type Form = Record<
  keyof Nutrients | 'name' | 'brand' | 'ean' | 'servingLabel' | 'servingGrams' | 'packageGrams',
  string
>;

const EMPTY_FORM: Form = {
  name: '',
  brand: '',
  ean: '',
  kcal: '',
  protein: '',
  carbs: '',
  sugar: '',
  fat: '',
  satFat: '',
  fiber: '',
  salt: '',
  servingLabel: '',
  servingGrams: '',
  packageGrams: '',
};

function formFromFood(f: Food): Form {
  const n = f.per100;
  const serving = f.portions?.[0];
  return {
    name: f.name,
    brand: f.brand ?? '',
    ean: f.ean ?? '',
    kcal: toInput(n.kcal),
    protein: toInput(n.protein),
    carbs: toInput(n.carbs),
    sugar: toInput(n.sugar),
    fat: toInput(n.fat),
    satFat: toInput(n.satFat),
    fiber: toInput(n.fiber),
    salt: toInput(n.salt),
    servingLabel: serving?.label ?? '',
    servingGrams: toInput(serving?.grams),
    packageGrams: toInput(f.packageGrams),
  };
}

const sameForm = (a: Form, b: Form) => (Object.keys(a) as (keyof Form)[]).every((k) => a[k] === b[k]);

export function FoodEditView({ id, query }: { id?: string; query: URLSearchParams }) {
  const loaded = useLiveQuery(async () => ({ food: id ? await db.foods.get(id) : undefined }), [id]);
  const existing = loaded?.food;
  const [form, setForm] = useState<Form | null>(
    id
      ? null
      : {
          ...EMPTY_FORM,
          ean: query.get('ean') ?? '',
          name: query.get('name') ?? '',
          brand: query.get('brand') ?? '',
          packageGrams: query.get('pkg') ?? '',
        },
  );
  const [error, setError] = useState('');
  const once = useOnce();
  const [info, setInfo] = useState('');
  const proxy = apiUrl();
  const photoRef = useRef<HTMLInputElement>(null);
  const [label, setLabel] = useState<
    { status: 'reading' } | { status: 'done' } | { status: 'error'; text: string } | null
  >(null);
  const [picked, setPicked] = useState<{ image?: string } | null>(null);
  const fromLookup = query.get('image') ?? undefined;
  const image = picked ? picked.image : (existing?.image ?? fromLookup);
  // A product picture is a URL, while a photo taken here is stored in the food itself.
  const productImage = existing?.productImage ?? (isPhoto(existing?.image) ? undefined : existing?.image) ?? fromLookup;
  const initialForm = useRef<Form | null>(null);
  if (form && !initialForm.current) initialForm.current = form;
  const changed =
    !!form &&
    !!initialForm.current &&
    (!sameForm(form, initialForm.current) || image !== (existing?.image ?? fromLookup));
  const release = useConfirmLeave(changed, t('common.discard'));

  async function onPhoto(file: File | undefined) {
    if (photoRef.current) photoRef.current.value = '';
    if (!file || !proxy) return;
    setLabel({ status: 'reading' });
    try {
      const values = await readLabel(file, proxy);
      setForm((f) =>
        f ? { ...f, ...Object.fromEntries(Object.entries(values).map(([k, v]) => [k, toInput(v)])) } : f,
      );
      setLabel({ status: 'done' });
    } catch (e) {
      setLabel({ status: 'error', text: (e as Error).message });
    }
  }

  useEffect(() => {
    if (id && existing && !form) setForm(formFromFood(existing));
  }, [id, existing, form]);

  if (id && loaded && !existing) {
    return (
      <>
        <TopBar title={t('food.title')} />
        <main className="page">
          <p className="empty">{t('food.gone')}</p>
        </main>
      </>
    );
  }
  if (!form) return <TopBar title={t('food.edit')} />;

  // Autofill can change several fields before the next render.
  const set = (key: keyof Form) => (e: ChangeEvent<HTMLInputElement>) => {
    const value = e.currentTarget.value;
    setForm((f) => (f ? { ...f, [key]: value } : f));
  };
  const macros = {
    protein: parseNum(form.protein),
    carbs: parseNum(form.carbs),
    fat: parseNum(form.fat),
    fiber: parseNum(form.fiber),
  };
  const estimate = Math.round(kcalFromMacros(macros));
  const energy = parseNum(form.kcal);
  // allow for rounding on the label
  const kcalOff = energy != null && estimate > 0 && Math.abs(energy - estimate) > Math.max(20, energy * 0.15);
  const warnings = [
    kcalOff && t('food.kcalOff', { kcal: estimate }),
    (parseNum(form.sugar) ?? 0) > (macros.carbs ?? Infinity) && t('food.sugarOff'),
    (parseNum(form.satFat) ?? 0) > (macros.fat ?? Infinity) && t('food.satFatOff'),
  ].filter((w) => !!w);
  const notice = query.get('notice');
  const date = query.get('date');
  const meal = query.get('meal') ?? undefined;

  async function save() {
    const f = form!;
    if (existing && image === existing.image && sameForm(f, formFromFood(existing))) return back('/foods');
    const name = f.name.trim();
    const kcal = parseNum(f.kcal) ?? (estimate > 0 ? estimate : undefined);
    if (!name) return setError(t('food.errName'));
    const amounts = [...FIELDS.map((x) => x.key), 'servingGrams', 'packageGrams'] as const;
    if (amounts.some((k) => f[k].trim() && !(parseNum(f[k])! >= 0))) return setError(t('food.errNumbers'));
    if (kcal == null) return setError(t('food.errKcal'));
    const ean = f.ean.replace(/\D/g, '') || undefined;
    // A barcode can only belong to one food.
    const clash = ean
      ? await db.foods
          .where('ean')
          .equals(ean)
          .filter((x) => x.id !== existing?.id)
          .first()
      : undefined;
    if (clash) return setError(t('food.errBarcode', { name: clash.name }));

    const per100: Nutrients = {
      kcal,
      protein: parseNum(f.protein) ?? 0,
      carbs: parseNum(f.carbs) ?? 0,
      fat: parseNum(f.fat) ?? 0,
    };
    for (const k of OPTIONAL_NUTRIENTS) {
      const v = parseNum(f[k]);
      if (v != null) per100[k] = v;
    }

    const servingGrams = parseNum(f.servingGrams);
    const serving =
      servingGrams && servingGrams > 0 ? [{ label: f.servingLabel.trim() || 'serving', grams: servingGrams }] : [];
    const otherPortions = existing?.portions?.slice(1) ?? [];
    const packageGrams = parseNum(f.packageGrams);

    let foodId = existing?.id;
    if (!foodId) {
      foodId = ean ? `ean:${ean}` : `custom:${newId()}`;
      if (ean && (await db.foods.get(foodId))) foodId = `custom:${newId()}`;
    }

    const food: Food = {
      ...existing,
      id: foodId,
      source: existing?.source ?? 'custom',
      name,
      brand: f.brand.trim() || undefined,
      ean,
      per100,
      portions: [...serving, ...otherPortions].length ? [...serving, ...otherPortions] : undefined,
      packageGrams: packageGrams && packageGrams > 0 ? packageGrams : undefined,
      image,
      productImage: productImage !== image ? productImage : undefined,
      ...(existing ? { edited: true } : {}),
      updatedAt: Date.now(),
    };
    await db.foods.put(food);

    release();
    if (!existing && date && meal) replace(logPath(date, meal, food.id));
    else back('/foods');
  }

  async function share() {
    if (existing && (await shareFood(existing))) setInfo(t('share.copied'));
  }

  async function remove() {
    if (!existing || !confirm(t('food.confirmDelete', { name: existing.name }))) return;
    await db.foods.delete(existing.id);
    release();
    back('/foods');
  }

  return (
    <>
      <TopBar
        title={existing ? t('food.edit') : t('food.new')}
        right={
          existing && (
            <button className="icon-btn" aria-label={t('share.button')} onClick={share}>
              <Icon name="share" />
            </button>
          )
        }
      />
      <main className="page with-action">
        {info && <p className="notice">{info}</p>}
        {notice === 'notfound' && <p className="notice">{t('food.notFound', { ean: form.ean })}</p>}
        {notice === 'nonutrition' && <p className="notice">{t('food.noNutrition')}</p>}

        <section className="card form">
          <PhotoPicker
            image={image}
            original={productImage}
            onChange={(next) => setPicked({ image: next })}
            onError={setError}
          >
            <label>
              <span className="field-label">{t('food.name')}</span>
              <input
                className="input"
                value={form.name}
                onChange={set('name')}
                ref={form.name ? undefined : focusOnMount}
              />
            </label>
          </PhotoPicker>
          <label>
            <span className="field-label">{t('food.brand')}</span>
            <input className="input" value={form.brand} onChange={set('brand')} />
          </label>
          <label>
            <span className="field-label">{t('food.barcode')}</span>
            <input className="input" inputMode="numeric" value={form.ean} onChange={set('ean')} />
          </label>
        </section>

        <h3 className="section-title">{t('food.per100')}</h3>
        <section className="card form nutrients-form">
          {proxy && (
            <>
              <button
                type="button"
                className="btn secondary wide label-photo"
                disabled={label?.status === 'reading'}
                onClick={() => photoRef.current?.click()}
              >
                <Icon name="camera" size={20} /> {label?.status === 'reading' ? t('label.reading') : t('label.button')}
              </button>
              <input
                ref={photoRef}
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                onChange={(e) => onPhoto(e.currentTarget.files?.[0])}
              />
              {(!label || label.status === 'reading') && <p className="hint">{t('label.hint')}</p>}
              {label?.status === 'done' && (
                <p className="notice" role="status">
                  {t('label.done')}
                </p>
              )}
              {label?.status === 'error' && (
                <p className="notice error" role="status">
                  {label.text}
                </p>
              )}
            </>
          )}
          {FIELDS.map((field) => (
            <label key={field.key} className={`inline-field${field.indent ? ' indent' : ''}`}>
              <span>{t(field.label)}</span>
              <input
                className="input"
                inputMode="decimal"
                value={form[field.key]}
                onChange={set(field.key)}
                placeholder={field.key === 'kcal' && estimate > 0 ? String(estimate) : ''}
              />
            </label>
          ))}
          {estimate > 0 && !kcalOff && (
            <p className="hint">
              {t('food.estimate', { kcal: estimate })}
              {!form.kcal && ` ${t('food.estimateUsed')}`}
            </p>
          )}
          {warnings.map((w) => (
            <p key={w} className="notice warn" role="status">
              {w}
            </p>
          ))}
        </section>

        <h3 className="section-title">{t('food.sizes')}</h3>
        <section className="card form">
          <div className="grid2">
            <label>
              <span className="field-label">{t('food.servingName')}</span>
              <input
                className="input"
                value={form.servingLabel}
                onChange={set('servingLabel')}
                placeholder={t('food.servingPlaceholder')}
              />
            </label>
            <label>
              <span className="field-label">{t('food.servingGrams')}</span>
              <input className="input" inputMode="decimal" value={form.servingGrams} onChange={set('servingGrams')} />
            </label>
          </div>
          <label>
            <span className="field-label">{t('food.packageGrams')}</span>
            <input className="input" inputMode="decimal" value={form.packageGrams} onChange={set('packageGrams')} />
          </label>
        </section>

        {existing && (
          <button className="btn danger-text wide" onClick={remove}>
            {t('food.delete')}
          </button>
        )}
      </main>
      <div className="action-bar">
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <button className="btn primary wide" onClick={() => once(save)}>
          {existing ? t('common.save') : date ? t('food.saveContinue') : t('food.save')}
        </button>
      </div>
    </>
  );
}
