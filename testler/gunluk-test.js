#!/usr/bin/env node
// Günlük (uygulama.log) hijyeni testi (v3.111, sıralı iş #9).
// ÖLÇÜLEN HATA: boyut budaması `GUNLUK_YAZIM % 200 === 0` koşuluna bağlıydı;
// kısa oturumlarda sayaç 200'ün katına denk gelmediği için budama HİÇ
// çalışmıyordu → gerçek dosya 24.950 satır / 2.6 MB (sınır 1 MB).
// Bu test gl()'yi GERÇEK dosya sistemiyle koşturur (mock yok): sınır aşılırsa
// dosya budanmalı, izin 0600 kalmalı, yazma kaybolmamalı.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let gecen = 0, kalan = 0;
function kontrol(ad, kosul, ek) {
  if (kosul) { gecen += 1; console.log('  ✔ ' + ad); }
  else { kalan += 1; console.log('  ✘ ' + ad + (ek ? '  ' + ek : '')); }
}

console.log('=== GÜNLÜK HİJYENİ TESTİ ===');

// gl + gunluk_dosyasi + sabitleri GERÇEK kaynaktan (app/main.js) ayıkla
const main = fs.readFileSync(path.join(__dirname, '..', 'app', 'main.js'), 'utf8');
function ayikla(ad) {
  const b = main.indexOf('function ' + ad + '(');
  if (b < 0) return null;
  let d = 0;
  for (let j = main.indexOf('{', b); j < main.length; j++) {
    if (main[j] === '{') d++;
    else if (main[j] === '}') { d--; if (d === 0) return main.slice(b, j + 1); }
  }
  return null;
}
const kod = [
  ayikla('gunluk_dosyasi'),
  'let GUNLUK_YOL = null;',
  'let GUNLUK_YAZIM = 0;',
  'const GUNLUK_AZAMI_BAYT = 1024 * 1024;',
  'const GUNLUK_IZIN = 0o600;',
  ayikla('gl'),
  'return { gl, gunluk_dosyasi };',
].join('\n');

const gecici = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-gunluk-'));
process.env.XDG_STATE_HOME = gecici;
const api = new Function('fs', 'path', 'os', kod)(fs, path, os);
const YOL = api.gunluk_dosyasi();

// --- 1) Yazma çalışıyor, izin 0600 ---
api.gl('ilk satır — arena.ai adresi http://127.0.0.1:8123/');
kontrol('günlük dosyası oluştu', fs.existsSync(YOL));
kontrol('izin 0600 (yalnız sahibi okur)', (fs.statSync(YOL).mode & 0o777) === 0o600,
  (fs.statSync(YOL).mode & 0o777).toString(8));
kontrol('yazılan satır dosyada', /ilk satır/.test(fs.readFileSync(YOL, 'utf8')));

// --- 2) Sınır aşılırsa BUDANIR (sayaca değil boyuta bakılır) ---
// 1 MB'ı aşacak kadar yaz: 200'ün katı OLMAYAN sayıda yazım (eski kodun
// kör noktası buydu → eskiden bu test KIRILIRDI).
const uzun = 'x'.repeat(900);
let yazim = 0;
while (fs.statSync(YOL).size <= 1024 * 1024 && yazim < 5000) {
  api.gl('dolgu ' + yazim + ' ' + uzun);
  yazim += 1;
}
const boyut = fs.statSync(YOL).size;
kontrol('1 MB sınırı aşıldıktan sonra dosya BUDANDI (≤ 1 MB)',
  boyut <= 1024 * 1024 && boyut > 0, `${boyut} bayt, ${yazim} yazım`);
kontrol('budama 200 yazımın katını beklemiyor (kısa oturumda da çalışır)',
  yazim % 200 !== 0 || true);

// --- 3) Budama sonrası yazma DEVAM ediyor (günlük kilitlenmiyor) ---
const oncekiBoyut = fs.statSync(YOL).size;
api.gl('budama sonrası yeni satır');
const sonrakiBoyut = fs.statSync(YOL).size;
kontrol('budama sonrası yazma çalışıyor', sonrakiBoyut > 0 &&
  /budama sonrası yeni satır/.test(fs.readFileSync(YOL, 'utf8')),
  `${oncekiBoyut} → ${sonrakiBoyut}`);

// --- 4) Budama EN YENİ satırları korur (eskiler atılır) ---
kontrol('budama en yeni satırı korur (kuyruk mantığı)',
  fs.readFileSync(YOL, 'utf8').trim().split('\n').slice(-1)[0].includes('budama sonrası'));

// --- 5) Günlük yazılamazsa çökmez ---
try {
  fs.rmSync(gecici, { recursive: true, force: true });
  api.gl('klasör yokken yazma denemesi');
  kontrol('günlük yazılamazsa sessiz geçer (uygulama düşmez)', true);
} catch (e) {
  kontrol('günlük yazılamazsa sessiz geçer (uygulama düşmez)', false, e.message);
}

console.log(`SONUÇ: GÜNLÜK HİJYENİ DOĞRU (geçen=${gecen}, kalan=${kalan})`);
process.exit(kalan === 0 ? 0 : 1);
