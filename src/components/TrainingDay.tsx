import { saveSettings } from '../lib/db';
import { t } from '../lib/i18n';
import { goalsOn } from '../lib/nutrition';
import { isTrainingDay, splits } from '../lib/training';
import type { Settings } from '../lib/types';

export function TrainingDay({ settings, date }: { settings: Settings; date: string }) {
  const training = goalsOn(settings, date).training;
  if (!splits(training)) return null;
  const flipped = settings.flippedDays ?? [];
  const on = isTrainingDay(training, flipped, date);
  const flip = () =>
    saveSettings({ flippedDays: flipped.includes(date) ? flipped.filter((d) => d !== date) : [...flipped, date] });
  return (
    <p className="training-day">
      <strong>{t(on ? 'training.day' : 'training.restDay')}</strong>
      <button type="button" onClick={flip}>
        {t(on ? 'training.toRest' : 'training.toTraining')}
      </button>
    </p>
  );
}
