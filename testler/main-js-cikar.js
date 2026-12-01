#!/usr/bin/env node
// =============================================================================
//  main.js KAYNAĞINI arena-ai-appimage.sh İÇİNDEKİ heredoc'tan çıkarır.
//
//  NEDEN: app/main.js depoda duran ESKİ bir kopyadır. Gerçek kaynak tek dosya
//  olan arena-ai-appimage.sh içindeki 'MAINJS' heredoc'udur. Test ESKİ kopyayı
//  koşarsa yeni kod hiç sınanmaz ve test sessizce KÖR kalır.
//
//  KULLANIM: node testler/main-js-cikar.js <cikti-yolu> [betik] [pub]
// =============================================================================
const fs = require('node:fs');
const path = require('node:path');

const KOK = path.join(__dirname, '..');
const cikti = process.argv[2] || path.join(KOK, 'app', 'main.js.betik');
const betik = process.argv[3] || path.join(KOK, 'arena-ai-appimage.sh');
const pubYolu = process.argv[4] || path.join(KOK, 'anahtarlar', 'arena-ai.pub');

const satirlar = fs.readFileSync(betik, 'utf8').split('\n');
const b = satirlar.findIndex((l) => l.startsWith('cat > "$BUILD_CTX/main.js" <<'));
const e = satirlar.findIndex((l, i) => i > b && l === 'MAINJS');
if (b < 0 || e < 0) {
  console.error('HATA: main.js heredoc bulunamadı (' + betik + ')');
  process.exit(1);
}

let m = satirlar.slice(b + 1, e).join('\n');

if (!fs.existsSync(pubYolu)) {
  console.error('HATA: genel anahtar yok: ' + pubYolu);
  process.exit(1);
}
const anahtar = fs.readFileSync(pubYolu, 'utf8').split('\n')[1].trim();
if (!/^RWS[A-Za-z0-9+/=]{50,}$/.test(anahtar)) {
  console.error('HATA: genel anahtar biçimi geçersiz: ' + anahtar.slice(0, 12));
  process.exit(1);
}

const ONCE = m.length;
m = m.split('__ARENA_PUBKEY__').join(anahtar);

fs.mkdirSync(path.dirname(cikti), { recursive: true });
fs.writeFileSync(cikti, m);

// Doğrulama: yer tutucu kalmamalı, sözdizimi geçerli olmalı
if (m.includes('__ARENA_PUBKEY__')) {
  console.error('HATA: yer tutucu değişmedi');
  process.exit(1);
}
console.log('main.js çıkarıldı: ' + cikti);
console.log('  ' + ONCE + ' → ' + m.length + ' bayt, ' + m.split('\n').length + ' satır');
console.log('  güncelleme anahtarı gömüldü: ' + anahtar.slice(0, 12) + '…');
