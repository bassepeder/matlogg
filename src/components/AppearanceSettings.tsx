import { useState } from 'react';

import { saveSettings } from '../lib/db';
import { emojiOn, setEmojiOn } from '../lib/foodEmoji';
import { detectLang, getLangSetting, setLangSetting, t, type LangSetting } from '../lib/i18n';
import { getTheme, setTheme, type Theme } from '../lib/theme';
import { type Settings } from '../lib/types';
import { Icon } from './Icon';
import { Segmented } from './Layout';

export const LANG_NAMES = { nb: 'Norsk', en: 'English' } as const;

export function AppearanceSettings({ settings }: { settings: Settings }) {
  const [theme, setThemeState] = useState<Theme>(getTheme);
  const [emoji, setEmoji] = useState(emojiOn);
  return (
    <section className="card settings-rows">
      <div className="settings-row">
        <label htmlFor="lang">{t('settings.language')}</label>
        <div className="select-wrap">
          <select
            id="lang"
            value={getLangSetting()}
            onChange={(e) => setLangSetting(e.currentTarget.value as LangSetting)}
          >
            <option value="auto">
              {t('settings.langAuto')} ({LANG_NAMES[detectLang()]})
            </option>
            <option value="nb">{LANG_NAMES.nb}</option>
            <option value="en">{LANG_NAMES.en}</option>
          </select>
          <Icon name="next" size={18} />
        </div>
      </div>
      <div className="settings-row">
        <label>{t('settings.theme')}</label>
        <Segmented
          label={t('settings.theme')}
          value={theme}
          onChange={(v) => {
            setTheme(v);
            setThemeState(v);
          }}
          options={[
            { id: 'auto', label: t('settings.themeAuto') },
            { id: 'light', label: t('settings.themeLight') },
            { id: 'dark', label: t('settings.themeDark') },
          ]}
        />
      </div>
      <div className="settings-row">
        <label htmlFor="shopping-tab">
          {t('settings.shoppingTab')}
          <small className="muted">{t('settings.shoppingTabHint')}</small>
        </label>
        <input
          id="shopping-tab"
          type="checkbox"
          role="switch"
          className="switch"
          checked={!!settings.shoppingTab}
          onChange={(e) => saveSettings({ shoppingTab: e.currentTarget.checked })}
        />
      </div>
      <div className="settings-row">
        <label htmlFor="diary-images">
          {t('settings.diaryImages')}
          <small className="muted">{t('settings.diaryImagesHint')}</small>
        </label>
        <input
          id="diary-images"
          type="checkbox"
          role="switch"
          className="switch"
          checked={!!settings.diaryImages}
          onChange={(e) => saveSettings({ diaryImages: e.currentTarget.checked })}
        />
      </div>
      <div className="settings-row">
        <label htmlFor="search-processing">
          {t('settings.searchProcessing')}
          <small className="muted">{t('settings.searchProcessingHint')}</small>
        </label>
        <input
          id="search-processing"
          type="checkbox"
          role="switch"
          className="switch"
          checked={!!settings.searchProcessing}
          onChange={(e) => saveSettings({ searchProcessing: e.currentTarget.checked })}
        />
      </div>
      <div className="settings-row">
        <label htmlFor="food-emoji">
          {t('settings.foodEmoji')}
          <small className="muted">{t('settings.foodEmojiHint')}</small>
        </label>
        <input
          id="food-emoji"
          type="checkbox"
          role="switch"
          className="switch"
          checked={emoji}
          onChange={(e) => {
            setEmojiOn(e.currentTarget.checked);
            setEmoji(e.currentTarget.checked);
          }}
        />
      </div>
    </section>
  );
}
