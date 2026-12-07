#!/usr/bin/env node
// KANARY SINIFLANDIRMA TESTİ (v3.113)
//
// ÖLÇÜLEN BOŞLUK: kanarya "site bozuldu" (kırmızı) ile "ölçüm engellendi"
// (bot duvarı, IP itibarı) durumlarını AYIRMIYORDU. GitHub runner'ı arena.ai'ye
// 403 + "just a moment" alıyordu ve kanarya bunu "kanarya sustu (UYUMSUZ)"
// diye bildiriyordu — site çalışırken YANLIŞ uyumluluk sinyali.
//
// Test, kanaryanın SAF sınıflandırıcısını (siniflandir) doğrudan çağırır:
// ağ yok, yerel sunucu yok, çocuk süreç yok — saniyeler içinde ve
// ortamdan bağımsız.
//   200 + 30 KB        → uyumlu
//   200 + 50 bayt      → uyumsuz      (GERÇEK sinyal)
//   403 + "just a moment" → ÖLÇÜLEMEDİ
//   429 / 500          → ÖLÇÜLEMEDİ
//   ağ hatası (yanıt yok) → ÖLÇÜLEMEDİ
'use strict';
const path = require('node:path');
const { siniflandir } = require('./canary.js');

let gecen = 0, kalan = 0;
function kontrol(ad, kosul, ek) {
  if (kosul) { gecen += 1; console.log('  ✔ ' + ad); }
  else { kalan += 1; console.log('  ✘ ' + ad + (ek ? '  ' + ek : '')); }
}

const ESIK = 20000;
const buyuk = 'x'.repeat(30000);
const sinif = (durum, govde) => siniflandir({ durum, govde }, ESIK);

console.log('1) Ölçülebilir durumlar');
{
  const r = sinif(200, buyuk);
  kontrol('200 + beklenen boyut → uyumlu', r.durum === 'uyumlu', JSON.stringify(r));

  const k = sinif(200, 'kucuk');
  kontrol('200 + küçük sayfa → uyumsuz (GERÇEK sinyal)', k.durum === 'uyumsuz', JSON.stringify(k));
  kontrol('küçük sayfa nedeni eşiği gösteriyor', /eşik/.test(k.neden), k.neden);

  const y = sinif(404, buyuk);
  kontrol('404 → uyumsuz (sayfa yok)', y.durum === 'uyumsuz', JSON.stringify(y));
  kontrol('değer eşiğin altındaysa "olculemedi" DEĞİLDİR (ölçüm yapıldı)',
    sinif(200, 'x').durum !== 'olculemedi');
}

console.log('2) Ölçülemeyen durumlar (ölçüm yok → uyumsuz da denmez)');
{
  const d = sinif(403, '<html>Just a moment... cf-challenge</html>');
  kontrol('403 + bot duvarı → ölçülemedi', d.durum === 'olculemedi', JSON.stringify(d));
  kontrol('bot duvarı nedeni işaretleri sayıyor', /just a moment/.test(d.neden), d.neden);

  kontrol('429 → ölçülemedi', sinif(429, buyuk).durum === 'olculemedi');
  kontrol('500 → ölçülemedi', sinif(500, buyuk).durum === 'olculemedi');
  kontrol('503 → ölçülemedi', sinif(503, buyuk).durum === 'olculemedi');
  kontrol('yanıt yok (ağ hatası) → ölçülemedi', siniflandir(null, ESIK).durum === 'olculemedi');
  kontrol('erişim kısıtı sayfası (403, duvar işareti olmadan) → ölçülemedi',
    sinif(403, buyuk).durum === 'olculemedi');
}

console.log('3) Sözleşme: durum → çıkış kodu ve görünürlük');
{
  const kaynak = require('node:fs').readFileSync(path.join(__dirname, 'canary.js'), 'utf8');
  kontrol('0 = uyumlu', /process\.exit\(0\)/.test(kaynak));
  kontrol('1 = uyumsuz', /process\.exit\(1\)/.test(kaynak));
  kontrol('78 = ölçülemedi', /process\.exit\(78\)/.test(kaynak));
  kontrol('ölçülemedi durumda ::warning:: yazılıyor (Actions\'ta görünür)',
    kaynak.includes('::warning::'));
  // ENGAELLİ girdi hiçbir zaman 'uyumsuz' DÖNMEMELİ: engellenen ölçüm,
  // site bozulduğu anlamına gelmez. Bu, davranışsal güvence (kaynak metni
  // taramak kırılgan bir ölçümdü).
  const engelli = [
    { durum: 403, govde: '<html>Just a moment... cf-challenge</html>' },
    { durum: 403, govde: 'x'.repeat(30000) },
    { durum: 429, govde: 'x'.repeat(30000) },
    { durum: 500, govde: 'x'.repeat(30000) },
    null,
  ];
  kontrol('engelli girdi hiçbir zaman "uyumsuz" dönmüyor',
    engelli.every((g) => siniflandir(g, ESIK).durum !== 'uyumsuz'),
    JSON.stringify(engelli.map((g) => siniflandir(g, ESIK).durum)));
  kontrol('sınıflandırıcı dışa açılıyor (birim testi mümkün)',
    /module\.exports = \{ siniflandir/.test(kaynak));
}

console.log('');
console.log(gecen + '/' + (gecen + kalan) + ' geçti');
if (kalan > 0) { console.log('SONUÇ: ' + kalan + ' HATA'); process.exit(1); }
console.log('SONUÇ: KANARY SINIFLANDIRMASI DOĞRU');
