// Exporting settings to a phone or computer, and importing them from there.
import { createEffect, createResource, createSignal, For, onCleanup, Show } from 'solid-js';
import { readFile, type Saved, writeFile } from '../../shared/settingsFile';
import { api, log } from './api';
import { CodeScreen } from './CodeScreen';
import { t, type Text } from './i18n';
import { refocus, useLayer } from './nav';
import { explain } from './player';
import { changes, exported, hasPin, namesOf, take } from './settings';
import { askPin, setMessage, setTransferring } from './state';

const GUARDED = ['lockAge', 'lockUnrated'];

export function Transfer() {
  let root!: HTMLDivElement, gone = false, asking = false;
  const close = () => setTransferring(false);
  const [trouble, setTrouble] = createSignal<Text | null>(null);
  /** What has arrived, and which settings it changes. */
  const [offer, setOffer] = createSignal<{ settings: Saved; keys: string[] } | null>(null);
  useLayer(() => root, () => { if (offer()) setOffer(null); else close(); });
  const [page] = createResource(async () => {
    try { return await api.openTransfer(writeFile(exported())); } catch (e) { setTrouble(explain(e).text); return undefined; }
  });
  createEffect(() => { page(); trouble(); offer(); queueMicrotask(refocus); });

  function look(text: string): void {
    const read = readFile(text);
    if ('problem' in read) return void setTrouble(read.problem);
    const keys = changes(read.settings);
    if (!keys) return void setTrouble('fileDamaged');
    if (!keys.length) return void setTrouble('fileSame');
    setTrouble(null);
    setOffer({ settings: read.settings, keys });
  }
  const timer = setInterval(async () => {
    if (asking || !page() || offer()) return;
    asking = true;
    try { const { file } = await api.sent(); if (file !== null && !gone) look(file); } catch (e) { /* asked again in a second */ }
    asking = false;
  }, 1000);
  onCleanup(() => {
    gone = true;
    clearInterval(timer);
    api.closeTransfer().catch((e: Error) => log('settings page: ' + e.message));
  });

  function use(): void {
    const { settings, keys } = offer()!;
    const now = () => { take(settings, keys); close(); setMessage('imported'); };
    // Or a file would be a way around the lock. Without a PIN on the account there is none.
    if (hasPin() !== 'no' && keys.some((k) => GUARDED.indexOf(k) >= 0)) askPin(now); else now();
  }

  return <div class="login transfer" ref={root} role="dialog">
    <Show when={offer()} fallback={<Show when={page()} fallback={<div class="how"><p>{t(trouble() || 'loading')}</p><button data-nav onClick={close}>{t('close')}</button></div>}>{(p) =>
      <CodeScreen page={p()} heading="transfer" about="transferOpen">
        <Show when={trouble()}>{(x) => <p class="trouble" role="alert">{t(x())}</p>}</Show>
        <button data-nav onClick={close}>{t('close')}</button>
      </CodeScreen>}
    </Show>}>{(o) =>
      <div class="how offer">
        <h1>{t('importSure')}</h1>
        <p>{t('importChanges')}</p>
        <ul><For each={namesOf(o().keys)}>{(name) => <li>{t(name)}</li>}</For></ul>
        <button data-nav data-first onClick={use}>{t('import')}</button>
        <button data-nav onClick={() => setOffer(null)}>{t('cancel')}</button>
      </div>}
    </Show>
  </div>;
}
