import { URLSearchParams } from 'url';
import { HomePage } from '../../shared/api';
import { escape, Home, Visit } from './homePage';
import { Log } from './log';
import { Login } from './login';
import { readBody } from './respond';
import { EngineError, ErrorCode } from './util';

const hu = {
  title: 'Bejelentkezés a TV-n',
  step1: 'Jelentkezz be a Telekom-fiókoddal',
  step2: 'Egy egyszerű szöveges oldalra jutsz. Másold ki a teljes <b>webcímét</b> a címsorból, ne az oldal szövegét.',
  step3: 'Gyere vissza ide, és illeszd be. Ha beolvastad a kódot, magától elküldi:',
  code: 'A TV-n látható kód:',
  send: 'Küldés a TV-re',
  done: '<b>Kész.</b> Bezárhatod ezt az oldalt, a TV magától folytatja.',
  wrongCode: 'Nem ez a kód látható a TV-n.',
  locked: 'Túl sok hibás kód. Indítsd újra az alkalmazást a TV-n.',
  badAddress: 'Ebben a szövegben nincs bejelentkezés. A teljes webcímet másold ki.',
  loginExpired: 'Ez a bejelentkezés lejárt, vagy már felhasználták. Kezdd újra az 1. lépéstől.',
  network: 'A TV nem éri el a Telekomot. Próbáld újra.',
  other: 'A Telekom hibát jelzett. Próbáld újra.',
};
const en: typeof hu = {
  title: 'Log in on the TV',
  step1: 'Log in with your Telekom account',
  step2: 'You end up on a plain text page. Copy its whole <b>web address</b> from the address bar, not the text.',
  step3: 'Come back here and paste it. If you scanned the code, it is sent by itself:',
  code: 'Code shown on the TV:',
  send: 'Send to the TV',
  done: '<b>Done.</b> You can close this page; the TV carries on by itself.',
  wrongCode: 'That is not the code on the TV.',
  locked: 'Too many wrong codes. Restart the app on the TV.',
  badAddress: 'No login found in that text. Copy the whole web address.',
  loginExpired: 'That login has expired or was already used. Start again from step 1.',
  network: 'The TV cannot reach Telekom. Try again.',
  other: 'Telekom reported an error. Try again.',
};
export const texts = { hu, en };

export interface LoginServer { open(): Promise<HomePage> }

/** Sends what was pasted without another press. */
const SEND = `<script>var a=document.querySelector('textarea');a.oninput=function(){if(/refresh_token=[^&\\s]+/.test(a.value)){a.oninput=null;a.form.submit()}}</script>`;

/** Where a phone or computer sends the login to the TV. */
export function createLoginPage(login: Login, log: Log, home: Home): LoginServer {
  async function answer(v: Visit): Promise<void> {
    const t = texts[v.lang];
    const out = (status: number, body: string) => v.out(status, t.title, body);
    let known = v.code === 'right' ? v.url.searchParams.get('c')! : '';
    const form = async (problem = '') => `<p class="e" role="alert">${problem}</p><ol>` +
      `<li><a class="b" target="_blank" rel="noreferrer" href="${escape(await login.url())}">${t.step1}</a></li><li>${t.step2}</li>` +
      `<li><form method="post" action="/login"><label>${t.step3}<textarea name="address" required autocomplete="off"></textarea></label>` +
      (known ? `<input type="hidden" name="code" value="${escape(known)}">` : `<label>${t.code}<input name="code" required inputmode="numeric" autocomplete="off"></label>`) +
      `<button>${t.send}</button></form></li></ol>${known ? SEND : ''}`;

    if (v.route === 'GET /') return out(200, await form());
    if (v.route !== 'POST /login') return out(404, '');
    const f = new URLSearchParams((await readBody(v.req)).toString('utf8')), code = v.check(f.get('code') || '');
    if (code === 'locked') return out(403, t.locked);
    if (code === 'wrong') return out(403, await form(t.wrongCode));
    known = f.get('code')!;
    try { await login.accept(f.get('address') || ''); } catch (e) {
      log('login: ' + (e as Error).message);
      const why: ErrorCode = e instanceof EngineError ? e.code : 'internal';
      return out(400, await form(why === 'badAddress' || why === 'loginExpired' || why === 'network' ? t[why] : t.other));
    }
    out(200, `<p>${t.done}</p>`);
    home.close();
  }
  return { open: () => home.open('login', answer) };
}
