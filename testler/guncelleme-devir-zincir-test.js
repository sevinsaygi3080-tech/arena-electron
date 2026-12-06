//!/usr/bin/env node
// =============================================================================
//  Arena AI — GÜNCELLEME→DEVİR ZİNCİRİ testi (v3.104)
//
//  Amaç: "Paket hazır olduğunda kullanıcı onayı OLMADAN kurulur, uygulama
//  çalışırken yeni sürüme geçilir" zincirinin her halkasını ÖLÇMEK.
//
//  Ölçülenler (kaynak: app/main.js — üretilen gerçek kod):
//    1) Güncelleme bulunduğunda kurulum OTOMATİK yapılır (bildirimde
//       "kurulum için menüyü kullanın" yönlendirmesi YOKTUR).
//    2) Kurulum başarılıysa devir PLANLANIR (bekleyen durum).
//    3) Devir, Google giriş/yardım penceresi açıkken yapılmaz.
//    4) Devirde çerezler diske yazılır (oturum korunur).
//    5) Devirde yeni süreç, eski süreç çıkana kadar BAŞLATILMAZ.
//    6) Yeniden başlatma yolu da aynı güvenli süreci kullanır.
//
//  Çıkış: 0 = tüm ölçümler geçti, 1 = kırık.
// =============================================================================
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');

const KOK = path.resolve(__dirname, '..');
let hata = 0, toplam = 0;
const kk = (a, ok, ek) => {
  toplam++;
  if (!ok) hata++;
  console.log((ok ? '  ✔ ' : '  ✘ ') + a + (ok ? '' : '  ' + (ek || '')));
};

const mainYolu = path.join(KOK, 'app', 'main.js');
if (!fs.existsSync(mainYolu)) {
  console.log('  ✘ app/main.js yok — önce `node testler/kaynak-esitle.js`');
  console.log('SONUÇ: 0/1');
  process.exit(1);
}
const main = fs.readFileSync(mainYolu, 'utf8');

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

// --- 1) OTOMATİK KURULUM ----------------------------------------------------
const bildirFn = islev('guncelleme_bildir_ve_sor') || '';
kk('guncelleme_bildir_ve_sor tanımlı', !!bildirFn);
kk('kurulum otomatik yapılır (menü yönlendirmesi yok)',
  /guncelleme_uygula\(\)/.test(bildirFn)
  && !/kurmak için çekmece veya Dosya menüsünü kullanın/.test(bildirFn));
kk('AppImage dışında otomatik kurulum yapılmaz',
  /guncelleme_hedef_dosya\(\)/.test(bildirFn));

const uygulaFn = islev('guncelleme_uygula') || '';
kk('guncelleme_uygula tanımlı', !!uygulaFn);
kk('kurulum sonrası devir planlanır', /devir_planla\(/.test(uygulaFn));
kk('kurulumda çerez/oturum yazımı korunur', /guncelleme_atomik_yerlestir/.test(uygulaFn));

// --- 2) DEVİR PLANI ---------------------------------------------------------
const planFn = islev('devir_planla') || '';
kk('devir_planla tanımlı', !!planFn);
kk('devir_planla bekleme durumunu açar', /DEVIR_BEKLIYOR\s*=\s*true/.test(planFn));

// --- 3) DEVİR KOŞULLARI -----------------------------------------------------
const uygunFn = islev('devir_uygun_mu') || '';
kk('devir_uygun_mu tanımlı', !!uygunFn);
kk('devir Google giriş penceresi açıkken yapılmaz', /giris_penceresi/.test(uygunFn));
kk('devir yardım penceresi açıkken yapılmaz', /yardim_penceresi/.test(uygunFn));
kk('devir boşta bekleyişi ölçer', /DEVIR_BOSTA_MS/.test(uygunFn));

const yapFn = islev('devir_yap') || '';
kk('devir_yap tanımlı', !!yapFn);
kk('devirde çerezler diske yazılır (Gmail oturumu korunur)',
  /flushStore\(\)/.test(yapFn));
kk('devirde çıkış niyeti ayarlanır (pencere kapanma engeli kaldırılır)',
  /cikis_niyeti_ayarla\(\)/.test(yapFn));
kk('devirde yeni süreç başlatılır', /yeni_sureci_baslat\(/.test(yapFn));

const baslatFn = islev('yeni_sureci_baslat') || '';
kk('yeni_sureci_baslat tanımlı', !!baslatFn);
// v3.112 — kabuk hedefi/yedeği ayrı argüman olarak alır ve geri dönüş dalı da
// exec eder; iki desen birlikte ölçülür.
kk('yeni süreç eski PID çıkana kadar bekler',
  /kill -0/.test(baslatFn) && /hedef="\$1"; yedek="\$2"/.test(baslatFn) &&
  (/exec "\$hedef" "\$@"/.test(baslatFn) || /exec "\$@"/.test(baslatFn)));
kk('app.relaunch kullanılmaz (tek-örnek kilidi yarışı)',
  !/app\.relaunch\(/.test(baslatFn));

const ybFn = islev('guncelleme_yeniden_baslat') || '';
kk('yeniden başlatma da güvenli yolu kullanır',
  /yeni_sureci_baslat\(/.test(ybFn) && !/app\.relaunch\(/.test(ybFn));
kk('yeniden başlatma çıkış niyetini ayarlar', /cikis_niyeti_ayarla\(\)/.test(ybFn));

// --- 4) ÇIKIŞ NİYETİ ZİNCİRİ ------------------------------------------------
kk('çıkış niyeti bayrağı tanımlı', /let cikis_isteniyor\s*=\s*false/.test(main));
kk('çıkış niyeti ayarlama fonksiyonu var',
  /function cikis_niyeti_ayarla\(\)/.test(main));
kk('before-quit kancası çıkış niyetinde engel olmaz',
  /if \(cikis_isteniyor\)/.test(main));
kk('sinyal işleyicileri app.whenReady() sonrası kuruluyor', (() => {
  // Kayıt bir FONKSİYON içindedir; ölçülen, o fonksiyonun whenReady
  // BLOĞU İÇİNDE çağrılmasıdır.
  const sat = main.split('\n');
  const cagri = sat.findIndex((l) => /sinyal_isleyicilerini_kur\(\)/.test(l) && !/function/.test(l));
  if (cagri < 0) return false;
  for (let i = cagri; i >= 0; i--) {
    if (/app\.whenReady\(\)\.then\(/.test(sat[i])) return true;
    if (/^} else |^if \(/.test(sat[i])) return false;
  }
  return false;
})());

// --- 6) ELECTRON KANALI (v3.106) -------------------------------------------
// ÖLÇÜLEN GERÇEK KUSUR: Electron sürümü UYGULAMA deposunun en son etiketinden
// okunuyordu. Kendi deponuza v3.100.0 etiketi koyunca "en son sürüm 3.100.0"
// oluyor, 45.4.1'den eski sayılıyor ve çalışma zamanı yükseltmesi HİÇ
// tetiklenmiyordu (kullanıcı: "aynı sorun devam mı ediyor").
const denetleFn = islev('guncelleme_denetle') || '';
kk('guncelleme_denetle tanımlı', !!denetleFn);
const kanalFn = islev('electron_kanali_acik_mi') || '';
kk('electron_kanali_acik_mi tanımlı', !!kanalFn);
kk('Electron kanalı kapatılabilir', /ARENA_ELECTRON_KAPALI/.test(kanalFn));
kk('Electron kanalı ayrı depoyu okur', /ARENA_ELECTRON_REPO/.test(kanalFn));
const latestFn = islev('electron_latest_surum') || '';
kk('electron_latest_surum ayrı depodan sürüm çeker',
  !!latestFn && /ARENA_ELECTRON_REPO/.test(latestFn) && /releases\/latest/.test(latestFn));
kk('electron_bilgi_getir UYGULAMA deposunu kullanmaz',
  !/guncelleme_github_denetle/.test(islev('electron_bilgi_getir') || ''));
// Yorum metni serbest; FONKSIYONEL referans yasak.
kk('v3.111: GitHub UYGULAMA kanali tamamen kaldirildi (denetle icinde iz yok)',
  !!denetleFn && !/github_acik_mi\s*\(|guncelleme_github_denetle\s*\(|githubYeni =/.test(denetleFn));
kk('v3.111: GitHub yer tutucusu/değeri main.js üretiminde yok',
  !/const ARENA_GITHUB_REPO|__ARENA_GITHUB_REPO__/.test(main));
kk('Electron denetimi yerel klasor okumasindan ÖNCE koşar (0->1->2)',
  !!denetleFn
  && denetleFn.indexOf('electron_kanali_acik_mi()') >= 0
  && denetleFn.indexOf('electron_kanali_acik_mi()') < denetleFn.indexOf('guncelleme_kaynagi_oku('));
kk('Electron kurulumu AppImage dalına bağlı değil',
  /electron_calisma_kurulumu\(/.test(denetleFn)
  && !/electron_calisma_kurulumu\([^)]*\)[\s\S]{0,200}github\.paketVar/.test(denetleFn));
kk('kanal bildirimi yeniden derleme istemez',
  /yeniden derleme gerekmez/.test(denetleFn));

// --- 4b) v3.109 — ÇÖKME DÜZELTMESİ + GİZLİ DEVRİ + YAYIN BAYRAĞI -----------
// Kullanıcı ölçümü (3.108.0, Electron 45.5.0, günlük 20:16:31):
//   "YAKALANMAYAN HATA: ReferenceError: dialog is not defined" (main.js:2452)
// ve 20:15:54: klasör VAR + zip'ler VARken "yerel klasör yok" günlüğü.
kk('dialog içe aktarılır (menü çökmesi kapalı)',
  /Notification, dialog } = require\('electron'\)/.test(main));
kk('showOpenDialogSync dialog kullanır (içe aktarımla tutarlı)',
  /dialog\.showOpenDialogSync/.test(main));
// v3.113 — gövde app/guncelleme-io.js'e taşındı; mesaj orada ölçülür
// (modülerleşme ölçümü bozmasın, kural aynı kalsın).
{
  const ky = require('./kaynak-yardimci.js');
  const oku = ky.islev('guncelleme_kaynagi_oku') || '';
  kk('kaynak okuyucu klasörün GERÇEK hâlini yazar ("klasör VAR ama…")',
    /klasör VAR ama imzal/.test(oku) && /içeride: /.test(oku));
}

// (uygunFn/yapFn yukarıda 2. bölümde tanımlı — aynı değişkeni kullan.)
kk('gizli/küçültülmüş pencerede 60 sn eşiği ATLANIR (anında devir)',
  /isMinimized\(\)/.test(uygunFn) && /isVisible\(\)/.test(uygunFn) &&
  /anaKapali/.test(uygunFn));
kk('giriş/yardım penceresi koruması eşiği atlamadan ÖNCE koşar',
  uygunFn.indexOf('acik(giris_penceresi)') < uygunFn.indexOf('anaKapali'));
kk('devir öncesi pencere durumu diske yazılır', /devir_pencere_durumu_yaz\(\)/.test(yapFn));
kk('durum yazımı çerez yazımından ÖNCE (process çıkarken dosya kalsın)',
  yapFn.indexOf('devir_pencere_durumu_yaz') < yapFn.indexOf('flushStore'));
kk('yeni_sureci_baslat yine eski PID bekler (devir_yap içinde)',
  /yeni_sureci_baslat\(argv\[0\]/.test(yapFn));

const olusturFn = islev('pencere_olustur') || '';
kk('pencere_olustur devir durumunu tüketir', /devir_pencere_durumu_oku\(\)/.test(olusturFn));
kk('gizli devirde pencere GİZLİ başlar (show: !DEVIR_GIZLI_ACILIS)',
  /show: !DEVIR_GIZLI_ACILIS/.test(olusturFn));
kk('2 sn zorla gösterim DEVIR_GIZLI_ACILIS saygı gösterir',
  /!pencere\.isVisible\(\) && !DEVIR_GIZLI_ACILIS/.test(main));
kk('devir durumu 5 dk içinde tüketilmeli (bayat durum uygulanmaz)',
  /5 \* 60 \* 1000/.test(islev('devir_pencere_durumu_oku') || ''));
kk('durum dosyası tek seferlik (okuyunca silinir)',
  /fs\.unlinkSync\(DEVIR_DURUM_DOSYASI\)/.test(islev('devir_pencere_durumu_oku') || ''));

// Kabuk tarafı: --yayinla zinciri (kaynak betik, heredoc DIŞINDA).
const kabukYol = path.join(KOK, 'arena-ai-appimage.sh');
const kabuk = fs.existsSync(kabukYol) ? fs.readFileSync(kabukYol, 'utf8') : '';
kk('--yayinla bayrağı argüman çözümlemesinde', /--yayinla\) YAYINLA=1/.test(kabuk));
kk('--yayinla guncelleme-yayinla.sh çağırır',
  /guncelleme-yayinla\.sh "\$SURUM"/.test(kabuk) && /--depo/.test(kabuk));
kk('yayın AppImage VARKEN yapılır (--var-olan, derleme yenilenmez)',
  /--var-olan "\$OUTPUT_DIR\/ArenaAI-x86_64\.AppImage"/.test(kabuk));
yayinSirasiTesti();

function yayinSirasiTesti() {
  // Yayın bloku, AppImage'ın output köküne TAŞINMASINDAN sonra gelmeli;
  // aksi halde yayın $OUTPUT_DIR/work'teki dosyayı imzalamaya çalışır.
  const tasi = kabuk.indexOf('# AppImage\'i output köküne al');
  const yayin = kabuk.indexOf('v3.109 — --yayinla');
  kk('yayın bloku taşıma SONRASI (dosya gerçek yolda)', tasi >= 0 && yayin > tasi);
}

// --- 5) GERÇEK SÜREÇ ÖLÇÜMÜ -------------------------------------------------
// Kabuk komutu kaynaktan ALINIR; böylece test koddaki komutu doğrular.
// v3.112 — kabuk metni PARÇALI string birleşimi; parçalar birleştirilir.
const kabukKaynak = /const kabuk = ([\s\S]*?);\n/.exec(main);
kk('kaynakta kabuk komutu tanımlı', !!kabukKaynak);
const KABUK = kabukKaynak
  ? [...kabukKaynak[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)]
    .map((m) => m[1].replace(/\\n/g, '').replace(/\\"/g, '"')).join('')
  : '';
if (KABUK) {
  const os = require('node:os');
  const gecici = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-zincir-'));
  const isaret = path.join(gecici, 'basladi');
  const hedef = path.join(gecici, 'hedef.sh');
  fs.writeFileSync(hedef, '#!/bin/sh\necho basladi > "' + isaret + '"\n', { mode: 0o755 });
  const uyku = cp.spawn('/bin/sh', ['-c', 'sleep 2'], { stdio: 'ignore' });
  // Kabuk imzası: <pid> <hedef> <yedek> <isaret> [...args]
  const cocuk = cp.spawn('/bin/sh', ['-c', KABUK, 'sh', String(uyku.pid), hedef, '', ''],
    { detached: true, stdio: 'ignore' });
  cocuk.unref();
  try { cp.execSync('sleep 0.7'); } catch { }
  kk('eski süreç dururken yeni süreç BAŞLAMAZ', !fs.existsSync(isaret));
  uyku.on('exit', () => {
    setTimeout(() => {
      kk('eski süreç çıkınca yeni süreç başlar', fs.existsSync(isaret));
      try { fs.rmSync(gecici, { recursive: true, force: true }); } catch { }
      console.log('SONUÇ: ' + (toplam - hata) + '/' + toplam + (hata ? ' HATA' : ''));
      process.exit(hata ? 1 : 0);
    }, 1200);
  });
} else {
  console.log('SONUÇ: ' + (toplam - hata) + '/' + toplam + ' HATA');
  process.exit(1);
}
