import { createEffect, For, Match, on, Switch, type JSX } from 'solid-js';
import { Channels, movingKey } from './Channels';
import { Continue } from './Continue';
import { Guide, guideKey } from './Guide';
import { t, type Text } from './i18n';
import { refocus, useLayer } from './nav';
import { language, quality, setLanguage, setQuality, setTheme, theme } from './settings';
import { closeMenu, menu, setMenu, status, type Menu as Tab } from './state';
import { restart } from './watch';

const TABS: { id: Tab; icon: string }[] = [
  { id: 'channels', icon: 'M4 6h16M4 12h16M4 18h16' },
  { id: 'guide', icon: 'M4 6h16v14H4zM4 11h16M8 3.5v4M16 3.5v4' },
  { id: 'continue', icon: 'M12 4a8 8 0 1 1-7.4 5M4 4v5h5M12 8v4.5l3 2' },
  { id: 'settings', icon: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5' },
];

export function Menu() {
  let root!: HTMLDivElement;
  useLayer(() => root, closeMenu, (key) => movingKey(key) || guideKey(key));
  createEffect(on(menu, () => queueMicrotask(refocus), { defer: true }));
  return <div class="menu" ref={root}>
    <nav class="rail" data-group>
      <For each={TABS}>{(tab) =>
        <button data-nav data-home={menu() === tab.id ? '' : undefined} classList={{ on: menu() === tab.id }} aria-current={menu() === tab.id ? 'page' : undefined} onClick={() => setMenu(tab.id)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={tab.icon} /></svg>
          <span>{t(tab.id)}</span>
        </button>}
      </For>
    </nav>
    <Switch>
      <Match when={menu() === 'channels'}><Channels /></Match>
      <Match when={menu() === 'guide'}><Guide /></Match>
      <Match when={menu() === 'continue'}><Continue /></Match>
      <Match when={menu() === 'settings'}><Settings /></Match>
    </Switch>
  </div>;
}

function Settings() {
  return <div class="panel settings" data-group data-top data-scroll>
    <h1>{t('settings')}</h1>
    <Choice title="theme" value={theme()} options={[['dark', () => t('dark')], ['light', () => t('light')]]} choose={setTheme} />
    {/* Each language is written in itself, so that it can be found from the other one. */}
    <Choice title="language" value={language()} options={[['hu', () => 'Magyar'], ['en', () => 'English']]} choose={setLanguage} />
    <Choice title="quality" value={quality()} options={[['fullHd', () => '1080p'], ['hd', () => '720p']]} choose={(q) => { setQuality(q); restart(); }} />
    <p class="small">{t('version')} {status()?.version}</p>
  </div>;
}

function Choice<T extends string>(p: { title: Text; value: T; options: [T, () => JSX.Element][]; choose: (v: T) => void }) {
  return <section role="radiogroup" aria-label={t(p.title)}>
    <h2>{t(p.title)}</h2>
    <div class="choices">
      <For each={p.options}>{([value, name]) =>
        <button data-nav role="radio" aria-checked={p.value === value} classList={{ on: p.value === value }} onClick={() => p.choose(value)}>{name()}</button>}
      </For>
    </div>
  </section>;
}
