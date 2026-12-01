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
const { uret } = require('./kaynak-esitle.js');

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

console.log('');
console.log(hata === 0 ? 'SONUÇ: KAYNAK EŞİT (' + (toplam - hata) + '/' + toplam + ')'
  : 'SONUÇ: ' + hata + ' HATA (' + (toplam - hata) + '/' + toplam + ')');
process.exit(hata === 0 ? 0 : 1);
