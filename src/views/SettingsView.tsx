import { useSyncExternalStore } from 'react';

import { AboutSettings } from '../components/AboutSettings';
import { AppearanceSettings, LANG_NAMES } from '../components/AppearanceSettings';
import { ChangelogSettings } from '../components/ChangelogSettings';
import { ClaudeSettings } from '../components/ClaudeSettings';
import { DataSettings } from '../components/DataSettings';
import { FriendsSettings } from '../components/FriendsSettings';
import { GarminSettings } from '../components/GarminSettings';
import { GoalsSettings } from '../components/GoalsSettings';
import { TopBar } from '../components/Layout';
import { MealsSettings } from '../components/MealsSettings';
import { MenuRow } from '../components/MenuRow';
import { SourcesSettings } from '../components/SourcesSettings';
import { lastBackupAt, subscribeBackup } from '../lib/autobackup';
import { isDemo } from '../lib/demo';
import { agoLabel } from '../lib/friends';
import { useSettings } from '../lib/hooks';
import { detectLang, getLangSetting, t } from '../lib/i18n';
import { apiUrl } from '../lib/lookup';
import { fmt, resolveGoals } from '../lib/nutrition';
import { back, push } from '../lib/router';
import { shownSources, SOURCE_NAMES } from '../lib/sources';
import { getTheme } from '../lib/theme';
import { mealLabel, mealsOf, type Settings } from '../lib/types';

type Page = 'goals' | 'meals' | 'sources' | 'friends' | 'integrations' | 'appearance' | 'data' | 'changelog' | 'about';
const PAGES: Page[] = [
  'goals',
  'meals',
  'sources',
  'friends',
  'integrations',
  'appearance',
  'data',
  'changelog',
  'about',
];
const pageTitle = (page: Page) => t(page === 'friends' ? 'friends.title' : `settings.${page}`);

export function SettingsView(props: { page?: string }) {
  const settings = useSettings();
  const demo = isDemo();
  if (!PAGES.includes(props.page as Page)) return <Menu settings={settings} demo={demo} />;
  const page = props.page as Page;
  return (
    <>
      <TopBar title={pageTitle(page)} onBack={() => back('/settings')} />
      <main className="page">
        {page === 'goals' && <GoalsSettings settings={settings} />}
        {page === 'meals' && <MealsSettings meals={mealsOf(settings)} />}
        {page === 'sources' && <SourcesSettings settings={settings} />}
        {page === 'friends' && <FriendsSettings settings={settings} available={!!apiUrl()} demo={demo} />}
        {page === 'integrations' && !demo && !!apiUrl() && (
          <>
            <ClaudeSettings settings={settings} />
            <GarminSettings settings={settings} />
          </>
        )}
        {page === 'appearance' && <AppearanceSettings settings={settings} />}
        {page === 'data' && <DataSettings settings={settings} demo={demo} />}
        {page === 'changelog' && <ChangelogSettings demo={demo} />}
        {page === 'about' && <AboutSettings demo={demo} />}
      </main>
    </>
  );
}

function Menu({ settings, demo }: { settings: Settings; demo: boolean }) {
  const backedUpAt = useSyncExternalStore(subscribeBackup, lastBackupAt);
  const meals = mealsOf(settings);
  const g = resolveGoals(settings.goals);
  const goals = `${fmt(g.kcal)} kcal · ${fmt(g.protein)} g ${t('macro.proteinShort')}`;

  const following = settings.friends?.length ?? 0;
  const friends =
    [settings.share ? t('settings.menuSharing') : '', following ? t('settings.menuFollowing', { n: following }) : '']
      .filter(Boolean)
      .join(' · ') || t('settings.menuUnused');
  const integrations =
    [settings.claude && t('claude.title'), settings.garmin && t('garmin.title')].filter(Boolean).join(' · ') ||
    t('settings.menuUnused');
  const lang = getLangSetting();
  const theme = getTheme();
  const appearance = [
    lang === 'auto' ? LANG_NAMES[detectLang()] : LANG_NAMES[lang],
    t(theme === 'light' ? 'settings.themeLight' : theme === 'dark' ? 'settings.themeDark' : 'settings.themeAuto'),
  ].join(' · ');
  const backup = demo ? undefined : settings.backup;
  const unsaved = !!backup && !backup.saved;
  const backupStatus = !backup
    ? t('settings.menuBackupOff')
    : unsaved
      ? t('settings.menuCodeUnsaved')
      : backedUpAt
        ? t('backup.last', { when: agoLabel(backedUpAt) })
        : t('backup.on');

  return (
    <>
      <TopBar title={t('settings.title')} />
      <main className="page">
        <ul className="list card settings-menu">
          <MenuRow icon="flag" title={pageTitle('goals')} sub={goals} onClick={() => push('/settings/goals')} />
          <MenuRow
            icon="recipe"
            title={pageTitle('meals')}
            sub={meals.map((m) => mealLabel(m.id, meals)).join(', ')}
            onClick={() => push('/settings/meals')}
          />
          <MenuRow
            icon="search"
            title={pageTitle('sources')}
            sub={
              shownSources(settings)
                .map((id) => SOURCE_NAMES[id])
                .join(', ') || t('settings.sourcesNone')
            }
            onClick={() => push('/settings/sources')}
          />
        </ul>
        <ul className="list card settings-menu">
          <MenuRow icon="people" title={pageTitle('friends')} sub={friends} onClick={() => push('/settings/friends')} />
          <MenuRow
            icon="shield"
            title={pageTitle('data')}
            sub={backupStatus}
            warn={unsaved}
            onClick={() => push('/settings/data')}
          />
          {!demo && !!apiUrl() && (
            <MenuRow
              icon="plug"
              title={pageTitle('integrations')}
              sub={settings.garmin?.rejected ? t('garmin.menuRejected') : integrations}
              warn={settings.garmin?.rejected}
              onClick={() => push('/settings/integrations')}
            />
          )}
        </ul>
        <ul className="list card settings-menu">
          <MenuRow
            icon="sun"
            title={pageTitle('appearance')}
            sub={appearance}
            onClick={() => push('/settings/appearance')}
          />
          <MenuRow
            icon="calendar"
            title={pageTitle('changelog')}
            sub={t('settings.menuChangelog')}
            onClick={() => push('/settings/changelog')}
          />
          <MenuRow
            icon="info"
            title={pageTitle('about')}
            sub={t('settings.menuAbout')}
            onClick={() => push('/settings/about')}
          />
        </ul>
      </main>
    </>
  );
}
