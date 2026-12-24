import { language } from './settings';

// Hungarian is the reference: the type makes a missing English text a build error.
const hu = {
  channels: 'Csatornák',
  settings: 'Beállítások',
  theme: 'Megjelenés',
  dark: 'Sötét',
  light: 'Világos',
  language: 'Nyelv',
  version: 'Verzió',
  loginTitle: 'Bejelentkezés',
  loginOpen: 'Nyisd meg ezt a címet a telefonodon vagy a számítógépeden. Ugyanazon a hálózaton legyen, mint a TV.',
  loginScan: 'Vagy olvasd be a kódot a telefonoddal.',
  loginCode: 'Kód',
  starting: 'Indítás…',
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
  settings: 'Settings',
  theme: 'Appearance',
  dark: 'Dark',
  light: 'Light',
  language: 'Language',
  version: 'Version',
  loginTitle: 'Log in',
  loginOpen: 'Open this address on your phone or computer. It must be on the same network as the TV.',
  loginScan: 'Or scan the code with your phone.',
  loginCode: 'Code',
  starting: 'Starting…',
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
/** The text in the current language. Read inside JSX, it changes with the language at once. */
export const t = (key: Text): string => texts[language()][key];
