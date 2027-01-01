import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';

import { shownTabs } from '../components/Layout';
import { getSettings, saveSettings } from './db';

const tabs = async () => shownTabs(await getSettings()).map((tab) => tab.id);

it('shows the shopping tab until it is turned off', async () => {
  const all = ['diary', 'week', 'body', 'shopping', 'foods'];
  expect(await tabs()).toEqual(all);
  await saveSettings({ shoppingTab: false });
  expect(await tabs()).toEqual(['diary', 'week', 'body', 'foods']);
  await saveSettings({ shoppingTab: true });
  expect(await tabs()).toEqual(all);
});
