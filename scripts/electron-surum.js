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

// v3.116 — ÖLÇÜLEN HATA: eski regex yalnız "ELECTRON_SURUM=\"${ELECTRON_SURUM:-<sabit>}\"
// biçimini arıyordu. Betik artık varsayılanı AYRI bir değişkende tutuyor
// (ELECTRON_SURUM_VARSAYILAN="45.4.1") → regex "$ELECTRON_SURUM_VARSAYILAN" gibi
// bir DEĞİŞKEN adını yakalıyor, karşılaştırma yapılamıyor, nöbetçi HER
// seferinde "ölçülemedi" (çıkış 2) diye yanlış alarm veriyordu.
// Ölçüldü: yerel koşu "sabit: $ELECTRON_SURUM_VARSAYILAN ... karşılaştırma
// yapılamadı" (çıkış 2). Artık: önce VARSAYILAN değişkeni, yoksa eski biçim.
function sabitSurumuBul(metin) {
  const v1 = /^ELECTRON_SURUM_VARSAYILAN="([^"]+)"/m.exec(metin);
  if (v1 && /^\d+\.\d+\.\d+$/.test(v1[1].trim())) return { surum: v1[1].trim(), kaynak: 'ELECTRON_SURUM_VARSAYILAN' };
  const v2 = /^ELECTRON_SURUM="\$\{ELECTRON_SURUM:-(\d+\.\d+\.\d+)\}"/m.exec(metin);
  if (v2) return { surum: v2[1].trim(), kaynak: 'ELECTRON_SURUM' };
  return null;
}
const bulunan = sabitSurumuBul(metin);
if (!bulunan) { console.error('ELECTRON_SURUM sabiti bulunamadı'); process.exit(2); }
const sabit = bulunan.surum;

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
  console.log('sabit: ' + sabit + ' (' + bulunan.kaynak + ')  npm son: ' + son);
  if (c === null) { console.error('karşılaştırma yapılamadı'); process.exit(2); }
  if (c <= 0) { console.log('GÜNCEL — yapılacak bir şey yok'); process.exit(0); }
  if (process.argv.includes('--guncelle')) {
    let yeniMetin = metin;
    if (/^ELECTRON_SURUM_VARSAYILAN="[^"]+"/m.test(yeniMetin)) {
      yeniMetin = yeniMetin.replace(/^ELECTRON_SURUM_VARSAYILAN="[^"]+"/m, 'ELECTRON_SURUM_VARSAYILAN="' + son + '"');
    } else {
      yeniMetin = yeniMetin.replace(/^ELECTRON_SURUM="\$\{ELECTRON_SURUM:-[^}]+\}"/m, 'ELECTRON_SURUM="${ELECTRON_SURUM:-' + son + '}"');
    }
    fs.writeFileSync(BETIK, yeniMetin);
    console.log('GÜNCELLENDİ -> ' + son + ' (ELECTRON_SHA256 elle doğrulanmalı)');
    process.exit(0);
  }
  console.error('ESKİ — ' + son + ' mevcut. Güncelle: node scripts/electron-surum.js --guncelle');
  process.exit(1);
})();
