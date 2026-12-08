// =============================================================================
//  KAYNAK EŞİTLİĞİ TESTİ (v3.53)
//
//  Ölçülen: `app/main.js` ile `arena-ai-appimage.sh` içindeki heredoc AYNI mı?
//
//  NEDEN: app/main.js depoda duran bir kopyaydı ve gerçek kaynaktan 32.537 bayt
//  geride kalmıştı. 13 test o BAYAT dosyayı okuyordu → yeni kod hiç sınanmıyor,
//  testler yine de yeşil görünüyordu. Bu test o kapıyı kapatır.
// =============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { uret, indirmeUret } = require('./kaynak-esitle.js');

let hata = 0, toplam = 0;
const kk = (ad, ok, ek) => {
  toplam++;
  if (!ok) hata++;
  console.log((ok ? '  ✔ ' : '  ✘ ') + ad + (ok ? '' : '  ' + (ek === undefined ? '' : ek)));
};

const KOK = path.join(__dirname, '..');
const APP_MAIN = path.join(KOK, 'app', 'main.js');

console.log('=== KAYNAK EŞİTLİĞİ TESTİ ===');

const beklenen = uret();
kk('heredoc\'tan main.js üretilebiliyor', beklenen.length > 100000, beklenen.length + ' bayt');
kk('üretilen içerikte yer tutucu YOK', !beklenen.includes('__ARENA_PUBKEY__'));

if (!fs.existsSync(APP_MAIN)) {
  kk('app/main.js var', false, 'dosya yok — "node testler/kaynak-esitle.js" çalıştırın');
} else {
  const gercek = fs.readFileSync(APP_MAIN, 'utf8');
  kk('app/main.js var', true);
  kk('app/main.js KAYNAKLA BİREBİR AYNI',
    gercek === beklenen,
    'app/main.js ' + gercek.length + ' bayt, kaynak ' + beklenen.length + ' bayt (fark ' +
    (beklenen.length - gercek.length) + ') — "node testler/kaynak-esitle.js" çalıştırın');

  // v3.53 özellikleri BAYAT dosyada yoktu; şimdi var olmalı (açık kanıt)
  for (const ozellik of ['guncelleme_paketi_hazirla', 'blake2b512_saf',
    'minisign_dogrula', 'guncelleme_denetle', 'surum_karsilastir', 'ARENA_GENEL_ANAHTAR']) {
    kk('app/main.js içinde ' + ozellik, gercek.includes(ozellik));
  }

  // sözdizimi
  try {
    require('node:child_process').execFileSync('node', ['--check', APP_MAIN], { stdio: 'pipe' });
    kk('app/main.js sözdizimi geçerli', true);
  } catch (e) {
    kk('app/main.js sözdizimi geçerli', false, String(e.message).slice(0, 80));
  }
}

// ---------------------------------------------------------------------------
// v3.118 — İKİNCİ ÜRETİLEN DOSYA: app/indirme-yonetici.js
// ÖLÇÜLEN SÜRÜKLENME: app/ kopyası 12600 bayt (kullanıcı ayarı bloğu VAR),
// betikteki heredoc 12142 bayt (YOK). Paketlenen ürün heredoc'u taşıdığı için
// v3.117.0 AppImage'inde "indirme klasörünü menüden seç" ayarı HİÇ OKUNMUYORDU.
// ---------------------------------------------------------------------------
const APP_INDIRME = path.join(KOK, 'app', 'indirme-yonetici.js');
const beklenenIndirme = indirmeUret();
kk('heredoc\'tan indirme-yonetici.js üretilebiliyor', beklenenIndirme.length > 5000,
  beklenenIndirme.length + ' bayt');

if (!fs.existsSync(APP_INDIRME)) {
  kk('app/indirme-yonetici.js var', false, 'dosya yok — "node testler/kaynak-esitle.js" çalıştırın');
} else {
  const gercekIndirme = fs.readFileSync(APP_INDIRME, 'utf8');
  kk('app/indirme-yonetici.js KAYNAKLA BİREBİR AYNI', gercekIndirme === beklenenIndirme,
    'app ' + Buffer.byteLength(gercekIndirme, 'utf8') + ' bayt, kaynak ' +
    Buffer.byteLength(beklenenIndirme, 'utf8') + ' bayt (fark ' +
    (beklenenIndirme.length - gercekIndirme.length) + ') — "node testler/kaynak-esitle.js" çalıştırın');
  kk('indirme-yonetici.js kullanıcı ayarını okuyor (kaybolmasın)',
    gercekIndirme.includes('indirme-klasoru.json') && gercekIndirme.includes('function indirmeDiziniBul('));
  try {
    require('node:child_process').execFileSync('node', ['--check', APP_INDIRME], { stdio: 'pipe' });
    kk('app/indirme-yonetici.js sözdizimi geçerli', true);
  } catch (e) {
    kk('app/indirme-yonetici.js sözdizimi geçerli', false, String(e.message).slice(0, 80));
  }
}

console.log('');
console.log(hata === 0 ? 'SONUÇ: KAYNAK EŞİT (' + (toplam - hata) + '/' + toplam + ')'
  : 'SONUÇ: ' + hata + ' HATA (' + (toplam - hata) + '/' + toplam + ')');
process.exit(hata === 0 ? 0 : 1);
