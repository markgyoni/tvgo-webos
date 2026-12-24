import { createEffect, For, Match, on, Show, Switch } from 'solid-js';
import { Channels, movingKey } from './Channels';
import { Continue } from './Continue';
import { Guide, guideKey } from './Guide';
import { t } from './i18n';
import { Logo } from './Logo';
import { refocus, useLayer } from './nav';
import { Search, searchKey } from './Search';
import { Series } from './Series';
import { clock, hour } from './onair';
import { menuClock } from './settings';
import { Settings, settingsKey } from './SettingsScreen';
import { closeMenu, menu, setMenu, type Menu as Tab } from './state';

const TABS: { id: Tab; icon: string }[] = [
  { id: 'channels', icon: 'M4 6h16M4 12h16M4 18h16' },
  { id: 'guide', icon: 'M4 6h16v14H4zM4 11h16M8 3.5v4M16 3.5v4' },
  { id: 'continue', icon: 'M12 4a8 8 0 1 1-7.4 5M4 4v5h5M12 8v4.5l3 2' },
  { id: 'series', icon: 'M4 8h16v12H4zM8 4l4 4 4-4M10.5 11.5v5l4-2.5z' },
  { id: 'search', icon: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.5 15.5L20.5 20.5' },
  { id: 'settings', icon: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5' },
];

export function Menu() {
  let root!: HTMLDivElement;
  useLayer(() => root, closeMenu, (key) => movingKey(key) || guideKey(key) || searchKey(key) || settingsKey(key));
  createEffect(on(menu, () => queueMicrotask(refocus), { defer: true }));
  return <div class="menu" ref={root}>
    <nav class="rail" data-group>
      <div class="brand"><Logo /><p class="name">{t('appName')}</p><p>{t('appPart')}</p></div>
      <For each={TABS}>{(tab) =>
        <button data-nav data-home={menu() === tab.id ? '' : undefined} classList={{ on: menu() === tab.id }} aria-current={menu() === tab.id ? 'page' : undefined} onClick={() => setMenu(tab.id)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={tab.icon} /></svg>
          <span>{t(tab.id)}</span>
        </button>}
      </For>
      <Show when={menuClock() === 'on'}><p class="clock">{hour(clock())}</p></Show>
    </nav>
    <Switch>
      <Match when={menu() === 'channels'}><Channels /></Match>
      <Match when={menu() === 'guide'}><Guide /></Match>
      <Match when={menu() === 'continue'}><Continue /></Match>
      <Match when={menu() === 'series'}><Series /></Match>
      <Match when={menu() === 'search'}><Search /></Match>
      <Match when={menu() === 'settings'}><Settings /></Match>
    </Switch>
  </div>;
}
