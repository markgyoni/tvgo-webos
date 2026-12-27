// The page where settings are saved to a phone or computer, or sent back to the TV. The app checks what arrives and asks before it uses it.
import { HomePage } from '../../shared/api';
import { FILE_LIMIT, FileProblem, readFile } from '../../shared/settingsFile';
import { escape, Home, Visit } from './homePage';
import { readBody } from './respond';

const hu = {
  title: 'A TV beállításai',
  save: 'Beállítások letöltése',
  saveHint: 'A fájlban nincs benne a bejelentkezésed, és az sem, ami a Telekom-fiókodban van, például a kedvencek.',
  load: 'Beállítások feltöltése',
  loadHint: 'Válaszd ki a korábban letöltött fájlt. A TV megkérdezi, mielőtt átveszi.',
  code: 'A TV-n látható kód:',
  go: 'Tovább',
  done: 'Megérkezett. A folytatáshoz nézz a TV-re.',
  wrongCode: 'Nem ez a kód látható a TV-n.',
  locked: 'Túl sok hibás kód. Zárd be a TV-n ezt a képernyőt, és nyisd meg újra.',
  fileForeign: 'Ebben a fájlban nincsenek TVGO-WebOS-beállítások.',
  fileNewer: 'Ez a fájl az alkalmazás újabb verziójából való. Frissítsd előbb az alkalmazást a TV-n.',
  failed: 'Nem sikerült elküldeni. A TV-n nyitva van még ez a képernyő?',
};
const en: typeof hu = {
  title: 'Settings of the TV',
  save: 'Download settings',
  saveHint: 'The file does not hold your login, nor what is on your Telekom account, such as favourites.',
  load: 'Upload settings',
  loadHint: 'Choose the file that you downloaded before. The TV asks before it uses it.',
  code: 'Code shown on the TV:',
  go: 'Continue',
  done: 'It has arrived. Look at the TV to go on.',
  wrongCode: 'That is not the code on the TV.',
  locked: 'Too many wrong codes. Close this screen on the TV and open it again.',
  fileForeign: 'This file does not hold settings of TVGO-WebOS.',
  fileNewer: 'This file is from a newer version of the app. Update the app on the TV first.',
  failed: 'It could not be sent. Is this screen still open on the TV?',
};
export const texts = { hu, en };

export interface Transfer {
  /** Offers this file. Called again, it offers the new one on the same page. */
  open(file: string): Promise<HomePage>;
  /** What was sent to the TV, once. */
  sent(): string | null;
  close(): void;
}

export function createTransfer(home: Home): Transfer {
  let file = '', arrived: string | null = null;

  async function answer(v: Visit): Promise<void> {
    const t = texts[v.lang], given = v.url.searchParams.get('c');
    const plain = (status: number, text: string) => { v.res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }); v.res.end(text); };
    const ask = (problem = '') => `<p class="e" role="alert">${problem}</p><form action="/"><label>${t.code}<input name="c" required inputmode="numeric" autocomplete="off"></label><button>${t.go}</button></form>`;
    if (v.route === 'GET /' && v.code === 'none') return v.out(200, t.title, ask());
    if (['GET /', 'GET /settings', 'POST /settings'].indexOf(v.route) < 0) return v.out(404, t.title, '');
    if (v.code !== 'right') {
      const why = v.code === 'locked' ? t.locked : t.wrongCode;
      return v.route === 'POST /settings' ? plain(403, why) : v.out(403, t.title, v.code === 'locked' ? `<p class="e" role="alert">${why}</p>` : ask(why));
    }
    if (v.route === 'GET /settings') {
      v.res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="tvgo-webos-settings-${new Date().toISOString().slice(0, 10)}.json"` });
      return v.res.end(file) as unknown as void;
    }
    if (v.route === 'POST /settings') {
      if (Number(v.req.headers['content-length'] || 0) > FILE_LIMIT) return plain(413, t.fileForeign);
      const text = (await readBody(v.req)).toString('utf8'), read = readFile(text);
      if ('problem' in read) return plain(400, t[read.problem as FileProblem]);
      arrived = text;
      return plain(200, t.done);
    }
    const at = `/settings?c=${escape(given!)}`;
    v.out(200, t.title, `<p><a class="b" href="${at}">${t.save}</a></p><p>${t.saveHint}</p><p><label class="b">${t.load}<input type="file" id="f" accept=".json,application/json"></label></p><p>${t.loadHint}</p>` +
      `<p id="r" role="status"></p><script>var f=document.getElementById('f'),r=document.getElementById('r');f.onchange=function(){if(!f.files[0])return;r.className='';r.textContent='…';` +
      `fetch('${at}',{method:'POST',body:f.files[0]}).then(function(a){r.className=a.ok?'':'e';return a.text()}).then(function(s){r.textContent=s},function(){r.className='e';r.textContent=${JSON.stringify(t.failed)}});f.value=''}</script>`);
  }

  return {
    open(settings) {
      file = settings;
      arrived = null;
      return home.open('settings', answer);
    },
    sent() { const text = arrived; arrived = null; return text; },
    close: () => home.close(),
  };
}
