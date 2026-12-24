// Checks the real Telekom calls that need no login; prints no secrets.
import * as os from 'os';
import * as path from 'path';
import { createEngine } from '../src/engine';

createEngine({ stateFile: path.join(os.tmpdir(), `tvgo-guest-${process.pid}.json`), certs: path.join(__dirname, '../service/certs'), print: true })
  .loginUrl().then((u) => { console.log('login page at', u.split('?')[0]); process.exit(0); }, (e: Error) => { console.log('FAILED', e.message); process.exit(1); });
