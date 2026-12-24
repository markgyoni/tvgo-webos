import { language } from './settings';

// Hungarian is the reference: the type makes a missing English text a build error.
const hu = {
  channels: 'Csatornák',
  guide: 'Műsor',
  settings: 'Beállítások',
  now: 'Most',
  dayBefore: 'Előző nap',
  dayAfter: 'Következő nap',
  today: 'Ma',
  yesterday: 'Tegnap',
  tomorrow: 'Holnap',
  noGuide: 'Nincs műsorinformáció',
  loading: 'Betöltés…',
  watch: 'Megnézem',
  watchChannel: 'Csatorna nézése',
  close: 'Bezárás',
  all: 'Összes',
  favourites: 'Kedvencek',
  radio: 'Rádió',
  noFavourites: 'Még nincs kedvenc csatornád. Egy csatornán állva nyomd meg a jobbra gombot, és vedd fel.',
  favouriteAdd: 'Kedvenc',
  favouriteRemove: 'Nem kedvenc',
  move: 'Áthelyezés',
  moveHint: 'Vidd a helyére a fel és le gombbal, majd nyomd meg az OK-t. A Vissza gomb elveti.',
  notSaved: 'A Telekom nem mentette el a változást. Próbáld újra később.',
  theme: 'Megjelenés',
  dark: 'Sötét',
  light: 'Világos',
  language: 'Nyelv',
  quality: 'Legjobb minőség',
  version: 'Verzió',
  loginTitle: 'Bejelentkezés',
  loginOpen: 'Nyisd meg ezt a címet a telefonodon vagy a számítógépeden. Ugyanazon a hálózaton legyen, mint a TV.',
  loginScan: 'Vagy olvasd be a kódot a telefonoddal.',
  loginCode: 'Kód',
  starting: 'Indítás…',
  previous: 'Előző csatorna',
  audio: 'Hang',
  subtitles: 'Felirat',
  sleep: 'Elalvás',
  off: 'Ki',
  minutes: 'perc',
  originalLanguage: 'Eredeti nyelv',
  audioDescription: 'narrációval',
  sleepSoon: 'A lejátszás egy percen belül leáll. Nyomj meg egy gombot a folytatáshoz.',
  stalled: 'Megakadt az adás.',
  retrying: 'Újrapróbálom…',
  noChannels: 'Ehhez az előfizetéshez nem tartozik csatorna.',
  errorNotLoggedIn: 'Nem vagy bejelentkezve.',
  errorLoginExpired: 'A bejelentkezésed lejárt. Jelentkezz be újra.',
  errorNetwork: 'Nem érhető el a Telekom. Ellenőrizd az internetkapcsolatot.',
  errorTelekom: 'A Telekom hibát jelzett. Próbáld újra később.',
  errorVpn: 'A Telekom nem engedi a lejátszást erről az internetcímről. Kapcsold ki a VPN-t.',
  errorNotSubscribed: 'Ez a csatorna nincs benne az előfizetésedben.',
  errorUnknownChannel: 'Ez a csatorna már nem érhető el.',
  errorLicence: 'A Telekom nem adott engedélyt a lejátszásra.',
  errorDrm: 'A TV nem tudja lejátszani ezt a védett adást.',
  errorPlayback: 'A lejátszás megszakadt.',
  errorService: 'Az alkalmazás háttérszolgáltatása nem indult el. Indítsd újra az alkalmazást.',
};
export type Text = keyof typeof hu;

const en: Record<Text, string> = {
  channels: 'Channels',
  guide: 'Guide',
  settings: 'Settings',
  now: 'Now',
  dayBefore: 'Day before',
  dayAfter: 'Day after',
  today: 'Today',
  yesterday: 'Yesterday',
  tomorrow: 'Tomorrow',
  noGuide: 'No programme information',
  loading: 'Loading…',
  watch: 'Watch',
  watchChannel: 'Watch the channel',
  close: 'Close',
  all: 'All',
  favourites: 'Favourites',
  radio: 'Radio',
  noFavourites: 'You have no favourite channels yet. Press right on a channel to add it.',
  favouriteAdd: 'Add to favourites',
  favouriteRemove: 'Remove favourite',
  move: 'Move',
  moveHint: 'Use up and down to put it in its place, then press OK. Back cancels.',
  notSaved: 'Telekom did not save the change. Try again later.',
  theme: 'Appearance',
  dark: 'Dark',
  light: 'Light',
  language: 'Language',
  quality: 'Best quality',
  version: 'Version',
  loginTitle: 'Log in',
  loginOpen: 'Open this address on your phone or computer. It must be on the same network as the TV.',
  loginScan: 'Or scan the code with your phone.',
  loginCode: 'Code',
  starting: 'Starting…',
  previous: 'Previous channel',
  audio: 'Audio',
  subtitles: 'Subtitles',
  sleep: 'Sleep timer',
  off: 'Off',
  minutes: 'min',
  originalLanguage: 'Original language',
  audioDescription: 'described',
  sleepSoon: 'Playback stops within a minute. Press any button to keep watching.',
  stalled: 'The broadcast has stalled.',
  retrying: 'Trying again…',
  noChannels: 'This subscription has no channels.',
  errorNotLoggedIn: 'You are not logged in.',
  errorLoginExpired: 'Your login has expired. Log in again.',
  errorNetwork: 'Telekom cannot be reached. Check the internet connection.',
  errorTelekom: 'Telekom reported an error. Try again later.',
  errorVpn: 'Telekom does not allow playback from this internet address. Turn off your VPN.',
  errorNotSubscribed: 'This channel is not in your subscription.',
  errorUnknownChannel: 'This channel is no longer available.',
  errorLicence: 'Telekom did not give permission to play this.',
  errorDrm: 'The TV cannot play this protected broadcast.',
  errorPlayback: 'Playback stopped.',
  errorService: 'The app\'s background service did not start. Restart the app.',
};

export const texts = { hu, en };

// Chromium 79 cannot name languages itself.
const names: Record<string, [string, string]> = {
  hu: ['Magyar', 'Hungarian'], en: ['Angol', 'English'], de: ['Német', 'German'], fr: ['Francia', 'French'], it: ['Olasz', 'Italian'], es: ['Spanyol', 'Spanish'],
  pt: ['Portugál', 'Portuguese'], ro: ['Román', 'Romanian'], sk: ['Szlovák', 'Slovak'], cs: ['Cseh', 'Czech'], pl: ['Lengyel', 'Polish'], hr: ['Horvát', 'Croatian'],
  sr: ['Szerb', 'Serbian'], sl: ['Szlovén', 'Slovenian'], bg: ['Bolgár', 'Bulgarian'], ru: ['Orosz', 'Russian'], uk: ['Ukrán', 'Ukrainian'], tr: ['Török', 'Turkish'],
};
/** A language's name in the current language. Broadcasters use qaa and the like for "original". */
export function languageName(code: string): string {
  const name = names[code.split('-')[0]!];
  if (name) return name[language() === 'hu' ? 0 : 1];
  return /^(q[a-t][a-z]|mul|und|)$/.test(code) ? t('originalLanguage') : code.toUpperCase();
}
const days = { hu: ['vasárnap', 'hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat'], en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] };
const months = { hu: ['jan.', 'febr.', 'márc.', 'ápr.', 'máj.', 'jún.', 'júl.', 'aug.', 'szept.', 'okt.', 'nov.', 'dec.'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] };
/** A day by its midnight: "Ma, dec. 24.", "Friday, 25 Dec". */
export function dayName(midnight: number, today = new Date().setHours(0, 0, 0, 0)): string {
  const d = new Date(midnight), l = language(), off = Math.round((midnight - today) / 86400000);
  const name = off === 0 ? t('today') : off === 1 ? t('tomorrow') : off === -1 ? t('yesterday') : days[l][d.getDay()]!;
  return `${name}, ` + (l === 'hu' ? `${months.hu[d.getMonth()]} ${d.getDate()}.` : `${d.getDate()} ${months.en[d.getMonth()]}`);
}
/** The text in the current language. Read inside JSX, it changes with the language at once. */
export const t = (key: Text): string => texts[language()][key];
