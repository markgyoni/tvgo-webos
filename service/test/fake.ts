// The engine against the stand-in, on the app's usual port: node dist/test/fake.cjs [--login] [--no-stream] [--pin] [--demo]
// With --login it starts logged out, to try the login page; with --no-stream it refuses every channel; with --pin the account has the PIN 1234; with --demo the channels are made up but look real.
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { createEngine } from '../src/engine';
import { demoBookmarks, demoDevices, demoFavourites } from './demo';
import { startFake } from './fakeTelekom';

startFake().then((fake) => {
  fake.refuse = process.argv.indexOf('--no-stream') >= 0;
  // One programme watched in part, for the Continue screen: channel 2, three hours ago.
  const hour = 3600 * 1000, start = Math.floor(Date.now() / hour) * hour - 3 * hour, at = (t: number) => new Date(t).toISOString().replace('.000', '');
  fake.bookmarks = [{ id: `1002_${at(start)}_${at(start + hour)}`, bookmark_type: 'Catchup', title: 'Félbehagyott műsor', program_id: 'p', time_seconds: 20, runtime_seconds: 60 }];
  if (process.argv.indexOf('--demo') >= 0) { fake.demo = true; fake.bookmarks = demoBookmarks(); fake.devices = demoDevices; fake.favourites = demoFavourites; fake.order = demoFavourites; }
  if (process.argv.indexOf('--pin') >= 0) fake.pin = '1234';
  // "down" and "up" on the standard input take Telekom away and bring it back.
  process.stdin.on('data', (d) => { fake.down = /down\s*$/.test(String(d)); });
  const stateFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tvgo-fake-')), 'state.json');
  if (process.argv.indexOf('--login') < 0) fs.writeFileSync(stateFile, JSON.stringify({ refresh_token: fake.refresh }));
  const engine = createEngine({ stateFile, certs: path.join(__dirname, '../service/certs'), print: true, base: fake.url, amp: fake.url + '/' });
  engine.start((e) => { if (e) { console.log(e.message); process.exit(1); } });
});
