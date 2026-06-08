import { useLang } from './lib/i18n';

export default function App() {
  const lang = useLang();
  return <div className="app" key={lang} />;
}
