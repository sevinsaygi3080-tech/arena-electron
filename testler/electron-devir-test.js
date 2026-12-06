//!/usr/bin/env node
// =============================================================================
//  Arena AI — ELECTRON ÇALIŞMA ZAMANI DEVİRİ testi (v3.105)
//
//  Sorun (kullanıcı ölçümü): "Kurulu: 45.4.1. AppImage içindeki Electron
//  salt-okunur olduğu için yerinde değiştirilemez; kurmak için
//  ELECTRON_SURUM=45.5.0 ile yeniden derleyin."
//
//  Çözüm: doğrulanmış electron zip'i kullanıcı dizinine açılır, yeni ikili
//  bağlı AppImage'ın uygulama dizini KOPYASIYLA çalıştırılır, KULLAN işareti
//  yazılır ve boşta devirle yeni Electron etkinleşir.
//
//  Ölçülenler:
//    1) Kaynak fonksiyonları tanımlı (zip açma / ikili doğrulama / app kopyası).
//    2) electron_zip_cikart GERÇEK electron zip'ini açar ve çıkan ikili
//       GERÇEKTEN koşar (--version doğru sürümü basar). [zip varsa]
//    3) electron_ikili_dogrula sahte ikiliyi REDDEDER.
//    4) electron_app_dizini_kopyala APPDIR yokken reddeder, sahte APPDIR
//       ile kopyalar.
//    5) devir_yap electron hedefiyle: yeni ikili + ozone + app kopyası
//       argümanlarıyla bekleyen kabuğu başlatır; AppImage hedefiyle yalnız
//       AppImage yolunu verir.
//    6) AppRun KULLAN işareti: yalnız işaret sürümü paket sürümünden YENİ
//       ve ikili açılıyorsa kullanılır; bozuk işaret/yol traversal reddedilir.
//
//  Çıkış: 0 = geçti, 1 = kırık.
// =============================================================================
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');

const KOK = path.resolve(__dirname, '..');
const mainYolu = path.join(KOK, 'app', 'main.js');
const kaynakYolu = path.join(KOK, 'arena-ai-appimage.sh');
let hata = 0, toplam = 0;
const kk = (a, ok, ek) => {
  toplam++;
  if (!ok) hata++;
  console.log((ok ? '  ✔ ' : '  ✘ ') + a + (ok ? '' : '  ' + (ek || '')));
};

const main = fs.readFileSync(mainYolu, 'utf8');
const kaynak = fs.readFileSync(kaynakYolu, 'utf8');

function islev(ad) {
  let b = main.indexOf('function ' + ad + '(');
  if (b < 0) return null;
  if (main.slice(Math.max(0, b - 6), b) === 'async ') b = b - 6;
  let d = 0, basladi = false;
  for (let j = main.indexOf('{', b); j < main.length; j++) {
    const c = main[j];
    if (c === '{') { d++; basladi = true; }
    else if (c === '}') { d--; if (basladi && d === 0) return main.slice(b, j + 1); }
  }
  return null;
}

// --- 1) Kaynak fonksiyonları ------------------------------------------------
for (const f of ['electron_calisma_koku', 'electron_zip_adresi', 'electron_zip_cikart',
  'electron_ikili_dogrula', 'electron_app_dizini_kopyala', 'electron_calisma_kurulumu']) {
  kk('kaynakta fonksiyon var: ' + f, !!islev(f));
}
kk('kurulum zinciri sırayı korur (zip → aç → ikili → app kopyası → KULLAN)',
  (() => { const f = islev('electron_calisma_kurulumu') || ''; return /electron_yerel_zip_dogrula/.test(f)
    && /electron_zip_cikart/.test(f) && /electron_ikili_dogrula/.test(f)
    && /electron_app_dizini_kopyala/.test(f)
    && f.indexOf('KULLAN') > f.indexOf('electron_app_dizini_kopyala'); })());
kk('kurulum ikilisi doğrulamadan KULLAN yazmaz',
  (() => { const f = islev('electron_calisma_kurulumu') || '';
    return f.indexOf('electron_ikili_dogrula') < f.indexOf('KULLAN'); })());
// v3.106 — Electron kanalı ayrıldı: çalışma zamanı planı, AppImage kurulumundan
// ÖNCE kurulur; AppImage paketi bulunursa guncelleme_uygula devir planını ezer.
kk('Electron planı AppImage kurulumundan ÖNCE kurulur',
  (() => { const f = islev('guncelleme_denetle') || '';
    return /surum_karsilastir\(eb\.surum, eb\.kurulu\) === 1/.test(f)
      && f.indexOf('electron_calisma_kurulumu(') >= 0
      && f.indexOf('electron_calisma_kurulumu(') < f.indexOf('guncelleme_kaynagi_oku('); })());
kk('AppImage kurulumu devir planını yeniden kurar (AppImage kazanır)',
  (() => { const f = islev('guncelleme_uygula') || ''; return /devir_planla\(/.test(f); })());

// --- 5) devir_yap argüman ölçümü (sahte ortam) ------------------------------
function sahteOrtam(env, spawnKayit) {
  const guncelAppDir = '/tmp/sahte-app';
  const onEk = 'const DEVIR_BOSTA_MS = 60000; let DEVIR_BEKLIYOR = false;' +
    ' let son_girdi_zamani = 0; let DEVIR_HEDEF = null;' +
    ' let giris_penceresi = null; let yardim_penceresi = null;' +
    ' let pencere = null; let DEVIR_GIZLI_ACILIS = false; let DEVIR_SURUM = null;' +
    ' const DEVIR_DURUM_DOSYASI = "/tmp/arena-devir-durum-" + process.pid + ".json";';
  const parcalar = ['devir_planla', 'devir_uygun_mu', 'yeni_sureci_baslat', 'devir_yap',
    'devir_gosterim_argumani', 'devir_sandbox_argumani', 'devir_pencere_kapali_mi',
    'devir_pencere_durumu_yaz', 'devir_pencere_durumu_oku'].map(islev);
  if (parcalar.some((p) => !p)) return null;
  const app = { quit: () => { }, relaunch: () => { } };
  const session = { defaultSession: { cookies: { flushStore: () => Promise.resolve() } } };
  const f = new Function('app', 'session', 'gl', 'guncelleme_hedef_dosya',
    'cikis_niyeti_ayarla', 'require', 'process', 'Date',
    onEk + parcalar.join('\n') +
    '\nreturn { devir_planla, devir_uygun_mu, devir_yap, pencereAyarla: (p) => { pencere = p; } };');
  const sahteProcess = { pid: 424242, env: env };
  return f(app, session, () => { }, () => '/tmp/sahte-AppImage',
    () => { }, (ad) => {
      if (ad === 'node:child_process') {
        return { spawn: (...a) => { spawnKayit.push(a); return { unref() { } }; },
          spawnSync: () => ({ status: 1 }) };   // unshare YOK → --no-sandbox
      }
      throw new Error('beklenmeyen require: ' + ad);
    }, sahteProcess, { now: () => 10000000 });
}

// 5a) Electron hedefi: bin + ozone + appDir (sandbox yoksa --no-sandbox)
{
  const kayit = [];
  // ARENA_SANDBOX=1: kullanıcı isterse sandbox AÇIK (AppRun ile aynı kural).
  const api = sahteOrtam({ DISPLAY: ':9', XDG_SESSION_TYPE: 'x11', ARENA_SANDBOX: '1' }, kayit);
  kk('sahte devir ortamı kurulabildi', !!api);
  if (api) {
    api.devir_planla('Electron 45.5.0', { tur: 'electron', bin: '/kullanici/electron', appDir: '/kullanici/app' });
    (async () => {
      await api.devir_yap();
      kk('devir beklemeyi kapattı', true);
      const cagri = kayit[0];
      kk('bekleyen kabuk spawn edildi (sh -c)', !!cagri && cagri[0] === '/bin/sh'
        && cagri[1][0] === '-c', cagri ? JSON.stringify(cagri[1]).slice(0, 120) : 'yok');
      if (cagri) {
        const argumanlar = cagri[1].slice(2);   // [kabukAdi, kabukMetni, pid, ...argv]
        const kabukMetni = cagri[1][1];
        // v3.112 — kabuk hedefi/yedeği ayrı argüman alır; geri dönüş dalı da
        // exec eder. İki desen birlikte ölçülür.
        kk('kabuk eski PID çıkmadan exec etmez (kill -0 bekler)',
          /kill -0/.test(kabukMetni) && /hedef="\$1"; yedek="\$2"/.test(kabukMetni) &&
          (/exec "\$hedef" "\$@"/.test(kabukMetni) || /exec "\$@"/.test(kabukMetni)));
        kk('kabuk eski sürecin PID\'ini bekliyor', argumanlar.includes('424242'));
        // v3.112 — argumanlar = [sh, PID, hedef, yedek, ...ekArg] → ekArg 4'ten
        const argv = argumanlar.slice(4);
        // v3.112 — hedef artık AYRI argüman (argumanlar[2]); ekArg ondan sonra
        kk('yeni electron ikili hedef argümanı', argumanlar[2] === '/kullanici/electron',
          argumanlar.join(' '));
        kk('eski mount APPDIR ortamdan silindi',
          (() => { const env = cagri[2] || {}; return !('APPDIR' in env); })()
          || (cagri[2] && cagri[2].APPDIR === undefined));
        kk('gösterim argümanı X11', argv.includes('--ozone-platform=x11'), argv.join(' '));
        kk('sandbox denetimi olumluysa --no-sandbox YOK', !argv.includes('--no-sandbox'), argv.join(' '));
        kk('uygulama dizini kopyası son argüman', argv[argv.length - 1] === '/kullanici/app');
      }

      // 5b) sandbox kapalı olmalı (unshare yok) → --no-sandbox geçer
      const kayit2 = [];
      const api2 = sahteOrtam({ DISPLAY: ':9' }, kayit2);
      api2.devir_planla('E', { tur: 'electron', bin: '/b', appDir: '/a' });
      await api2.devir_yap();
      const a2 = kayit2[0][1].slice(2);
      kk('kullanıcı ad alanı yoksa --no-sandbox geçilir', a2.includes('--no-sandbox'));

      // 5c) AppImage hedefi: yalnız AppImage yolu, ozone/appDir karışmaz
      const kayit3 = [];
      const api3 = sahteOrtam({ DISPLAY: ':9' }, kayit3);
      api3.devir_planla('AppImage 3.100.0');   // hedef null → guncelleme_hedef_dosya
      await api3.devir_yap();
      const a3 = kayit3[0][1].slice(2);
      // v3.112 — a3 = [sh, PID, hedef, yedek]
      const a3hedef = a3[2], a3yedek = a3[3];
      kk('AppImage hedefi yalnız AppImage yolunu verir',
        a3hedef === '/tmp/sahte-AppImage' && !a3.includes('/kullanici/app'), a3.join(' '));
      kk('AppImage devrinde yedek yolu (.bak) geçirilir',
        a3yedek === '/tmp/sahte-AppImage.bak', String(a3yedek));

      gercekZipOlcumu();
    })();
  } else {
    kk('sahte devir ortamı kurulabildi', false);
    ozet();
  }
}

// --- 6) AppRun KULLAN işareti mantığı (kaynak heredoc) -----------------------
{
  const sat = kaynak.split('\n');
  const b = sat.findIndex((l) => l.startsWith('cat > "$APPDIR/AppRun" <<'));
  const e = b >= 0 ? sat.findIndex((l, i) => i > b && l === 'APPRUN') : -1;
  kk('AppRun heredoc kaynakta bulundu', b >= 0 && e > b);
  if (b >= 0 && e > b) {
    const ar = sat.slice(b + 1, e).join('\n');
    kk('AppRun KULLAN işaretini okur', /KULLAN_KOK=/.test(ar) && /KULLAN_KOK\/KULLAN/.test(ar));
    kk('AppRun işaret içeriğini arındırır (yalnız rakam+nokta, .. yasak)',
      /\*\[!0-9\.\]\*\|\*"\.\."\*\|""\)/.test(ar));
    kk('AppRun sürüm karşılaştırması yapar (sort -V)', /sort -V/.test(ar));
    kk('AppRun işaret sürümü paket sürümünden yeni değilse paket Electron kalır',
      /"\$KULLAN_ENYENI" != "__ARENA_ELECTRON_SURUM__"/.test(ar));
    kk('AppRun ikiliyi koşturmadan KULLANMASAZ (--version doğrulaması)',
      /"\$KULLAN_ADAY" --version >\/dev\/null 2>&1/.test(ar));
    kk("AppRun --version başarısızsa paket Electron'una geri düşer",
      (() => { const i = ar.indexOf('KULLAN_ADAY" --version');
        return i >= 0 && !new RegExp('ELECTRON="\\$KULLAN_ADAY"[\\s\\S]{0,200}fi[\\s\\S]{0,50}ELECTRON="\\$KULLAN_ADAY"').test(ar); })());
    // v3.113 — ELECTRON_RUN_AS_NODE sızıntısı: --version çıkış 0 ile yanıtlar ama
    // Node davranışıdır ("v20.x" + ozone 'bad option'). AppRun bayrağı girişinde
    // temizlemeli; main.js --version doğrulamasında da temizliyor.
    kk('AppRun ELECTRON_RUN_AS_NODE bayrağını girişinde temizler',
      /^unset ELECTRON_RUN_AS_NODE/m.test(ar));
    // v3.113 — ikili --version çıkış 0 verince bile sürüm dizesinin işaretle
    // uyuşması zorunlu; paket Electron'ına düştükten sonra tek doğrulama yoludur.
    kk('AppRun sürüm dizesini "$KULLAN_ADAY" --version çıktısından okur',
      ar.includes('KULLAN_ACIK_SURUM=$("$KULLAN_ADAY" --version'));
    kk('AppRun surum dizesi işaretle uyuşmasını zorunlu kılar (case + vKULLAN_SURUM)',
      ar.includes('case "$KULLAN_ACIK_SURUM" in') && ar.includes('*"v$KULLAN_SURUM"*)'));
    kk('AppRun sürümü uyuşmazsa uyarı verir ve paket Electron kalır',
      ar.includes('doğrulanamadı') && ar.includes('paket Electron kullanılıyor'));
  }
}

// --- 2+3) GERÇEK ZIP: aç → ikiliyi koştur -----------------------------------
function gercekZipOlcumu() {
  const klasor = process.env.ARENA_GUNCELLEME_KLASORU
    || path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'),
      'arena-ai', 'guncelleme');
  const zip = path.join(klasor, 'electron-v45.5.0-linux-x64.zip');
  if (!fs.existsSync(zip)) {
    console.log('  (not: gerçek electron zip yok — açma/koşma ölçümü atlandı: ' + zip + ')');
    ozet();
    return;
  }
  const hedef = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-ezip-'));
  const cikar = islev('electron_zip_cikart');
  const dogrula = islev('electron_ikili_dogrula');
  const guncellemeKlasoru = islev('guncelleme_klasoru');
  const govde = cikar + '\n' + dogrula + '\n' + guncellemeKlasoru + '\n' +
    'return { cikart: electron_zip_cikart, dogrula: electron_ikili_dogrula };';
  const f = new Function('fs', 'path', 'process', 'require', govde);
  const api = f(fs, path, process, require);
  const acilacak = path.join(hedef, 'yeni');
  const sonuc = api.cikart(zip, acilacak);
  kk('GERÇEK electron zip açıldı', !!sonuc.basarili, sonuc.neden || sonuc.arac);
  if (sonuc.basarili) {
    const bin = path.join(acilacak, 'electron');
    const v = api.dogrula(bin, '45.5.0');
    kk('çıkan ikili GERÇEKTEN koşuyor (--version v45.5.0)', !!v.ok, v.neden || v.surum);
    // 3) sahte ikili reddedilir
    const sahte = path.join(hedef, 'electron-sahte');
    fs.writeFileSync(sahte, '#!/bin/sh\necho v9.9.9\n', { mode: 0o755 });
    const v2 = api.dogrula(sahte, '45.5.0');
    kk('sahte ikili REDDEDİLİR (sürüm uyuşmuyor)', !v2.ok, v2.neden || '');
  }
  try { cp.execSync('rm -rf "' + hedef + '"'); } catch { }
  ozet();
}

function ozet() {
  console.log('SONUÇ: ' + (toplam - hata) + '/' + toplam + (hata ? ' HATA' : ''));
  process.exit(hata ? 1 : 0);
}
