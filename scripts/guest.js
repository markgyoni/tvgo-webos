// Checks the calls that need no login; prints no secrets.
const os = require('os'), path = require('path');
const e = require('../service/core.js').create({ stateFile: path.join(os.tmpdir(), 'tvgo-guest-' + process.pid + '.json'), console: true });
e.loginUrl().then((u) => { console.log('login page at', u.split('?')[0]); process.exit(0); }, (x) => { console.log('FAILED', x.message); process.exit(1); });
