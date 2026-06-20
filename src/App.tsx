import { isISODate } from './lib/dates';
import { useToday } from './lib/hooks';
import { useLang } from './lib/i18n';
import { useRoute } from './lib/router';
import { DiaryView } from './views/DiaryView';

function View() {
  const { parts } = useRoute();
  const today = useToday();
  const [section, a] = parts;
  const date = isISODate(a) ? a : today;

  switch (section) {
    case 'day':
      return <DiaryView key={date} date={date} />;
    default:
      return <DiaryView key={today} date={today} />;
  }
}

export default function App() {
  const lang = useLang();
  return (
    <div className="app" key={lang}>
      <View />
    </div>
  );
}
