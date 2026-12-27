import qrcode from 'qrcode-generator';
import type { JSX } from 'solid-js';
import type { HomePage } from '../../shared/api';
import { t, type Text } from './i18n';

/** One path for all dark squares: sharp at any size. */
function qrPath(text: string): { size: number; path: string } {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const size = q.getModuleCount();
  let path = '';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (q.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  return { size, path };
}

export function Qr(p: { text: string }) {
  const qr = () => qrPath(p.text);
  return <svg viewBox={`-4 -4 ${qr().size + 8} ${qr().size + 8}`} shape-rendering="crispEdges"><path d={qr().path} /></svg>;
}

/** Where to go with a phone or computer, and the code for it. */
export function CodeScreen(p: { page: HomePage; heading: Text; about: Text; children: JSX.Element }) {
  return <>
    <div class="how">
      <h1>{t(p.heading)}</h1>
      <p>{t(p.about)}</p>
      <p class="big">{p.page.address}</p>
      <p>{t('loginCode')}</p>
      <p class="big code">{p.page.code}</p>
      {p.children}
    </div>
    <div class="scan">
      <Qr text={p.page.qr} />
      <p>{t('loginScan')}</p>
    </div>
  </>;
}
