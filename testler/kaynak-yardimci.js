// Paketlenen kaynakların birleşik görünümü (v3.113).
//
// NEDEN: modülerleşmeden sonra bazı işlevler artık app/main.js'te DEĞİL,
// app/<modül>.js içinde. Testler tek tek dosya okuduğunda "işlev yok" diyip
// yanlışlıkla kırmızı oluyordu. Bu yardımcı, AppImage'e giren TÜM JS
// kaynaklarını tek liste olarak sunar; testler böylece "hangi dosyada"
// sorusuna takılmadan DAVRANIŞI ölçer.
//
// Kural: buraya yalnız PAKETLENEN dosyalar girer (Dockerfile COPY listesi +
// paketle.sh). Paketlenmeyen bir dosya eklerseniz ölçüm yanıltıcı olur.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const KOK = path.join(__dirname, '..');

// Dockerfile COPY + paketle.sh ile aynı liste.
const DOSYALAR = [
  'app/main.js',
  'app/surum.js',
  'app/blake2b.js',
  'app/guncelleme-cekirdek.js',
  'app/guncelleme-io.js',
];

// dosya verilirse YALNIZ o dosyaya bakılır. NEDEN: kısa adlar (`v`, `G`)
// farklı dosyalarda farklı anlamlara gelebiliyor; dosya kapsamı ölçümü kesin
// yapar (ölçüldü: app/main.js'te de bir `const v = JSON.parse(...)` vardı ve
// blake2b'nin `v` dizgisi yerine o ayıklanıyordu).
function kaynaklar(dosya) {
  return DOSYALAR
    .filter((ad) => !dosya || ad === dosya)
    .filter((ad) => fs.existsSync(path.join(KOK, ad)))
    .map((ad) => ({ ad, yol: path.join(KOK, ad), src: fs.readFileSync(path.join(KOK, ad), 'utf8') }));
}

function hepsi() {
  return kaynaklar().map((k) => k.src).join('\n');
}

// `function ad(...) { ... }` gövdesini İLK tanımlayan dosyadan döndürür.
// v3.115 — DÜZELTME: `async function ad(...)` tanımlarında "async" anahtarı
// düşüyordu ("function ad(" arandığı için). Böyle bir işlev sandbox'ta
// konulduğunda "await is only valid in async functions" ile ÇÖKÜYORDU.
// Ölçüldü: testler/giris-yolu-test.js. Düzeltme: async ön eki korunur.
function islev(ad, dosya) {
  for (const k of kaynaklar(dosya)) {
    const b = k.src.indexOf('function ' + ad + '(');
    if (b < 0) continue;
    let d = 0;
    let son = -1;
    for (let j = k.src.indexOf('{', b); j < k.src.length; j++) {
      if (k.src[j] === '{') d++;
      else if (k.src[j] === '}') { d--; if (d === 0) { son = j + 1; break; } }
    }
    if (son < 0) continue;
    const govde = k.src.slice(b, son);
    // Ön ekte "async " var mı? (tanım "async function ad(" ile başlıyorsa)
    const onceki = k.src.slice(Math.max(0, b - 6), b);
    if (/async\s+$/.test(onceki)) return 'async ' + govde;
    return govde;
  }
  return null;
}

// `const ad = ...;` tanımını (nesne/sabit) ilk tanımlayan dosyadan döndürür.
function sabit(ad, dosya) {
  for (const k of kaynaklar(dosya)) {
    const b = k.src.indexOf('const ' + ad + ' = ');
    if (b < 0) continue;
    let d = 0;
    for (let j = k.src.indexOf('=', b); j < k.src.length; j++) {
      const c = k.src[j];
      if (c === '{' || c === '[' || c === '(') d++;
      else if (c === '}' || c === ']' || c === ')') d--;
      else if (c === ';' && d === 0) return k.src.slice(b, j + 1);
    }
  }
  return null;
}

module.exports = { KOK, DOSYALAR, kaynaklar, hepsi, islev, sabit };
