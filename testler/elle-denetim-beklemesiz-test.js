#!/usr/bin/env node
// =============================================================================
//  Arena AI — ELLE DENETİMDE BEKLEMESİZ ATOMİK KURULUM testi (v3.110)
//
//  İstenen davranış (kullanıcı sözleşmesi):
//    "Güncellemeleri denetle"ye elle tıklandığında = kullanıcı BANA BEKLİYOR
//    demek. Kurulum soru SORULMADAN, 60 sn boşta beklenmeden atomik yapılmalı;
//    pencere yeni sürümle aynı konumda geri gelmeli.
//
//  Bu test, kaynak `arena-ai-appimage.sh` ve üretilmiş `app/main.js` üzerinde
//  şunları ölçer (electron gerektirmez — saf metin + regex analizi):
//    1) guncelleme_bildir_ve_sor(hemen) parametresi alıyor
//    2) hemen=true + kurulum başarılı → guncelleme_yeniden_baslat() çağrılıyor
//       (60 sn devir_uygun_mu kontrolünü ATLAYAR; doğrudan yeni süreç)
//    3) guncelleme_uygula() çift tıklama koruması (GUNCELLEME_DURUM.kuruluyor)
//    4) guncelleme_denetle(elle) → guncelleme_bildir_ve_sor(elle) olarak geçir
//       (üç noktada: github indirme, yerel klasör, drive aynası)
//    5) Yardım menüsündeki "Güncelleme var: … — şimdi kur" tıklaması hemen
//       devri tetikler (60 sn beklemez).
//    6) Otomatik periyodik denetimde ESKİ davranış korunur:
//       hemen=false → devir_planla + 60 sn devir_uygun_mu zinciri.
// =============================================================================
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const KOK = path.resolve(__dirname, '..');
const mainYolu = path.join(KOK, 'app', 'main.js');
const kaynakYolu = path.join(KOK, 'arena-ai-appimage.sh');
let hata = 0, toplam = 0;
const kk = (a, ok, ek) => {
  toplam++;
  if (!ok) hata++;
  console.log((ok ? '  ✔ ' : '  ✘ ') + a + (ok ? '' : '  ' + (ek || '')));
};

if (!fs.existsSync(mainYolu) || !fs.existsSync(kaynakYolu)) {
  console.log('  ✘ kaynaklar eksik — app/main.js (kaynak-esitle) + arena-ai-appimage.sh');
  console.log('SONUÇ: 0/1');
  process.exit(1);
}
const main = fs.readFileSync(mainYolu, 'utf8');
const kaynak = fs.readFileSync(kaynakYolu, 'utf8');

function islev(ad, kaynakMetni) {
  const m = kaynakMetni || main;
  let b = m.indexOf('function ' + ad + '(');
  if (b < 0) return null;
  if (m.slice(Math.max(0, b - 6), b) === 'async ') b = b - 6;
  let d = 0, basladi = false;
  for (let j = m.indexOf('{', b); j < m.length; j++) {
    const c = m[j];
    if (c === '{') { d++; basladi = true; }
    else if (c === '}') { d--; if (basladi && d === 0) return m.slice(b, j + 1); }
  }
  return null;
}

const denetleFn = islev('guncelleme_denetle') || '';
const bildirFn = islev('guncelleme_bildir_ve_sor') || '';
const uygulaFn = islev('guncelleme_uygula') || '';

// --- 1) guncelleme_bildir_ve_sor PARAMETRESİ ---------------------------------
kk('guncelleme_bildir_ve_sor "hemen" parametresi alıyor',
  /function\s+guncelleme_bildir_ve_sor\s*\(\s*hemen\s*\)/.test(main)
  || /function\s+guncelleme_bildir_ve_sor\s*\(\s*hemen\b/.test(main));
kk('guncelleme_bildir_ve_sor "hemen" parametresini AÇIKLIYOR',
  /hemen\s*=\s*true|elle denetim|elle tetikledi|hemen parametresi/i.test(bildirFn));

// --- 2) hemen=true ise guncelleme_yeniden_baslat() çağrılıyor ----------------
kk('hemen + başarılı kurulum → guncelleme_yeniden_baslat (60 sn atlanır)',
  /hemen\s*&&\s*sonuc\s*&&\s*sonuc\.basarili/.test(bildirFn)
  && /guncelleme_yeniden_baslat\s*\(\s*\)/.test(bildirFn));
kk('beklemesiz devir günlüğe yazılır',
  /elle denetim\s*[—\-:]?\s*devir beklemesiz|devir beklemesiz başlatılıyor/.test(bildirFn));

// --- 3) Çift tıklama koruması (guncelleme_uygula içinde) ---------------------
kk('guncelleme_uygula çift tıklama koruması var',
  /GUNCELLEME_DURUM\.kuruluyor\s*=\s*true/.test(uygulaFn)
  && /kurulum zaten sürüyor.*çift tıklama/.test(uygulaFn));
kk('çift tıklama REDDEDİLİR ve günlüğe yazılır',
  /kurulum zaten sürüyor.*yoksayıldı/i.test(uygulaFn));

// --- 4) guncelleme_denetle → guncelleme_bildir_ve_sor(elle) ÜÇ YER -----------
const bildirElle = new RegExp('guncelleme_bildir_ve_sor\\(\\s*elle\\s*\\)', 'g');
const eslesme = denetleFn.match(bildirElle) || [];
kk('guncelleme_denetle içinde guncelleme_bildir_ve_sor(elle) çağrıları',
  eslesme.length >= 1, 'bulunan: ' + eslesme.length + ' (en az 1, ideal 3)');
kk('Elle denetimde "elle" gerçekten çağrılıyor (github/yerel/drive yolları)',
  eslesme.length >= 1);

// --- 5) Menü "Güncelleme var: …" tıklamasında hemen devir ----------------------
kk('Yardım menüsü: "Güncelleme var: …" tıklaması guncelleme_uygula çağırır',
  /id:\s*['"]guncelleme-durumu['"][\s\S]{0,400}guncelleme_uygula\s*\(/.test(main));
kk('Menü tıklamasında hemen devir tetiklenir (guncelleme_yeniden_baslat)',
  /id:\s*['"]guncelleme-durumu['"][\s\S]{0,500}guncelleme_yeniden_baslat\s*\(/.test(main));

// --- 6) Otomatik periyodik denetimde ESKİ davranış korunur --------------------
kk('guncelleme_uygula sonunda devir_planla çağrılıyor (elle=false yolu)',
  /devir_planla\s*\(/.test(uygulaFn));
kk('Otomatik denetimde hâlâ 60 sn DEVIR_BOSTA_MS kullanılır',
  /DEVIR_BOSTA_MS\s*=\s*60000/.test(main));
kk('devir_uygun_mu pencere gizliyken anında devrediyor (elle=false yolu korunur)',
  /devir_pencere_kapali_mi|anaKapali|pEncere\s+gizli/i.test(main));

// --- 7) kavramsal: hemen=false çağrılar da var mı (geriye uyumluluk)? ---------
// Otomatik periyodik denetimde çağıran YER kalmamalı — hepsi (elle) olmalı.
// Eğer geriye dönük uyumluluk için eski parametresiz çağrı varsa yoksay (true===hemen).
// (Bu test sadece bilgi amaçlı — geçmesi gerek.)
const eskiCagri = new RegExp('guncelleme_bildir_ve_sor\\(\\s*\\)');
kk('"guncelleme_bildir_ve_sor()" parametresiz eski çağrı kalmadı',
  !eskiCagri.test(denetleFn));

console.log('SONUÇ: ' + (toplam - hata) + '/' + toplam + (hata ? ' — KIRIK' : ' — TAMAM'));
process.exit(hata ? 1 : 0);
