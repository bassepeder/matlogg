import { Component, type ReactNode } from 'react';

import { WhatsNew } from './components/WhatsNew';
import { isISODate, mealForTime } from './lib/dates';
import { db } from './lib/db';
import { exitDemo, isDemo } from './lib/demo';
import { useSettingsState, useToday } from './lib/hooks';
import { t, useLang } from './lib/i18n';
import { parseNum } from './lib/nutrition';
import { isDiaryPath, useRoute } from './lib/router';
import { mealsOf, type MealId } from './lib/types';
import { AddView } from './views/AddView';
import { BodyLogView } from './views/BodyLogView';
import { BodyView } from './views/BodyView';
import { DiaryView } from './views/DiaryView';
import { FoodEditView } from './views/FoodEditView';
import { FriendView } from './views/FriendView';
import { GroupView } from './views/GroupView';
import { ImportView } from './views/ImportView';
import { LogView } from './views/LogView';
import { MyFoodsView } from './views/MyFoodsView';
import { QuickAddView } from './views/QuickAddView';
import { RecipeEditView } from './views/RecipeEditView';
import { RecipesView } from './views/RecipesView';
import { ScanView } from './views/ScanView';
import { SettingsView } from './views/SettingsView';
import { ShoppingView } from './views/ShoppingView';
import { WeekView } from './views/WeekView';

function View() {
  const { path, parts, query } = useRoute();
  const settings = useSettingsState();
  const today = useToday();
  if (!settings) return null; // meals live in settings; wait so a custom meal in the URL resolves
  const meals = mealsOf(settings);
  const [section, a, b, c] = parts;
  const date = isISODate(a) ? a : today;
  const meal: MealId = b && meals.some((m) => m.id === b) ? b : mealForTime(new Date(), meals);

  switch (section) {
    case 'day':
      return <DiaryView key={date} date={date} />;
    case 'add':
      return <AddView key={date} date={date} meal={meal} initialQuery={query.get('q') ?? ''} />;
    case 'scan':
      return <ScanView date={date} meal={meal} />;
    case 'quick':
      return <QuickAddView date={date} meal={meal} />;
    case 'log':
      return (
        <LogView
          key={path}
          date={date}
          meal={meal}
          foodId={c}
          preset={{ n: parseNum(query.get('n')), u: query.get('u') ?? undefined }}
        />
      );
    case 'entry':
      return <LogView key={a} entryId={Number(a)} />;
    case 'group':
      return <GroupView key={path} date={date} group={b ?? ''} />;
    case 'week':
      return <WeekView date={date} />;
    case 'body':
      if (a === 'log') return <BodyLogView key={path} date={isISODate(b) ? b : undefined} />;
      return <BodyView />;
    case 'recipes':
      return <RecipesView key={path} date={date} meal={meal} />;
    case 'recipe':
      return <RecipeEditView key={path} query={query} />;
    case 'food':
      if (a === 'new') return <FoodEditView key={path} query={query} />;
      if (a?.startsWith('recipe:')) return <RecipeEditView key={a} id={a} query={query} />;
      return <FoodEditView key={a} id={a} query={query} />;
    case 'friend':
      return <FriendView key={path} code={query.get('c') ?? ''} />;
    case 'import':
      return <ImportView encoded={query.get('f') ?? ''} />;
    case 'shopping':
      return <ShoppingView />;
    case 'foods':
      return <MyFoodsView />;
    case 'settings':
      return <SettingsView page={a} />;
    default:
      return <DiaryView key={today} date={today} />;
  }
}

// Without this, an error while drawing a page leaves the whole app blank.
class Crash extends Component<{ path: string; children: ReactNode }, { failed: boolean; path: string }> {
  state = { failed: false, path: this.props.path };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  // Another page gets a fresh try.
  static getDerivedStateFromProps(props: { path: string }, state: { path: string }) {
    return props.path === state.path ? null : { failed: false, path: props.path };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="page">
        <p className="notice error" role="alert">
          {t('common.crashed')}
        </p>
        <button
          className="btn primary wide"
          onClick={() => {
            location.hash = '';
            location.reload();
          }}
        >
          {t('common.toDiary')}
        </button>
      </main>
    );
  }
}

export default function App() {
  const lang = useLang();
  const { path } = useRoute();
  return (
    <div className={isDemo() ? 'app demo' : 'app'} key={lang}>
      {isDemo() && (
        <div className="demo-banner" role="status">
          <span>{t('demo.banner')}</span>
          <button onClick={() => exitDemo(() => db.delete())}>{t('demo.exit')}</button>
        </div>
      )}
      <Crash path={path}>
        <View />
        {isDiaryPath(path) && <WhatsNew />}
      </Crash>
    </div>
  );
}
