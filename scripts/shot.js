// Screenshot of the app's page on the TV (video itself stays black): node scripts/shot.js out.png
(async () => {
  const tv = process.env.TV || '192.168.1.84';
  const t = (await (await fetch(`http://${tv}:9998/json`)).json()).find((x) => /dev\.markgyoni\.tvgo/.test(x.url));
  const ws = new WebSocket(`ws://${tv}:9998/devtools/page/${t.id}`);
  ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Page.captureScreenshot', params: { format: 'png' } }));
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) { if (d.error) console.log(d.error); else require('fs').writeFileSync(process.argv[2], Buffer.from(d.result.data, 'base64')); process.exit(); } };
  setTimeout(() => { console.log('no answer'); process.exit(1); }, 15000);
})();
