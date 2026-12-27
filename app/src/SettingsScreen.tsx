import { createEffect, createMemo, createResource, createSignal, For, Match, on as when, onMount, Show, Switch, type JSX } from 'solid-js';
import type { Device } from '../../shared/api';
import { api, log } from './api';
import { hexOf, type Hsl, PRESETS, RANGE } from './colours';
import { t, type Text } from './i18n';
import { loadPin } from './lock';
import { Logo } from './Logo';
import type { Key } from './nav';
import { accent, ads, bannerTime, custom, hasPin, language, lockAge, lockUnrated, pairs, setAccent, setAds, setBannerTime, setCustom, setLanguage, setLockAge, setLockUnrated, setPairs, setStartIn, setSubtitleSize, setTheme, startIn, subtitleSize, theme } from './settings';
import { askPin, logout, setChecking, setMessage, setQuestion, setTransferring, status } from './state';

const PARTS = ['look', 'watching', 'channels', 'lock', 'account', 'about'] as const;
const [part, setPart] = createSignal<typeof PARTS[number]>('look');

export function Settings() {
  let panel!: HTMLDivElement;
  onMount(loadPin);
  createEffect(when(part, () => { panel.scrollTop = 0; }, { defer: true }));
  return <>
    {/* A part shows as soon as it is in focus: there is nothing to confirm. */}
    <div class="categories" data-group data-tall>
      <For each={PARTS}>{(x) =>
        <button data-nav data-home={part() === x ? '' : undefined} classList={{ on: part() === x }} aria-current={part() === x ? 'true' : undefined} onFocus={() => setPart(x)} onClick={() => setPart(x)}>{t(x)}</button>}
      </For>
    </div>
    <div class="panel settings" data-group data-top data-scroll ref={panel}>
      <h1>{t(part())}</h1>
      <Switch>
        <Match when={part() === 'look'}><Look /></Match>
        <Match when={part() === 'watching'}>
          <Choice title="subtitleSize" value={subtitleSize()} options={[['small', () => t('small')], ['normal', () => t('normal')], ['large', () => t('large')]]} choose={setSubtitleSize} />
          <Choice title="ads" value={ads()} options={[['button', () => t('adsButton')], ['auto', () => t('adsAuto')], ['off', () => t('adsKeep')]]} choose={setAds} />
          <Choice title="bannerTime" value={bannerTime()} options={[['3', () => '3 ' + t('seconds')], ['5', () => '5 ' + t('seconds')], ['10', () => '10 ' + t('seconds')]]} choose={setBannerTime} />
        </Match>
        <Match when={part() === 'channels'}>
          <Choice title="startIn" value={startIn()} options={[['all', () => t('all')], ['favourites', () => t('favourites')]]} choose={setStartIn} />
          <Choice title="pairs" value={pairs()} options={[['hd', () => t('onlyHd')], ['both', () => t('both')]]} choose={setPairs} />
          <p class="hint">{t('hiddenHint')}</p>
        </Match>
        <Match when={part() === 'lock'}><Lock /></Match>
        <Match when={part() === 'account'}><Account /></Match>
        <Match when={part() === 'about'}>
          <div class="brand"><Logo /><div><p class="name">{t('appName')}</p><p>{t('version')} {status()?.version}</p></div></div>
          <p class="hint">{t('unofficial')}</p>
          <div class="choices"><button data-nav onClick={() => setChecking(true)}>{t('check')}</button></div>
        </Match>
      </Switch>
    </div>
  </>;
}

function Look() {
  const colour = (c: string, name: Text) => () => <><span class="swatch" style={{ background: c }} />{t(name)}</>;
  return <>
    <Choice title="theme" value={theme()} options={[['dark', () => t('dark')], ['black', () => t('black')], ['light', () => t('light')]]} choose={setTheme} />
    <Choice title="accent" wrap value={accent()} choose={setAccent} options={[
      ['magenta', colour(PRESETS.magenta, 'magenta')], ['orange', colour(PRESETS.orange, 'orange')], ['blue', colour(PRESETS.blue, 'blue')],
      ['custom', () => <><span class="swatch" style={{ background: hexOf(custom()) }} />{t('custom')}</>]]} />
    <Show when={accent() === 'custom'}>
      <Slider name="hue" of="h" from={0} to={359} step={5} />
      <Slider name="saturation" of="s" from={RANGE.s[0]} to={RANGE.s[1]} step={5} />
      <Slider name="lightness" of="l" from={RANGE.l[0]} to={RANGE.l[1]} step={2} />
    </Show>
    {/* Each language is written in itself, so that it can be found from the other one. */}
    <Choice title="language" value={language()} options={[['hu', () => 'Magyar'], ['en', () => 'English']]} choose={setLanguage} />
  </>;
}

// Left and right belong to the slider in focus.
const sliders = new Map<Element, (by: number) => void>();
export function settingsKey(key: Key): boolean {
  const slide = document.activeElement && sliders.get(document.activeElement);
  if (!slide || (key !== 'left' && key !== 'right')) return false;
  slide(key === 'left' ? -1 : 1);
  return true;
}

/** One of the three numbers that make up the viewer's own colour. */
function Slider(p: { name: Text; of: keyof Hsl; from: number; to: number; step: number }) {
  let track!: HTMLSpanElement;
  const value = () => custom()[p.of];
  const set = (v: number) => setCustom({ ...custom(), [p.of]: p.of === 'h' ? (v + 360) % 360 : Math.max(p.from, Math.min(p.to, v)) });
  const point = (e: MouseEvent) => { const b = track.getBoundingClientRect(); set(Math.round(p.from + Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * (p.to - p.from))); };
  // What the colour would be along the way.
  const colours = createMemo(() => [0, 1, 2, 3, 4, 5, 6].map((i) => hexOf({ ...custom(), [p.of]: p.from + (i / 6) * (p.to - p.from) })).join());
  const listen = (e: HTMLElement) => { sliders.set(e, (by) => set(value() + by * p.step)); };
  return <button class="slider" data-nav role="slider" aria-label={t(p.name)} aria-valuemin={p.from} aria-valuemax={p.to} aria-valuenow={value()} ref={listen}
    onClick={(e) => { if (e.detail) point(e); }} onMouseMove={(e) => { if (e.buttons & 1) point(e); }}>
    <span class="name">{t(p.name)}</span>
    <span class="track" ref={track} style={{ background: `linear-gradient(90deg, ${colours()})` }}><span class="knob" style={{ left: `${((value() - p.from) / (p.to - p.from)) * 100}%`, background: hexOf(custom()) }} /></span>
  </button>;
}

function Lock() {
  return <Show when={hasPin() === 'yes'} fallback={<p class="hint">{t(hasPin() === 'no' ? 'lockNeedsPin' : 'lockUnknown')}</p>}>
    {/* Every change needs the PIN, or the lock would keep nobody out. */}
    <Choice title="lockAge" value={lockAge()} options={[['off', () => t('off')], ['6', () => '6+'], ['12', () => '12+'], ['16', () => '16+'], ['18', () => '18+']]} choose={(a) => { if (a !== lockAge()) askPin(() => setLockAge(a)); }} />
    <Show when={lockAge() !== 'off'}>
      <Choice title="lockUnrated" value={lockUnrated()} options={[['lock', () => t('locked')], ['allow', () => t('allowed')]]} choose={(u) => { if (u !== lockUnrated()) askPin(() => setLockUnrated(u)); }} />
    </Show>
  </Show>;
}

function Account() {
  const [devices, { mutate, refetch }] = createResource(() => api.devices().catch((e: Error): Device[] => { log('devices: ' + e.message); return []; }));
  const remove = (d: Device) => setQuestion({ about: d.name, text: 'removeDevice', name: 'remove', yes: () => {
    mutate((list) => list?.filter((x) => x.id !== d.id));
    api.removeDevice(d.id).catch((e: Error) => { log('device not removed: ' + e.message); setMessage('notSaved'); void refetch(); });
  } });
  return <>
    <section>
      <h2>{t('devices')}</h2>
      <For each={devices()}>{(d) =>
        <Show when={!d.current} fallback={<p class="device">{d.name}<span>{t('thisDevice')}</span></p>}>
          <button class="device" data-nav onClick={() => remove(d)}>{d.name}<span>{t('remove')}</span></button>
        </Show>}
      </For>
    </section>
    <section>
      <h2>{t('transferAbout')}</h2>
      <div class="choices"><button data-nav onClick={() => setTransferring(true)}>{t('transfer')}</button></div>
      <p class="hint">{t('transferHint')}</p>
    </section>
    <section>
      <div class="choices"><button data-nav onClick={() => setQuestion({ text: 'logoutSure', name: 'logout', yes: () => void logout() })}>{t('logout')}</button></div>
    </section>
  </>;
}

function Choice<T extends string>(p: { title: Text; value: T; options: [T, () => JSX.Element][]; choose: (v: T) => void; wrap?: boolean }) {
  return <section role="radiogroup" aria-label={t(p.title)}>
    <h2>{t(p.title)}</h2>
    <div class="choices" classList={{ wrap: p.wrap }}>
      <For each={p.options}>{([value, name]) =>
        <button data-nav role="radio" aria-checked={p.value === value} classList={{ on: p.value === value }} onClick={() => p.choose(value)}>{name()}</button>}
      </For>
    </div>
  </section>;
}
