#!/usr/bin/env node
// =============================================================================
//  ELECTRON SÜRÜM NÖBETÇİSİ testi (v3.119)
//
//  Ölçülen: scripts/electron-surum.js'in saf karar parçaları ve kaynak
//  seçimi. İki ölçülen hata kilitlenir:
//   1. v3.116: regex değişken adını yakalıyordu (ölçülemedi yanılgısı).
//   2. v3.119: nöbetçi npm latest okurken ürün GitHub releases/latest
//      okuyordu; kaynaklar ayrışınca nöbetçi "GÜNCEL" diyordu.
//  Ağ çağrılmaz: saf fonksiyonlar + kaynak sözleşmesi ölçülür.
// =============================================================================
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const KOK = path.join(__dirname, '..');
const api = require(path.join(KOK, 'scripts', 'electron-surum.js'));
const betikMetni = fs.readFileSync(path.join(KOK, 'arena-ai-appimage.sh'), 'utf8');
const nobetciMetni = fs.readFileSync(path.join(KOK, 'scripts', 'electron-surum.js'), 'utf8');

let gecen = 0, kalan = 0;
function kontrol(ad, kosul, ek) {
  if (kosul) { gecen++; console.log('  ✔ ' + ad); }
  else { kalan++; console.log('  ✘ ' + ad + (ek ? ' — ' + ek : '')); }
}

// 1) Sabit sürüm çözümleme (v3.116 hatası: değişken adı yakalanmamalı)
const v1 = api.sabitSurumuBul('ELECTRON_SURUM_VARSAYILAN="45.6.1"\nELECTRON_SURUM="${ELECTRON_SURUM:-$ELECTRON_SURUM_VARSAYILAN}"');
kontrol('ELECTRON_SURUM_VARSAYILAN değeri okunur', !!v1 && v1.surum === '45.6.1' && v1.kaynak === 'ELECTRON_SURUM_VARSAYILAN', JSON.stringify(v1));
const v2 = api.sabitSurumuBul('ELECTRON_SURUM="${ELECTRON_SURUM:-45.5.0}"');
kontrol('eski biçim yedeği çalışır', !!v2 && v2.surum === '45.5.0', JSON.stringify(v2));
kontrol('değişkenin kendisi sürüm SANILMAZ', api.sabitSurumuBul('ELECTRON_SURUM="${ELECTRON_SURUM:-$ELECTRON_SURUM_VARSAYILAN}"') === null);

// 2) Sayısal karşılaştırma (sözlüksel tuzak: 45.10.0 > 45.9.0)
kontrol('45.10.0 > 45.9.0 (sayısal)', api.karsilastir('45.10.0', '45.9.0') === 1);
kontrol('45.6.2 > 45.6.1', api.karsilastir('45.6.2', '45.6.1') === 1);
kontrol('eşit sürüm 0', api.karsilastir('45.6.1', '45.6.1') === 0);
kontrol('bozuk sürüm null', api.karsilastir('abc', '45.6.1') === null);
kontrol('v öneki kabul edilir', api.karsilastir('v45.7.0', '45.6.1') === 1);

// 3) SHASUMS ayrıştırma
const SHA = '12d485d751fd7b301898d7186704f8826e639d9d246be12edc7f3bb0090e768d';
const liste = SHA + ' *electron-v45.7.0-linux-x64.zip\n' +
  'a'.repeat(64) + ' *electron-v45.7.0-win32-x64.zip\n';
kontrol('linux-x64 satırından sha okunur', api.shaBul(liste, '45.7.0') === SHA);
kontrol('olmayan sürüm null', api.shaBul(liste, '45.8.0') === null);
kontrol('kısa sha satırı sayılmaz', api.shaBul('abc123 *electron-v45.7.0-linux-x64.zip\n', '45.7.0') === null);
kontrol('SHASUMS adresi resmi sürüm yolunda', api.shasumsAdresi('45.7.0').includes('/releases/download/v45.7.0/SHASUMS256.txt'), api.shasumsAdresi('45.7.0'));

// 4) Metin güncelleme: sabitler + Dockerfile varsayılanları birlikte
const ornek = [
  'ELECTRON_SURUM_VARSAYILAN="45.6.1"',
  'ELECTRON_SHA256_VARSAYILAN="' + 'c'.repeat(64) + '"',
  'ARG ELECTRON_VERSION=45.4.1',
  'ARG ELECTRON_SHA256=' + 'd'.repeat(64),
  '',
].join('\n');
const guncel = api.metniGuncelle(ornek, '45.7.0', SHA);
kontrol('güncelleme sabit sürümü yazar', guncel.includes('ELECTRON_SURUM_VARSAYILAN="45.7.0"'));
kontrol('güncelleme sabit sha yı yazar', guncel.includes('ELECTRON_SHA256_VARSAYILAN="' + SHA + '"'));
kontrol('güncelleme Dockerfile sürüm varsayılanını yazar', /^ARG ELECTRON_VERSION=45\.7\.0$/m.test(guncel));
kontrol('güncelleme Dockerfile sha varsayılanını yazar', guncel.includes('ARG ELECTRON_SHA256=' + SHA));
let firlatan = null;
try { api.metniGuncelle('ELECTRON_SURUM_VARSAYILAN="45.6.1"\n', '45.7.0', SHA); } catch (e) { firlatan = e; }
kontrol('eksik öğede güncelleme REDDEDİLİR (yarım yazma yok)', !!firlatan, firlatan && firlatan.message);

// 5) Kaynak sözleşmesi: ürünle AYNI kanal (GitHub), npm tek başına karar vermez
kontrol('karar kaynağı GitHub releases/latest', api.GITHUB_LATEST.includes('api.github.com/repos/electron/electron/releases/latest'));
kontrol('nöbetçi GitHub sonucuyla karar veriyor', /githubSonSurum\(\)/.test(nobetciMetni) && /son = await githubSonSurum/.test(nobetciMetni));
kontrol('GitHub yoksa GÜNCEL denmiyor (npm<=sabit -> çıkış 2 yolu var)', /if \(!son\)/.test(nobetciMetni) && /return 2/.test(nobetciMetni) && /ölçülemedi/.test(nobetciMetni));
kontrol('güncelleme öncesi resmi sha doğrulanıyor', /resmiShaBul\(son\)/.test(nobetciMetni) && /SHASUMS256\.txt/.test(nobetciMetni));

// 6) Gerçek betikteki sabit çözümlenebilir ve Dockerfile varsayılanlarıyla uyumlu
const gercek = api.sabitSurumuBul(betikMetni);
kontrol('betikten sabit sürüm okunur', !!gercek && /^\d+\.\d+\.\d+$/.test(gercek.surum), JSON.stringify(gercek));
const dockerSurum = (/^ARG ELECTRON_VERSION=([^\s]+)$/m.exec(betikMetni) || [])[1];
const dockerSha = (/^ARG ELECTRON_SHA256=([^\s]+)$/m.exec(betikMetni) || [])[1];
const sabitSha = (/^ELECTRON_SHA256_VARSAYILAN="([^"]+)"/m.exec(betikMetni) || [])[1];
kontrol('Dockerfile sürüm varsayılanı sabitle AYNI', !!gercek && dockerSurum === gercek.surum, 'docker=' + dockerSurum + ' sabit=' + (gercek && gercek.surum));
kontrol('Dockerfile sha varsayılanı sabitle AYNI', dockerSha === sabitSha, 'docker=' + dockerSha + ' sabit=' + sabitSha);

console.log('');
console.log('SONUÇ: ' + gecen + '/' + (gecen + kalan));
if (kalan) { console.log('  ✘ ' + kalan + ' denetim başarısız'); process.exit(1); }
