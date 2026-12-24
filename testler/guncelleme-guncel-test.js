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
  function calistir(sec) {
    const ayar = sec || {};
    const GUNCELLEME_DURUM = {};
    const bildirimler = [];
    let githubCagrildi = 0;
    let manifestSilindi = 0;
    const ctx = {
      app: { getVersion: () => '3.136.0' },
      GUNCELLEME_DURUM,
      gl: () => {},
      dialog_yerine_bildirim: (a, b) => bildirimler.push([a, b]),
      electron_kanali_acik_mi: () => false,
      guncelleme_klasoru: () => '/tmp/arena-guncel-test',
      guncelleme_kaynagi_oku: () => ayar.kaynak || { durum: 'yok', neden: 'imzalı guncelleme.json yok' },
      guncelleme_karari: () => ayar.karar || { durum: 'eski', surum: '3.123.0' },
      guncelleme_eski_manifesti_sil: () => { manifestSilindi++; },
      github_app_guncelleme_kontrol: async () => {
        githubCagrildi++;
        return ayar.github || { durum: 'yok', surum: '3.136.0' };
      },
      guncelleme_bildirimi_goster: () => true,
      guncelleme_bildir_ve_sor: () => {},
      guncelleme_menuyu_guncelle: () => {},
    };
    vm.createContext(ctx);
    vm.runInContext(fnSrc + '\nthis.__denetle = guncelleme_denetle;', ctx);
    return ctx.__denetle(false).then((sonuc) => ({ sonuc, GUNCELLEME_DURUM, bildirimler, githubCagrildi, manifestSilindi }));
  }

  (async () => {
    const a = await calistir();
    kk('yerel kaynak yokken güncel sürümde hata oluşmamalı', !a.GUNCELLEME_DURUM.hata, String(a.GUNCELLEME_DURUM.hata));
    kk('yerel kaynak yokken sonuç "yok" olmalı', a.sonuc && a.sonuc.durum === 'yok', JSON.stringify(a.sonuc));

    const b = await calistir({ kaynak: { durum: 'var', manifest: { surum: '3.123.0' } }, karar: { durum: 'eski', surum: '3.123.0' } });
    kk('eski yerel kaynak GitHub "güncel" cevabını engellememeli', !b.GUNCELLEME_DURUM.hata, String(b.GUNCELLEME_DURUM.hata));
    kk('eski yerel kaynakta GitHub kanalı çağrılmalı', b.githubCagrildi === 1, 'çağrı=' + b.githubCagrildi);
    kk('bayat yerel manifest silinmeli', b.manifestSilindi === 1, 'silme=' + b.manifestSilindi);
    kk('eski yerel kaynakta sonuç "yok" (güncel) olmalı', b.sonuc && b.sonuc.durum === 'yok', JSON.stringify(b.sonuc));

    const c = await calistir({ kaynak: { durum: 'var', manifest: { surum: '3.136.0' } }, karar: { durum: 'ayni', surum: '3.136.0' } });
    kk('aynı yerel sürüm "ayni" dönmeli', c.sonuc && c.sonuc.durum === 'ayni', JSON.stringify(c.sonuc));
    kk('aynı yerel sürümde GitHub kanalı çağrılmamalı', c.githubCagrildi === 0, 'çağrı=' + c.githubCagrildi);

    const d = await calistir({ github: { durum: 'hata', neden: 'GitHub API 403' } });
    kk('GitHub hatası gerçek nedeniyle raporlanmalı', d.GUNCELLEME_DURUM.hata === 'GitHub API 403', String(d.GUNCELLEME_DURUM.hata));
    kk('GitHub hatasında durum "hata" olmalı', d.GUNCELLEME_DURUM.durum === 'hata', String(d.GUNCELLEME_DURUM.durum));

    const e = await calistir({ github: { durum: 'tamam', surum: '3.137.0', kaynak: '/tmp/arena-guncel-test', dosya: 'ArenaAI-x86_64.AppImage', sha256: 'a'.repeat(64) } });
    kk('GitHub yeni sürümü "yeni" olarak işlenmeli', e.sonuc && e.sonuc.durum === 'yeni' && e.GUNCELLEME_DURUM.bulunan.surum === '3.137.0', JSON.stringify(e.sonuc));

    const hepsi = [].concat(a.bildirimler, b.bildirimler, c.bildirimler, d.bildirimler, e.bildirimler);
    kk('hata olmayan senaryolarda hata bildirimi gösterilmemeli',
      !a.bildirimler.concat(b.bildirimler, c.bildirimler).some((x) => /Hata|sorun/i.test(String(x[0]))), JSON.stringify(hepsi));

    console.log('');
    console.log(hata === 0 ? 'SONUÇ: GÜNCELLEME DURUMLARI DOĞRU' : 'SONUÇ: ' + hata + ' AÇIK');
    process.exit(hata === 0 ? 0 : 1);
  })();
}
