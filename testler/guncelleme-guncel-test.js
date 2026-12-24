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

kk('guncelleme_denetle kaynaktan çıkarılabildi', !!fnSrc);

if (fnSrc) {
  function calistir(gecersiz) {
    const GUNCELLEME_DURUM = {};
    const bildirimler = [];
    let githubCagrildi = 0;
    const ctx = {
      app: { getVersion: () => '3.135.0' },
      GUNCELLEME_DURUM,
      gl: () => {},
      dialog_yerine_bildirim: (a, b) => bildirimler.push([a, b]),
      electron_kanali_acik_mi: () => false,
      guncelleme_klasoru: () => '/tmp/arena-guncel-test',
      guncelleme_kaynagi_oku: () => gecersiz ? ({ durum: 'yok', neden: 'klasör VAR ama imzalı guncelleme.json yok' })
        : ({ durum: 'var', manifest: { surum: '3.123.0' } }),
      guncelleme_karari: () => ({ durum: 'eski', surum: '3.123.0' }),
      github_app_guncelleme_kontrol: async () => { githubCagrildi++; return { durum: 'yok', surum: '3.135.0' }; },
      guncelleme_bildirimi_goster: () => true,
      guncelleme_bildir_ve_sor: () => {},
      guncelleme_menuyu_guncelle: () => {},
    };
    vm.createContext(ctx);
    vm.runInContext(fnSrc + '\nthis.__denetle = guncelleme_denetle;', ctx);
    return ctx.__denetle(false).then((sonuc) => ({ sonuc, GUNCELLEME_DURUM, bildirimler, githubCagrildi }));
  }

  (async () => {
    const a = await calistir(true);
    kk('yerel kaynak yokken güncel sürümde hata oluşmamalı', !a.GUNCELLEME_DURUM.hata, String(a.GUNCELLEME_DURUM.hata));
    kk('yerel kaynak yokken sonuç "yok" olmalı', a.sonuc && a.sonuc.durum === 'yok', JSON.stringify(a.sonuc));

    const b = await calistir(false);
    kk('eski yerel kaynak GitHub "güncel" cevabını engellememeli', !b.GUNCELLEME_DURUM.hata, String(b.GUNCELLEME_DURUM.hata));
    kk('eski yerel kaynakta GitHub kanalı çağrılmalı', b.githubCagrildi === 1, 'çağrı=' + b.githubCagrildi);
    kk('eski yerel kaynakta sonuç "yok" (güncel) olmalı', b.sonuc && b.sonuc.durum === 'yok', JSON.stringify(b.sonuc));
    kk('hata bildirimi gösterilmemeli',
      !a.bildirimler.concat(b.bildirimler).some((x) => /Hata|sorun/i.test(String(x[0]))),
      JSON.stringify(a.bildirimler.concat(b.bildirimler)));

    console.log('');
    console.log(hata === 0 ? 'SONUÇ: GÜNCEL SÜRÜM HATA SANILMIYOR' : 'SONUÇ: ' + hata + ' AÇIK');
    process.exit(hata === 0 ? 0 : 1);
  })();
}
