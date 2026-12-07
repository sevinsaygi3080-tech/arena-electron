#!/usr/bin/env node
// ÇEKMECE GÖRÜNÜRLÜĞÜ testleri (v3.114)
//
// ÖLÇÜLEN BOŞLUK: Linux'ta sistem çekmecesi (SNI) masaüstünün
// "StatusNotifierWatcher" sunucusuna KAYIT OLUR. Sunucu yoksa kayıt olunamaz.
// Electron bu durumda HATA ATMİYOR: "Tray oluşturuldu" der, ama simge
// masaüstünde hiç görünmez.
//
// ÖLÇÜM (bu makine, Electron 45.6.1, izole DBus oturumu):
//   A) SNI sunucusu VAR  → Tray oluşur, kayıt olur, GÖRÜNÜR.
//   B) SNI sunucusu YOK  → Tray oluşur, HATA ATMADI, kayıt OLMADI,
//                          simge YOK.
// Eski kod B) halinde çekmeceyi VAR sayıyordu → pencere kapanınca gizleniyor,
// çekmece görünmediği için kullanıcı uygulamaya ULAŞAMIYORDU (erişilemez).
//
// Bu test üç şeyi ölçer:
//   1) SAF karar fonksiyonu (sni_sunucu_var_mi) — isim listesi varyantları.
//   2) GERÇEK izole oturum: dbus-run-session altında SNI sunucusu YOKTUR →
//      karar "yok" (çekmece görünmez).
//   3) KAYNAK SÖZLEŞMESİ: görünmez çekmece durumunda pencere gizlenmiyor
//      (kapatma işleyicisi ve pencereyi_gizle guard'ları).
'use strict';
const path = require('node:path');
const cp = require('node:child_process');
const fs = require('node:fs');
const ky = require('./kaynak-yardimci.js');

let gecen = 0, kalan = 0;
function kontrol(ad, kosul, ek) {
  if (kosul) { gecen += 1; console.log('  ✔ ' + ad); }
  else { kalan += 1; console.log('  ✘ ' + ad + (ek ? '  ' + ek : '')); }
}

// ---- 1) Kaynaktan saf karar fonksiyonunu ayır --------------------------------
const kaynak = ky.hepsi();
const islev = ky.islev('sni_sunucu_var_mi', 'app/main.js');
if (!islev) {
  console.log('  ✘ kaynaktan sni_sunucu_var_mi ayıklanamadı');
  console.log('SONUÇ: 1 HATA');
  process.exit(1);
}
kontrol('kaynaktan sni_sunucu_var_mi ayıklanabiliyor', true);

// Fonksiyonu sandbox'ta çalıştır (saf olması bekleniyor).
// Not: fonksiyon modül düzeyindeki bir sabite bağlı → sabit de sandbox'a konur
// (aksi halde "SNI_SUNUCU_DESENI is not defined" → test sessizce yanlış ölçer).
const sabitKodu = ky.sabit('SNI_SUNUCU_DESENI', 'app/main.js');
if (!sabitKodu) {
  console.log('  ✘ kaynaktan SNI_SUNUCU_DESENI sabiti ayıklanamadı');
  console.log('SONUÇ: 1 HATA');
  process.exit(1);
}
function karar(isimler) {
  const fn = new Function(sabitKodu + '\n' + islev + '; return sni_sunucu_var_mi;')();
  return fn(isimler);
}

console.log('1) SNI sunucusu kararı (saf)');
{
  kontrol('KDE sunucusu → var', karar(['org.freedesktop.DBus', 'org.kde.StatusNotifierWatcher']) === true);
  kontrol('freedesktop sunucusu → var', karar(['org.freedesktop.StatusNotifierWatcher']) === true);
  kontrol('LXQt sunucusu → var', karar(['org.lxqt.StatusNotifierWatcher']) === true);
  kontrol('başka bir sunucu → yok', karar(['org.freedesktop.DBus', 'org.gnome.Shell']) === false);
  kontrol('boş liste → yok', karar([]) === false);
  kontrol('null (ölçülemedi) → null', karar(null) === null);
  kontrol('undefined (ölçülemedi) → null', karar(undefined) === null);
  kontrol('string değil → ölçülemedi (null)', karar('org.kde.StatusNotifierWatcher') === null);
}

console.log('2) Gerçek ölçüm: DBus oturumu');
{
  // Kendi oturumumuz: KDE → SNI sunucusu VAR olmalı.
  const isimler = ky.islev('dbus_oturum_isimleri', 'app/main.js');
  kontrol('dbus_oturum_isimleri kaynakta var', !!isimler);

  const kendiIsimler = dbusOturumIsimleri();
  if (kendiIsimler === null) {
    console.log('  ⚠ bu ortamda dbus-send yok → oturum ölçümü ATLANDI (karar yine test edildi)');
  } else {
    kontrol('oturum isimleri okundu (en az 1 isim)', kendiIsimler.length > 0, JSON.stringify(kendiIsimler).slice(0, 120));
    const kararBurada = karar(kendiIsimler);
    kontrol('karar ya var ya yok (ölçülemedi değil)', kararBurada === true || kararBurada === false, String(kararBurada));
    if (kararBurada === true) console.log('    (bu makinede SNI sunucusu VAR → çekmece görünür)');
  }

  // İZOLE oturum: dbus-run-session → SNI sunucusu YOK → karar "yok".
  const izole = izoleOturumIsimleri();
  if (izole === null) {
    console.log('  ⚠ dbus-run-session yok → izole ölçüm ATLANDI');
  } else {
    kontrol('izole oturumda SNI sunucusu YOK', karar(izole) === false,
      'izole isimler: ' + JSON.stringify(izole).slice(0, 160));
    kontrol('izole oturum çıktısı boş değil', izole.length > 0);
  }
}

console.log('3) Pencere gizleme kararı (davranışsal, saf fonksiyon)');
{
  const gizlemeKodu = ky.islev('pencere_gizlenmeli', 'app/main.js');
  if (!gizlemeKodu) {
    kontrol('kaynaktan pencere_gizlenmeli ayıklanabiliyor', false);
  } else {
    kontrol('kaynaktan pencere_gizlenmeli ayıklanabiliyor', true);
    const gizle = new Function(gizlemeKodu + '; return pencere_gizlenmeli;')();
    kontrol('çekmece var + görünür → gizle', gizle(true, true) === true);
    kontrol('çekmece var + GÖRÜNMÜZ → gizleme (erişilemezlik olmaz)', gizle(true, false) === false);
    kontrol('çekmece var + ÖLÇÜLEMEDİ → gizle (mevcut davranış)', gizle(true, null) === true);
    kontrol('çekmece yok → gizleme', gizle(false, true) === false);
    kontrol('çekmece yok + görünmüyor → gizleme', gizle(false, false) === false);
    kontrol('çekmece yok + ölçülemedi → gizleme', gizle(false, null) === false);
  }
}

console.log('4) Kaynak sözleşmesi: karar gerçekten bağlı mı?');
{
  kontrol('görünürlük ölçümü çekmece oluşturma sonrasında yapılıyor',
    /new Tray\(simge\)[\s\S]{0,1200}cekmece_gorunurlugu_olc\(\)/.test(kaynak));
  kontrol('kapatma işleyicisi karar fonksiyonunu kullanıyor',
    /pencere_gizlenmeli\(true, cekmece_gorunur\)/.test(kaynak));
  kontrol('pencereyi_gizle karar fonksiyonunu kullanıyor',
    /pencere_gizlenmeli\(!\!cekmece, cekmece_gorunur\)/.test(kaynak));
  kontrol('ölçülemedi durumunda ölçülemedi diyor (sessiz yeşil yok)',
    /olculemedi/.test(kaynak) && /dbus_oturum_isimleri/.test(kaynak));
  kontrol('gizlenmeyen durumda bildirim gösteriliyor',
    /Çekmece görünmüyor/.test(kaynak));
  kontrol('görünmez çekmece kullanıcıya bildiriliyor (sessiz değil)',
    /cekmece_kurulum_ipucu_goster\(\)/.test(kaynak));
}

// ---- yardımcılar --------------------------------------------------------------
function dbusOturumIsimleri() {
  try {
    const cikti = cp.execFileSync('dbus-send', [
      '--session', '--print-reply',
      '--dest=org.freedesktop.DBus', '/org/freedesktop/DBus',
      'org.freedesktop.DBus.ListNames',
    ], { timeout: 5000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const isimler = [];
    const desen = /string\s+"([^"]+)"/g;
    let m;
    while ((m = desen.exec(cikti))) isimler.push(m[1]);
    return isimler.length ? isimler : null;
  } catch (e) { return null; }
}

function izoleOturumIsimleri() {
  try {
    const betik = 'dbus-send --session --print-reply --dest=org.freedesktop.DBus ' +
      '/org/freedesktop/DBus org.freedesktop.DBus.ListNames';
    const cikti = cp.execFileSync('dbus-run-session', ['--', 'sh', '-c', betik],
      { timeout: 15000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const isimler = [];
    const desen = /string\s+"([^"]+)"/g;
    let m;
    while ((m = desen.exec(cikti))) isimler.push(m[1]);
    return isimler.length ? isimler : null;
  } catch (e) { return null; }
}

console.log('');
console.log(gecen + '/' + (gecen + kalan) + ' geçti');
if (kalan > 0) { console.log('SONUÇ: ' + kalan + ' HATA'); process.exit(1); }
console.log('SONUÇ: ÇEKMECE GÖRÜNÜRLÜĞÜ DOĞRU ÖLÇÜLÜYOR');
