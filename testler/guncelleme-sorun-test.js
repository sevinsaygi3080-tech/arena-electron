/**
 * Test: Güncelleme sorununun güncel sürümde gösterilmemesi
 */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const kok = path.resolve(__dirname, '..');
const kaynak = fs.readFileSync(path.join(kok, 'app', 'main.js'), 'utf8');

function al(ad) {
  let idx = kaynak.indexOf('async function ' + ad + '(');
  if (idx < 0) idx = kaynak.indexOf('function ' + ad + '(');
  if (idx < 0) return null;
  let depth = 0;
  for (let j = kaynak.indexOf('{', idx); j < kaynak.length; j++) {
    if (kaynak[j] === '{') depth++;
    else if (kaynak[j] === '}') { depth--; if (depth === 0) return kaynak.slice(idx, j + 1); }
  }
  return null;
}

const fnSrc = al('guncelleme_denetle');
let hata = 0;
function kk(ad, kosul, detay) {
  if (kosul) console.log(' ✔ ' + ad);
  else { console.log(' ✘ ' + ad + (detay ? ' (' + detay + ')' : '')); hata++; }
}

kk('guncelleme_denetle fonksiyonu mevcut', !!fnSrc);
if (fnSrc) {
  const GUNCELLEME_DURUM = {};
  const bildirimler = [];
  const ctx = {
    app: { getVersion: () => '3.139.0' },
    GUNCELLEME_DURUM,
    gl: () => {},
    dialog_yerine_bildirim: (a, b) => bildirimler.push([a, b]),
    electron_kanali_acik_mi: () => false,
    guncelleme_klasoru: () => '/tmp/test-ayak',
    guncelleme_kaynagi_oku: () => ({ durum: 'yok', neden: 'klasör VAR ama imzalı guncelleme.json yok' }),
    guncelleme_karari: () => ({ durum: 'ayni' }),
    github_app_guncelleme_kontrol: async () => ({ durum: 'yok', surum: '3.139.0' }),
    guncelleme_bildirimi_goster: () => true,
    guncelleme_bildir_ve_sor: () => {},
    guncelleme_menuyu_guncelle: () => {},
  };
  vm.createContext(ctx);
  vm.runInContext(fnSrc + '\nthis.__denetle = guncelleme_denetle;', ctx);

  (async () => {
    const r = await ctx.__denetle(false);
    kk('güncel sürümde hata oluşmamalı', !GUNCELLEME_DURUM.hata, String(GUNCELLEME_DURUM.hata));
    kk('sonuç "yok" (güncel) olmalı', r && r.durum === 'yok', JSON.stringify(r));
    kk('hata bildirimi gösterilmemeli',
      !bildirimler.some((x) => /Hata|sorun/i.test(String(x[0]))), JSON.stringify(bildirimler));
    kk('durum "yok" atanmalı', GUNCELLEME_DURUM.durum === 'yok', 'durum=' + GUNCELLEME_DURUM.durum);
    kk('hata "hata" olmamalı', GUNCELLEME_DURUM.hata !== 'güncelleme kaynağı yok', String(GUNCELLEME_DURUM.hata));
    console.log('');
    console.log(hata === 0 ? 'SONUÇ: GÜNCEL SÜRÜM DEĞERLENDİRME BAŞARILI' : 'SONUÇ: ' + hata + ' AÇIK');
    process.exit(hata === 0 ? 0 : 1);
  })();
}
