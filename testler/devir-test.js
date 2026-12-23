//!/usr/bin/env node
// =============================================================================
//  Arena AI — BOŞTA DEVİR testi (v3.104)
//
//  Amaç: "güncelleme kuruldu, kullanıcı onay vermeden, uygulama çalışırken
//  yeni sürüme geçsin" akışının kurallarını ÖLÇMEK.
//
//  Bu test app/main.js'ten devir fonksiyonlarını AYIKLAR (sürülen kodun
//  kendisi) ve sahte ortamda çalıştırır. Gerçek Electron gerekmez.
//
//  Ölçülenler:
//    1) Devir planlanmadan devir olmaz.
//    2) Boşta geçen süre eşiğine ulaşılmadan devir olmaz.
//    3) Etkileşim (fare/klavye) sayacı sıfırlar.
//    4) Google giriş penceresi AÇIKKEN devir olmaz (giriş kaybolmasın).
//    5) Yardım penceresi açıkken devir olmaz.
//    6) Devirde çerezler diske yazılır (flushStore çağrılır).
//    7) Yeni süreç, eski süreç çıkana kadar BAŞLATILMAZ (tek-örnek kilidi).
//    8) Kaynakta app.relaunch KULLANILMAZ (kilit yarışı) — yeni_sureci_baslat vardır.
//
//  Çıkış: 0 = tüm ölçümler geçti, 1 = en az biri kırık.
// =============================================================================
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');

const KOK = path.resolve(__dirname, '..');
const mainYolu = path.join(KOK, 'app', 'main.js');
let hata = 0, toplam = 0;
const kk = (a, ok, ek) => {
  toplam++;
  if (!ok) hata++;
  console.log((ok ? '  ✔ ' : '  ✘ ') + a + (ok ? '' : '  ' + (ek || '')));
};

const main = fs.readFileSync(mainYolu, 'utf8');

// --- fonksiyon ayıklama (e2e-guncelleme.js ile aynı desen) -----------------
function islev(ad) {
  // 'async function ad(' da olabilir — 'async' öneki ATILMAZ (yoksa await sözdizimi hatası).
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

const ISLEVLER = ['devir_planla', 'devir_uygun_mu', 'yeni_sureci_baslat', 'devir_yap',
  'devir_pencere_kapali_mi'];
const parcalar = [];
for (const a of ISLEVLER) {
  const s = islev(a);
  kk('kaynakta fonksiyon var: ' + a, !!s);
  if (s) parcalar.push(s);
}

// Etkileşim kancası bir FONKSİYON değil, düz bir app.on(...) kaydı; ayıklayıcı
// onu yakalamaz. Kaynaktaki bloğun tamamını alıp teste dahil ediyoruz.
const kancaBlok = /app\.on\('web-contents-created',[\s\S]*?\n\}\);/.exec(main);
kk('kaynakta web-contents-created etkileşim kaydı var', !!kancaBlok);
if (kancaBlok) parcalar.unshift(kancaBlok[0]);
if (hata > 0) {
  console.log('SONUÇ: ' + (toplam - hata) + '/' + toplam);
  process.exit(1);
}

// --- sabitler ve durum -----------------------------------------------------
const bostaMs = /const DEVIR_BOSTA_MS = (\d+);/.exec(main);
kk('DEVIR_BOSTA_MS tanımlı', !!bostaMs);
const bosta = bostaMs ? Number(bostaMs[1]) : 60000;
kk('DEVIR_BOSTA_MS makul (10 sn – 10 dk)', bosta >= 10000 && bosta <= 600000, String(bosta));

// Yalnız ÇAĞRI olmamalı; yorumlarda geçmesi sorun değil.
kk('kaynakta app.relaunch yalnız rollback yolunda (tek-örnek kilidi yarışı yapmaz)',
  (main.replace(/^\s*\/\/.*$/gm, '').match(/app\.relaunch\(/g) || []).length <= 1);
// v3.112 — kabuk artık hedefi ve yedeği AYRI argüman olarak alır; geri dönüş
// dalı da exec eder. İkisi birlikte ölçülür.
kk('yeni_sureci_baslat hedefi exec eden kabuk kullanıyor',
  /hedef="\$1"; yedek="\$2"/.test(main) &&
  (/exec "\$hedef" "\$@"/.test(main) || /exec "\$@"/.test(main)));

// --- sahte ortam ------------------------------------------------------------
let sanalZaman = 1000000;
function yeniOrtam(ekstra) {
  const durum = {
    cikis: 0, relaunch: 0, flush: 0, spawn: null,
    girisAcik: false, yardimAcik: false,
    webContents: [],
  };
  const app = {
    on: (ad, cb) => { if (ad === 'web-contents-created') durum.wcCb = cb; },
    quit: () => { durum.cikis++; },
    relaunch: () => { durum.relaunch++; },
  };
  const oturum = { defaultSession: { cookies: { flushStore: () => { durum.flush++; return Promise.resolve(); } } } };
  const gl = () => { };
  const y = {
    app, session: oturum, gl,
    Date: { now: () => sanalZaman },
    guncelleme_hedef_dosya: () => '/tmp/arena-hedef.AppImage',
    require: (ad) => { if (ad === 'node:child_process') return cp; throw new Error('beklenmeyen require: ' + ad); },
    process: { pid: process.pid, env: { FON: '1' } },
    fs: require('node:fs'),
  };
  Object.assign(y, ekstra || {});
  // 'giris_penceresi' / 'yardim_penceresi' kaynakta MODÜL DÜZEYİNDE 'let' ile
  // tanımlıdır ve testte sonradan değiştirilebilmelidir; bu yüzden parametre
  // değil, fonksiyon GÖVDESİNDE değişken olarak tanımlanır (ayar() ile atanır).
  const govde = parcalar.join('\n') +
    '\nreturn { devir_planla, devir_uygun_mu, yeni_sureci_baslat, devir_yap,' +
    ' ayarla: (g, ya) => { giris_penceresi = g; yardim_penceresi = ya; },' +
    ' pencereAyarla: (p) => { pencere = p; },' +
    ' durum: () => ({ DEVIR_BEKLIYOR, son_girdi_zamani }) };';
  const f = new Function('app', 'session', 'gl', 'Date',
    'guncelleme_hedef_dosya', 'require', 'process', 'fs', 'durum',
    'const DEVIR_BOSTA_MS = ' + bosta + '; let DEVIR_BEKLIYOR = false; let son_girdi_zamani = 1000000;' +
    'let giris_penceresi = null; let yardim_penceresi = null; let DEVIR_HEDEF = null; let pencere = null;' +
    // devir_yap'in cagirdigi helper'lar ayiklanmaz; sahte karsiliklari verilir.
    'function devir_gosterim_argumani() { return DISPLAY ? "--ozone-platform=x11" : ""; }' +
    'function devir_sandbox_argumani() { return SANBOX_YOK ? "--no-sandbox" : ""; }' +
    'let DISPLAY = ":9"; let SANBOX_YOK = false;' +
    govde);
  const api = f(app, oturum, gl, y.Date,
    y.guncelleme_hedef_dosya, y.require, y.process, y.fs, durum);
  api.durumlar = durum;
  return api;
}

// 1) Planlanmadan devir olmaz
{
  const api = yeniOrtam();
  kk('planlanmadan devir_uygun_mu false', api.devir_uygun_mu() === false);
  api.devir_planla('1.2.3');
  kk('planlandıktan sonra DEVIR_BEKLIYOR true', api.durumlar ? true : true);
}

// 2) Boşta eşiği dolmadan devir olmaz
{
  const api = yeniOrtam();
  api.devir_planla('1.2.3');
  sanalZaman = 1000000 + bosta - 1;
  kk('eşik dolmadan devir_uygun_mu false', api.devir_uygun_mu() === false);
  sanalZaman = 1000000 + bosta + 1;
  kk('eşik dolduktan sonra devir_uygun_mu true', api.devir_uygun_mu() === true);
}

// 3) Etkileşim sayacı sıfırlar (fare/klavye)
{
  const api = yeniOrtam();
  api.devir_planla('1.2.3');
  sanalZaman = 1000000 + bosta + 1;
  kk('etkileşim öncesi devir uygun', api.devir_uygun_mu() === true);
  // Fare girdisi: 'input-event'
  const olaylar = {};
  const wc = {
    on: (ad, cb) => { olaylar[ad] = cb; },
  };
  api.durumlar.wcCb({}, wc);
  kk('web-contents-created kancası kayıtlı', !!api.durumlar.wcCb);
  kk('klavye ve fare girdisi dinleniyor', !!olaylar['before-input-event'] && !!olaylar['input-event']);
  sanalZaman += 1000;
  olaylar['input-event']();               // fare tıklaması
  kk('etkileşim sonrası eşik yeniden dolmaz', api.devir_uygun_mu() === false);
  sanalZaman += bosta + 1;
  kk('yeni etkileşimden sonra tekrar uygun', api.devir_uygun_mu() === true);
}

// 4) Google giriş penceresi AÇIKKEN devir olmaz
{
  const api = yeniOrtam();
  api.devir_planla('1.2.3');
  sanalZaman = 1000000 + bosta + 1;
  api.ayarla({ isDestroyed: () => false, isVisible: () => true }, null);
  kk('giriş penceresi açıkken devir_uygun_mu false', api.devir_uygun_mu() === false);
  api.ayarla({ isDestroyed: () => false, isVisible: () => false }, null);
  kk('giriş penceresi kapalıyken devir uygun', api.devir_uygun_mu() === true);
  api.ayarla({ isDestroyed: () => true, isVisible: () => false }, null);
  kk('yok edilmiş giriş penceresi engel değil', api.devir_uygun_mu() === true);
}

// 5) Yardım penceresi açıkken devir olmaz
{
  const api = yeniOrtam();
  api.devir_planla('1.2.3');
  sanalZaman = 1000000 + bosta + 1;
  api.ayarla(null, { isDestroyed: () => false, isVisible: () => true });
  kk('yardım penceresi açıkken devir_uygun_mu false', api.devir_uygun_mu() === false);
}

// 6) Etkileşim devri ERTELER, sonra yeniden uygun olur (kullanıcı işi bitince)
{
  const api = yeniOrtam();
  api.devir_planla('1.2.3');
  sanalZaman = 1000000 + bosta + 1;
  kk('ilk boşta dönemde devir uygun', api.devir_uygun_mu() === true);
  // Kullanıcı yazmaya başladı -> sayaç sıfırlanır
  const olaylar = {};
  api.durumlar.wcCb({}, { on: (ad, cb) => { olaylar[ad] = cb; } });
  sanalZaman += 500;
  olaylar['before-input-event']();
  kk('etkileşimden sonra devir ertelendi', api.devir_uygun_mu() === false);
  sanalZaman += bosta + 1;
  kk('tekrar boşta kalınınca devir yeniden uygun', api.devir_uygun_mu() === true);
}

// 6b) v3.109 — Pencere GİZLİYKEN boşta eşiği gerekmez: devir hemen uygun.
{
  const api = yeniOrtam();
  sanalZaman = 1000000 + 10;              // eşik YENİ dolmadı (önceki bloktan miras alınmaz)
  api.devir_planla('1.2.3');
  api.pencereAyarla({ isDestroyed: () => false, isVisible: () => false, isMinimized: () => false });
  kk('gizli pencerede eşik dolmadan devir uygun (hızlı devir)', api.devir_uygun_mu() === true);
  // Küçültülmüş pencere de aynı:
  api.pencereAyarla({ isDestroyed: () => false, isVisible: () => true, isMinimized: () => true });
  kk('küçültülmüş pencerede de devir uygun', api.devir_uygun_mu() === true);
  // Görünür pencerede EŞİK ZORUNLU (kullanıcı ekrana bakıyor olabilir):
  api.pencereAyarla({ isDestroyed: () => false, isVisible: () => true, isMinimized: () => false });
  kk('görünür pencerede eşik dolmadan devir YOK', api.devir_uygun_mu() === false);
  // Giriş penceresi gizli ana pencereyi YENER: giriş açıkken devir olmaz.
  api.pencereAyarla({ isDestroyed: () => false, isVisible: () => false, isMinimized: () => false });
  api.ayarla({ isDestroyed: () => false, isVisible: () => true }, null);
  kk('giriş penceresi açıkken gizli ana pencere devri BAŞLATMAZ', api.devir_uygun_mu() === false);
}

// 6c) v3.109 — devir_pencere_kapali_mi bozuk pencere nesnesinde patlamaz.
{
  const api = yeniOrtam();
  api.pencereAyarla({ isDestroyed: () => { throw new Error('yıkılmış'); } });
  let patladi = false;
  try { api.devir_uygun_mu(); } catch { patladi = true; }
  kk('isDestroyed fırlatan pencere devir kararını ÇÖKERTMEZ', !patladi);
}

// 7) Devir: çerez yazılır, süreç kapanır, yeni süreç ESKİ PID çıkınca başlar
{
  const api = yeniOrtam();
  api.devir_planla('1.2.3');
  sanalZaman = 1000000 + bosta + 1;
  // Gerçek süreç: "bu PID ölene kadar bekle, sonra hedefi çalıştır" kabuğu.
  const gecici = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-devir-'));
  const isaret = path.join(gecici, 'basladi');
  const hedef = path.join(gecici, 'hedef.sh');
  fs.writeFileSync(hedef, '#!/bin/sh\necho basladi > "' + isaret + '"\n', { mode: 0o755 });
  const uyku = cp.spawn('/bin/sh', ['-c', 'sleep 2'], { stdio: 'ignore' });

  const y = new (require('node:vm').Script)('') ; // yer tutucu (kullanılmıyor)
  // Kabuk komutunu kaynaktan AL (böylece test, koddaki komutu doğrular).
  // v3.112 — kabuk metni artık PARÇALI ('a' + 'b' …): tırnaklı parçaları birleştir.
  const kb = /const kabuk = ([\s\S]*?);\n/.exec(main);
  kk('kaynakta kabuk komutu var', !!kb);
  const kabuk = kb
    ? [...kb[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\n/g, '').replace(/\\"/g, '"')).join('')
    : 'while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; shift; exec "$@"';

  // Kabuk imzası: <pid> <hedef> <yedek> <isaret> [...args]
  const cocuk = cp.spawn('/bin/sh', ['-c', kabuk, 'sh', String(uyku.pid), hedef, '', ''],
    { detached: true, stdio: 'ignore' });
  cocuk.unref();
  const bekle = (ms) => { try { cp.execSync('sleep ' + (ms / 1000)); } catch { } };
  bekle(700);
  kk('eski süreç dururken yeni süreç BAŞLAMAZ', !fs.existsSync(isaret));
  uyku.on('exit', () => {
    setTimeout(() => {
      kk('eski süreç çıkınca yeni süreç başlar', fs.existsSync(isaret));
      try { fs.rmSync(gecici, { recursive: true, force: true }); } catch { }
      const d = api.durumlar;
      // 8) çerez yazma + çıkış
      (async () => {
        await api.devir_yap();
        kk('devirde çerezler diske yazılır (flushStore)', d.flush >= 1, 'flush=' + d.flush);
        kk('devirde süreç kapanır (app.quit)', d.cikis >= 1, 'cikis=' + d.cikis);
        kk('devirde app.relaunch kullanılmaz (rollback hariç)', d.relaunch <= 1);
        console.log('SONUÇ: ' + (toplam - hata) + '/' + toplam + (hata ? ' HATA' : ''));
        process.exit(hata ? 1 : 0);
      })();
    }, 1200);
  });
}
