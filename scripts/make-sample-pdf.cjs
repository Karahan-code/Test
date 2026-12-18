'use strict';
// Generates samples/sample-test.pdf (run with: npx electron scripts/make-sample-pdf.cjs)
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const qs = [
  ['Türkiye\'nin başkenti neresidir?', ['İstanbul', 'Ankara', 'İzmir', 'Bursa', 'Antalya']],
  ['Suyun kimyasal formülü nedir?', ['CO2', 'O2', 'H2O', 'NaCl']],
  ['7 × 8 işleminin sonucu kaçtır?', ['54', '56', '58', '64']],
  ['Hangisi bir asal sayıdır?', ['4', '6', '9', '11']],
  ['Güneş sistemindeki en büyük gezegen hangisidir?', ['Mars', 'Jüpiter', 'Satürn', 'Dünya']],
  ['Işık hızı yaklaşık kaç km/s\'dir?', ['3.000', '30.000', '300.000', '3.000.000']],
];
const key = '1-B 2-C 3-B 4-D 5-B 6-C';

const html = `<html><body style="font-family:'Segoe UI',Calibri;font-size:14px;padding:20px">
<h1>Genel Kültür Testi</h1>
${qs
  .map(
    (q, i) =>
      `<div style="margin:14px 0"><div><b>${i + 1}.</b> ${q[0]}</div>${q[1]
        .map((o, j) => `<div style="margin-left:18px">${'ABCDE'[j]}) ${o}</div>`)
        .join('')}</div>`
  )
  .join('')}
<div style="page-break-before:always"></div>
<h2>CEVAP ANAHTARI</h2>
<p>${key}</p>
</body></html>`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  const pdf = await win.webContents.printToPDF({ pageSize: 'A4' });
  const out = path.join(__dirname, '..', 'samples', 'sample-test.pdf');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, pdf);
  console.log('written', out, pdf.length);
  app.quit();
});

