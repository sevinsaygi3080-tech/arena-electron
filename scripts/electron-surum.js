#!/usr/bin/env node
// Electron sürüm nöbetçisi: sabitlenmiş ELECTRON_SURUM eskiyor mu?
// NEDEN: sürüm betikte sabit. Haftalık nöbetçi, npm'de daha yeni Electron
// çıkınca sıfırdan farklı döner; güvenlik yaması sessizce beklemez.
// Kullanım: node scripts/electron-surum.js [--guncelle]
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const BETIK = path.join(__dirname, '..', 'arena-ai-appimage.sh');
const metin = fs.readFileSync(BETIK, 'utf8');
const m = /^ELECTRON_SURUM="\$\{ELECTRON_SURUM:-([^}]+)\}"/m.exec(metin);
if (!m) { console.error('ELECTRON_SURUM satırı bulunamadı'); process.exit(2); }
const sabit = m[1].trim();

function ayristir(s) {
  const p = String(s).replace(/^v/, '').split('.').map((x) => parseInt(x, 10));
  return p.length === 3 && p.every((x) => Number.isFinite(x)) ? p : null;
}
function karsilastir(a, b) {
  const x = ayristir(a), y = ayristir(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

(async () => {
  let son;
  try {
    const yanit = await fetch('https://registry.npmjs.org/electron/latest', { headers: { accept: 'application/json' } });
    if (!yanit.ok) throw new Error('HTTP ' + yanit.status);
    son = (await yanit.json()).version;
  } catch (e) { console.error('npm kaydı okunamadı: ' + e.message); process.exit(2); }
  const c = karsilastir(son, sabit);
  console.log('sabit: ' + sabit + '  npm son: ' + son);
  if (c === null) { console.error('karşılaştırma yapılamadı'); process.exit(2); }
  if (c <= 0) { console.log('GÜNCEL — yapılacak bir şey yok'); process.exit(0); }
  if (process.argv.includes('--guncelle')) {
    fs.writeFileSync(BETIK, metin.replace(m[0], 'ELECTRON_SURUM="${ELECTRON_SURUM:-' + son + '}"'));
    console.log('GÜNCELLENDİ -> ' + son + ' (ELECTRON_SHA256 elle doğrulanmalı)');
    process.exit(0);
  }
  console.error('ESKİ — ' + son + ' mevcut. Güncelle: node scripts/electron-surum.js --guncelle');
  process.exit(1);
})();
