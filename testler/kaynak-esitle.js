#!/usr/bin/env node
// =============================================================================
//  app/main.js'i GERÇEK KAYNAKTAN üretir (arena-ai-appimage.sh içindeki heredoc).
//
//  NEDEN (v3.53 — ölçülmüş hata):
//    Birçok test `app/main.js` dosyasını okuyordu. O dosya depoda duran ESKİ bir
//    kopyaydı ve gerçek kaynaktan 32.537 bayt GERİDE kalmıştı; güncelleme kodu
//    (minisign, blake2b512_saf, sürüm karşılaştırma) onda HİÇ yoktu. Yani
//    13 test ESKİ KODU ölçüyordu ve yeşil görünüyordu.
//
//  ÇÖZÜM:
//    app/main.js artık KAYNAK DEĞİL, ÜRETİLEN dosyadır. Testlerden önce bu betik
//    çalışır ve heredoc'tan üretir. `testler/kaynak-test.js` iki dosya arasında
//    fark kalırsa BAŞARISIZ olur → bir daha sessizce bayatlayamaz.
//
//  KULLANIM: node testler/kaynak-esitle.js
// =============================================================================
const fs = require('node:fs');
const path = require('node:path');

const KOK = path.join(__dirname, '..');
const BETIK = path.join(KOK, 'arena-ai-appimage.sh');
const HEDEF = path.join(KOK, 'app', 'main.js');
const PUB = path.join(KOK, 'anahtarlar', 'arena-ai.pub');

function heredocCikar(betikYolu, dosya, etiket) {
  const satirlar = fs.readFileSync(betikYolu, 'utf8').split('\n');
  const b = satirlar.findIndex((l) => l.startsWith('cat > "$BUILD_CTX/' + dosya + '" <<'));
  const e = satirlar.findIndex((l, i) => i > b && l === etiket);
  if (b < 0 || e < 0) {
    throw new Error(dosya + ' heredoc bulunamadı: ' + betikYolu);
  }
  return satirlar.slice(b + 1, e).join('\n');
}

// v3.118 — İKİNCİ ÜRETİLEN DOSYA: app/indirme-yonetici.js de heredoc'tan gelir.
// ÖLÇÜLEN HATA: iki kaynak sürüklendi. app/ kopyasında "kullanıcı ayarı
// (indirme-klasoru.json) önce okunur" bloğu vardı, betikteki heredoc'ta YOKTU;
// paketlenen ürün heredoc'u taşıdığı için o özellik v3.117.0 AppImage'inde
// HİÇ YOKTU (ölçüm: paket içi indirme-yonetici.js 12142 bayt, app/ 12600).
// Artık o da üretilir → bir daha sessizce ayrışamaz.
const HEDEF_INDIRME = path.join(KOK, 'app', 'indirme-yonetici.js');

function indirmeUret() {
  const m = heredocCikar(BETIK, 'indirme-yonetici.js', 'INDIRMEYONETICI');
  if (!m.trim()) throw new Error('indirme-yonetici.js heredoc boş');
  return m;
}

function uret() {
  let m = heredocCikar(BETIK, 'main.js', 'MAINJS');

  if (!fs.existsSync(PUB)) throw new Error('genel anahtar yok: ' + PUB);
  const anahtar = fs.readFileSync(PUB, 'utf8').split('\n')[1].trim();
  if (!/^RWS[A-Za-z0-9+/=]{50,}$/.test(anahtar)) {
    throw new Error('genel anahtar biçimi geçersiz');
  }
  m = m.split('__ARENA_PUBKEY__').join(anahtar);

  if (m.includes('__ARENA_PUBKEY__')) throw new Error('yer tutucu değişmedi');
  return m;
}

if (require.main === module) {
  const icerik = uret();
  fs.mkdirSync(path.dirname(HEDEF), { recursive: true });
  const eski = fs.existsSync(HEDEF) ? fs.readFileSync(HEDEF, 'utf8') : null;
  if (eski === icerik) {
    // v3.60 — OLCULMUS KARISIKLIK: burada .length "bayt" diye yaziliyordu ama
    // .length KARAKTER sayisidir. Turkce harfler UTF-8'de 2 bayt oldugu icin
    // dosya 212659 "bayt" gorunuyordu; gercek boyut 218257 bayt.
    // Boyut karsilastiran bir araçta yanlis birim yaniltir → bayt kullanilir.
    console.log('app/main.js GÜNCEL (' + Buffer.byteLength(icerik, 'utf8') + ' bayt) — değişiklik yok');
  } else {
    fs.writeFileSync(HEDEF, icerik);
    console.log('app/main.js kaynaktan üretildi: ' +
      (eski === null ? 'yeni dosya'
        : (Buffer.byteLength(eski, 'utf8') + ' → ' + Buffer.byteLength(icerik, 'utf8') + ' bayt')));
  }

  const indirme = indirmeUret();
  const indirmeEski = fs.existsSync(HEDEF_INDIRME) ? fs.readFileSync(HEDEF_INDIRME, 'utf8') : null;
  if (indirmeEski === indirme) {
    console.log('app/indirme-yonetici.js GÜNCEL (' + Buffer.byteLength(indirme, 'utf8') + ' bayt) — değişiklik yok');
  } else {
    fs.writeFileSync(HEDEF_INDIRME, indirme);
    console.log('app/indirme-yonetici.js kaynaktan üretildi: ' +
      (indirmeEski === null ? 'yeni dosya'
        : (Buffer.byteLength(indirmeEski, 'utf8') + ' → ' + Buffer.byteLength(indirme, 'utf8') + ' bayt')));
  }
}

module.exports = { uret, indirmeUret, heredocCikar };
