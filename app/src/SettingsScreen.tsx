import { createResource, For, onMount, Show, type JSX } from 'solid-js';
import type { Device } from '../../shared/api';
import { api, log } from './api';
import { t, type Text } from './i18n';
import { loadPin } from './lock';
import { ads, hasPin, language, lockAge, lockUnrated, pairs, quality, setAds, setLanguage, setLockAge, setLockUnrated, setPairs, setQuality, setSubtitleSize, setTheme, subtitleSize, theme } from './settings';
import { askPin, logout, setChecking, setMessage, setQuestion, status } from './state';
import { restart } from './watch';

export function Settings() {
  onMount(loadPin);
  const [devices, { mutate, refetch }] = createResource(() => api.devices().catch((e: Error): Device[] => { log('devices: ' + e.message); return []; }));
  const remove = (d: Device) => setQuestion({ about: d.name, text: 'removeDevice', name: 'remove', yes: () => {
    mutate((list) => list?.filter((x) => x.id !== d.id));
    api.removeDevice(d.id).catch((e: Error) => { log('device not removed: ' + e.message); setMessage('notSaved'); void refetch(); });
  } });
  return <div class="panel settings" data-group data-top data-scroll>
    <h1>{t('settings')}</h1>
    <Choice title="theme" value={theme()} options={[['dark', () => t('dark')], ['light', () => t('light')]]} choose={setTheme} />
    {/* Each language is written in itself, so that it can be found from the other one. */}
    <Choice title="language" value={language()} options={[['hu', () => 'Magyar'], ['en', () => 'English']]} choose={setLanguage} />
    <Choice title="quality" value={quality()} options={[['fullHd', () => '1080p'], ['hd', () => '720p']]} choose={(q) => { setQuality(q); restart(); }} />
    <Choice title="pairs" value={pairs()} options={[['hd', () => t('onlyHd')], ['both', () => t('both')]]} choose={setPairs} />
    <Choice title="subtitleSize" value={subtitleSize()} options={[['small', () => t('small')], ['normal', () => t('normal')], ['large', () => t('large')]]} choose={setSubtitleSize} />
    <Choice title="ads" value={ads()} options={[['button', () => t('adsButton')], ['auto', () => t('adsAuto')], ['off', () => t('adsKeep')]]} choose={setAds} />
    <Show when={hasPin() === 'yes'} fallback={<section><h2>{t('lock')}</h2><p class="hint">{t(hasPin() === 'no' ? 'lockNeedsPin' : 'lockUnknown')}</p></section>}>
      {/* Every change needs the PIN, or the lock would keep nobody out. */}
      <Choice title="lock" value={lockAge()} options={[['off', () => t('off')], ['6', () => '6+'], ['12', () => '12+'], ['16', () => '16+'], ['18', () => '18+']]} choose={(a) => { if (a !== lockAge()) askPin(() => setLockAge(a)); }} />
      <Show when={lockAge() !== 'off'}>
        <Choice title="lockUnrated" value={lockUnrated()} options={[['lock', () => t('locked')], ['allow', () => t('allowed')]]} choose={(u) => { if (u !== lockUnrated()) askPin(() => setLockUnrated(u)); }} />
      </Show>
    </Show>
    <section>
      <h2>{t('devices')}</h2>
      <For each={devices()}>{(d) =>
        <Show when={!d.current} fallback={<p class="device">{d.name}<span>{t('thisDevice')}</span></p>}>
          <button class="device" data-nav onClick={() => remove(d)}>{d.name}<span>{t('remove')}</span></button>
        </Show>}
      </For>
    </section>
    <section>
      <h2>{t('account')}</h2>
      <div class="choices"><button data-nav onClick={() => setQuestion({ text: 'logoutSure', name: 'logout', yes: () => void logout() })}>{t('logout')}</button></div>
    </section>
    <section>
      <h2>{t('about')}</h2>
      <div class="choices"><button data-nav onClick={() => setChecking(true)}>{t('check')}</button></div>
    </section>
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
