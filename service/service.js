'use strict';
// webOS JS service: runs core.js (Telekom API, licence and media proxy) on 127.0.0.1 while the app subscribes to "start".
const Service = require('webos-service');
const fs = require('fs');
const path = require('path');
const core = require('./core.js');

const service = new Service('dev.markgyoni.tvgo.service');
const engine = core.create({ stateFile: path.join(__dirname, 'state.json'), logFile: path.join(__dirname, 'log.txt') });
let keepAlive = null;

service.register('start', (msg) => {
  engine.start((err) => {
    if (err) return msg.respond({ returnValue: false, errorText: err.message });
    if (!keepAlive) service.activityManager.create('keepAlive', (a) => { keepAlive = a; });
    msg.respond({ returnValue: true, port: core.PORT, subscribed: !!msg.isSubscription });
  });
}, () => {
  // The app closed: free the stream slot, then let the service stop.
  engine.stop().then(() => { if (keepAlive) { service.activityManager.complete(keepAlive, () => {}); keepAlive = null; } });
});
