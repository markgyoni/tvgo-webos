// webOS JS service: runs the engine while the app stays subscribed to "start".
import * as crypto from 'crypto';
import * as path from 'path';
import { APP_ID, PORT } from '../../shared/api';
import { createEngine } from './engine';

interface Activity { [key: string]: unknown }
interface Message { respond(answer: Record<string, unknown>): void; isSubscription: boolean }
interface WebosService {
  register(method: string, call: (m: Message) => void, cancel: (m: Message) => void): void;
  activityManager: { create(name: string, done: (a: Activity) => void): void; complete(a: Activity, done: () => void): void };
}
// Part of the TV's own Node, not of this package.
const Service = require('webos-service') as new (name: string) => WebosService;

const service = new Service(APP_ID + '.service');
/** Only the app is told: its address begins with this. */
const key = crypto.randomBytes(16).toString('hex');
const engine = createEngine({
  key,
  stateFile: path.join(__dirname, 'state.json'), logFile: path.join(__dirname, 'log.txt'), certs: path.join(__dirname, 'certs'),
});
let keepAlive: Activity | null = null;
/** Pages that need the service. After a login the app's page is there before the TV tells that Telekom's is gone. */
let pages = 0;

service.register('start', (msg) => {
  engine.start((error) => {
    if (error) return msg.respond({ returnValue: false, errorText: error.message });
    if (msg.isSubscription) pages++;
    if (!keepAlive) service.activityManager.create('keepAlive', (a) => { keepAlive = a; });
    msg.respond({ returnValue: true, port: PORT, key, subscribed: !!msg.isSubscription });
  });
}, () => {
  pages = Math.max(0, pages - 1);
  if (pages) return;
  // The app closed: free the stream slot, then let the service stop.
  const done = () => {
    if (pages) return; // another one came meanwhile
    if (keepAlive) service.activityManager.complete(keepAlive, () => undefined);
    keepAlive = null;
  };
  engine.stop().then(done, done);
});
