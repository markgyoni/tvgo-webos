// What this TV can do and what went wrong last. Meant to be photographed, so it holds nothing private.
import { createResource, createSignal, For, Show } from 'solid-js';
import { api } from './api';
import { t } from './i18n';
import { useLayer } from './nav';
import { setChecking, status } from './state';
import { current, picture } from './watch';

const VIDEO = 'video/mp4; codecs="avc1.640028"';

/** How well a protection system works here: Telekom needs Widevine. */
async function drm(system: string, robustness: string[]): Promise<string> {
  if (!navigator.requestMediaKeySystemAccess) return 'no EME';
  const fine: string[] = [];
  for (const level of robustness) {
    try {
      await navigator.requestMediaKeySystemAccess(system, [{ initDataTypes: ['cenc'], videoCapabilities: [{ contentType: VIDEO, robustness: level }] }]);
      fine.push(level || 'yes');
    } catch (e) { /* not this one */ }
  }
  return fine.join(', ') || 'no';
}
function tv(): string {
  const system = window.webOSSystem || window.PalmSystem;
  try {
    const d = JSON.parse(system?.deviceInfo || '{}') as { modelName?: string; platformVersion?: string };
    return [d.modelName, d.platformVersion && 'firmware ' + d.platformVersion].filter(Boolean).join(', ') || '–';
  } catch (e) { return '–'; }
}
const plays = (type: string) => (window.MediaSource && MediaSource.isTypeSupported(type) ? 'yes' : 'no');

export function CheckPage() {
  let root!: HTMLDivElement;
  const [troubles] = createResource(() => api.troubles().catch((): string[] => []));
  const [widevine, setWidevine] = createSignal('…'), [playready, setPlayready] = createSignal('…');
  void drm('com.widevine.alpha', ['HW_SECURE_ALL', 'SW_SECURE_DECODE', 'SW_SECURE_CRYPTO', '']).then(setWidevine);
  void drm('com.microsoft.playready', ['']).then(setPlayready);
  // Technical names, the same in both languages.
  const facts = (): [string, string][] => [
    ['App', `${status()?.version || '–'}, service on Node ${status()?.node || '–'}`],
    ['TV', tv()],
    ['Browser', (navigator.userAgent.match(/Chrome\/[\d.]+/) || ['–'])[0]],
    ['Screen', `${innerWidth}×${innerHeight} @${devicePixelRatio}`],
    ['Widevine', widevine()],
    ['PlayReady', playready()],
    ['H.264 1080p', plays(VIDEO)],
    ['AAC, AC-3', `${plays('audio/mp4; codecs="mp4a.40.2"')}, ${plays('audio/mp4; codecs="ac-3"')}`],
    ['Playing', current() ? `${current()!.name} ${picture() || ''}` : '–'],
  ];
  useLayer(() => root, () => setChecking(false));
  return <div class="check" ref={root} role="dialog">
    <h1>{t('check')}</h1>
    <div class="facts"><For each={facts()}>{([name, value]) => <p><span>{name}</span>{value}</p>}</For></div>
    <h2>{t('lastTroubles')}</h2>
    <div class="troubles"><Show when={troubles()?.length} fallback={<p>{t('noTroubles')}</p>}><For each={troubles()}>{(line) => <p>{line}</p>}</For></Show></div>
    <button data-nav onClick={() => setChecking(false)}>{t('close')}</button>
  </div>;
}
