import { saveSettings } from '../lib/db';
import { t } from '../lib/i18n';
import { energyDiff, fmtKcal, goalsOn } from '../lib/nutrition';
import { flipDay, isTrainingDay, splits } from '../lib/training';
import type { Settings } from '../lib/types';

export function TrainingDay({ settings, date }: { settings: Settings; date: string }) {
  const diff = energyDiff(settings, date);
  if (diff) {
    return (
      <p className="training-day">
        {t(diff > 0 ? 'garmin.goalUp' : 'garmin.goalDown', { kcal: fmtKcal(Math.abs(diff)) })}
      </p>
    );
  }
  const training = goalsOn(settings, date).training;
  if (!splits(training)) return null;
  const flipped = settings.flippedDays ?? [];
  const on = isTrainingDay(training, flipped, date);
  const flip = () => saveSettings({ flippedDays: flipDay(flipped, date) });
  return (
    <p className="training-day">
      <strong>{t(on ? 'training.day' : 'training.restDay')}</strong>
      <button type="button" onClick={flip}>
        {t(on ? 'training.toRest' : 'training.toTraining')}
      </button>
    </p>
  );
}
