#!/usr/bin/env node
// =============================================================================
//  "GÜNCELLEME VAR" BİLDİRİMİ testi (v3.121)
//
//  ÖLÇÜLEN BOŞLUK (kullanıcı gözlemi, v3.120): "diğer uygulamalarda çalışırken
//  sadece bir güncelleme var uyarısı veriyor; tıklayınca sessizce güncelliyor,
//  sonra pencere kısa süreliğine kapanıp açılıyor".
//  Bizde: masaüstünde "güncelleme var" uyarısı YOK; bildirim yalnız kurulum
//  BİTTİKTEN SONRA çıkıyordu ve tıklama pencere geometrisini korumadan
//  yeniden başlatıyordu (guncelleme_yeniden_baslat).
//
//  Bu test iki şeyi ölçer (ağ/Electron gerekmez):
//    1) Saf karar işlevleri (app/guncelleme-cekirdek.js):
//       bildirim anahtarı, bildirim tekrarı (spam), tekrar kurulum koruması,
//       tıklama kararı.
//    2) Kaynak sözleşmesi (app/main.js): bildirim TIKLANABİLİR, tıklama
//       guncelleme_simdi() → devir_hemen_yap() → devir_yap() yolunu izler
//       (geometri + .bak geri dönüş korumalı), üç kanal da bildirir,
//       periyodik denetim vardır, aynı sürüm iki kez kurulmaz.
// =============================================================================
'use strict';
const ky = require('./kaynak-yardimci.js');

let gecen = 0, kalan = 0;
function kontrol(ad, kosul, ek) {
  if (kosul) { gecen += 1; console.log('  ✔ ' + ad); }
  else { kalan += 1; console.log('  ✘ ' + ad + (ek ? '  — ' + ek : '')); }
}

const cekirdek = 'app/guncelleme-cekirdek.js';
const main = ky.kaynaklar('app/main.js').map((k) => k.src).join('\n');

const fAnahtar = ky.islev('guncelleme_bildirim_anahtari', cekirdek);
const fGerekiyor = ky.islev('guncelleme_bildirim_gerekiyor', cekirdek);
const fTekrar = ky.islev('guncelleme_tekrar_kurulum_gerekli', cekirdek);
const fKarar = ky.islev('guncelleme_tiklama_karari', cekirdek);
const fDongu = ky.islev('guncelleme_dongusu_var', cekirdek);
if (!fAnahtar || !fGerekiyor || !fTekrar || !fKarar || !fDongu) {
  console.log('  ✘ kaynaktan saf karar işlevleri ayıklanamadı');
  console.log('SONUÇ: 1 HATA');
  process.exit(1);
}
const anahtar = new Function(fAnahtar + '; return guncelleme_bildirim_anahtari;')();
const gerekiyor = new Function(fGerekiyor + '; return guncelleme_bildirim_gerekiyor;')();
const tekrar = new Function(fTekrar + '; return guncelleme_tekrar_kurulum_gerekli;')();
const karar = new Function(fKarar + '; return guncelleme_tiklama_karari;')();
const dongu = new Function(fDongu + '; return guncelleme_dongusu_var;')();

console.log('1) Saf karar işlevleri');
kontrol('bildirim anahtarı kanal+sürüm', anahtar('uygulama', '3.121.0') === 'uygulama:3.121.0', anahtar('uygulama', '3.121.0'));
kontrol('farklı kanal → farklı anahtar', anahtar('electron', '45.7.0') !== anahtar('uygulama', '45.7.0'));
kontrol('boş kanal/sürüm çökmmez', anahtar(null, null) === ':');
kontrol('ilk bildirim gerekir', gerekiyor(new Set(), 'uygulama:3.121.0') === true);
kontrol('aynı sürüm için ikinci bildirim GEREKMEZ', gerekiyor(new Set(['uygulama:3.121.0']), 'uygulama:3.121.0') === false);
kontrol('dizi koleksiyonu da çalışır', gerekiyor(['a:1'], 'a:1') === false && gerekiyor(['a:1'], 'a:2') === true);
kontrol('kurulmamış → kurulum gerekli', tekrar(null, '3.121.0') === true);
kontrol('kurulmuş AYNI sürüm → tekrar kurulum GEREKMEZ', tekrar('3.121.0', '3.121.0') === false);
kontrol('kurulmuş FARKLI sürüm → kurulum gerekli', tekrar('3.121.0', '3.122.0') === true);
kontrol('tıklama: devir bekliyor → devir', karar(true, false) === 'devir');
kontrol('tıklama: kurulum gerekli → kur', karar(false, true) === 'kur');
kontrol('tıklama: hiçbir şey yok → yok', karar(false, false) === 'yok');

console.log('2) Yeniden başlatma döngüsü koruması (ölçülen hata)');
kontrol('döngü yok: işaret yok', dongu(null, '3.121.0', '3.122.0') === false);
kontrol('döngü yok: paket daha önce kurulmamış', dongu('3.120.0', '3.121.0', '3.122.0') === false);
kontrol('döngü YOK: paket kurulmuş ve çalışan sürüm pakete eşit', dongu('3.122.0', '3.122.0', '3.122.0') === false);
kontrol('döngü VAR: paket kurulmuş ama çalışan sürüm farklı', dongu('3.122.0', '3.121.0', '3.122.0') === true);
kontrol('koruma kurulum yolunda kullanılıyor', /guncelleme_dongusu_var\(/.test(main));
kontrol('koruma kurulumdan ÖNCE uygulanıyor', main.indexOf('guncelleme_dongusu_var(') < main.indexOf('guncelleme_atomik_yerlestir('));
kontrol('kurulum işareti yazılıyor', /guncelleme_kurulum_isareti_yaz\(b\.surum\)/.test(main));
kontrol('işaret dosyası durum dizininde', /guncelleme-kuruldu\.json/.test(main));

console.log('3) Kaynak sözleşmesi — tıklanabilir bildirim');
kontrol('guncelleme_bildirimi_goster tanımlı', /function guncelleme_bildirimi_goster\s*\(/.test(main));
kontrol('bildirim başlığı "Güncelleme var: sürüm"',
  /'Güncelleme var: sürüm '\s*\+\s*surum/.test(main));
kontrol('bildirim tıklanabilir (bildirim_tiklanabilir kullanılıyor)',
  /function guncelleme_bildirimi_goster[\s\S]{0,600}bildirim_tiklanabilir\(/.test(main));
kontrol('tıklama → guncelleme_simdi (menü/elle yolunda DEĞİL)',
  /guncelleme_bildirimi_goster\([^)]*?,\s*'uygulama',\s*\(\)\s*=>\s*\{\s*guncelleme_simdi\('uygulama'\)/.test(main));
kontrol('Electron kanalı da tıklanabilir bildirim kullanıyor',
  /guncelleme_bildirimi_goster\(k\.surum,\s*'electron',\s*\(\)\s*=>\s*\{\s*guncelleme_simdi\('electron'\)/.test(main));

console.log('3) Tıklama → hemen devir (pencere kapanıp geometriyle açılır)');
kontrol('guncelleme_simdi tanımlı', /async function guncelleme_simdi\s*\(/.test(main));
kontrol('guncelleme_simdi → devir_hemen_yap', /function guncelleme_simdi[\s\S]{0,2500}devir_hemen_yap\(/.test(main));
kontrol('devir_hemen_yap → devir_yap (geometri + .bak geri dönüş yolu)',
  /function devir_hemen_yap[\s\S]{0,800}devir_yap\(\)/.test(main));
kontrol('devir_hemen_yap boşta bekleme yapmaz',
  /HEMEN devir[\s\S]{0,120}boşta bekleme yok/.test(main));
kontrol('devir_hemen_yap bekleyen devir yoksa yapmaz',
  /function devir_hemen_yap[\s\S]{0,400}!DEVIR_BEKLIYOR/.test(main));
kontrol('tıklama ESKİ yolu (geometri kaybolan) kullanmıyor',
  !/function guncelleme_simdi[\s\S]{0,2500}guncelleme_yeniden_baslat\(/.test(main));
kontrol('devir_yap pencere durumunu yazıyor (geometri korunur)',
  /function devir_yap[\s\S]{0,2000}devir_pencere_durumu_yaz\(\)/.test(main));
kontrol('tıklama kararı saf işlevden geliyor',
  /guncelleme_tiklama_karari\(/.test(main));

console.log('4) Kurulum koruması + periyodik denetim');
kontrol('tekrar kurulum koruması kurulumda kullanılıyor',
  /guncelleme_tekrar_kurulum_gerekli\(GUNCELLEME_KURULDU_SURUM,\s*b\.surum\)/.test(main));
kontrol('kurulan sürüm kaydediliyor', /GUNCELLEME_KURULDU_SURUM = b\.surum/.test(main));
kontrol('periyodik denetim tanımlı (30 dk)', /GUNCELLEME_DENETIM_ARALIG_MS = 30 \* 60 \* 1000/.test(main));
kontrol('periyodik denetim kuruluyor (setInterval)',
  /setInterval\(\(\)\s*=>\s*\{[\s\S]{0,300}guncelleme_denetle\(false\)/.test(main));
kontrol('denetim aralığı sabiti kullanılıyor',
  /GUNCELLEME_DENETIM_ARALIG_MS\s*\)\s*;/.test(main));

console.log('5) Sıralama: uyarı kurulumdan ÖNCE çıkar');
{
  const yerel = main.indexOf("GUNCELLEME_DURUM.bulunan = { surum: k.manifest.surum");
  const bildirim = main.indexOf("guncelleme_bildirimi_goster(k.manifest.surum, 'uygulama'", yerel);
  const kurulum = main.indexOf('guncelleme_bildir_ve_sor(elle)', yerel);
  kontrol('yerel klasör kanalında bildirim kurulumdan önce',
    yerel > 0 && bildirim > yerel && kurulum > bildirim, 'yerel=' + yerel + ' bildirim=' + bildirim + ' kurulum=' + kurulum);
  const ayna = main.indexOf("GUNCELLEME_DURUM.bulunan = { surum: ayna.manifest.surum");
  const aynaBildirim = main.indexOf("guncelleme_bildirimi_goster(ayna.manifest.surum, 'uygulama'", ayna);
  const aynaKurulum = main.indexOf('guncelleme_bildir_ve_sor(elle)', ayna);
  kontrol('Drive aynası kanalında bildirim kurulumdan önce',
    ayna > 0 && aynaBildirim > ayna && aynaKurulum > aynaBildirim);
}

console.log('6) Çift bildirim yok (eski "Güncelleme kuruldu" bildirimi kaldırıldı)');
kontrol('eski "Güncelleme kuruldu" bildirimi artık TIKLANABİLİR değil',
  !/bildirim_tiklanabilir\(\s*'Güncelleme kuruldu'/.test(main));
kontrol('yedek mesaj hâlâ var (bildirim desteklenmezse)',
  /dialog_yerine_bildirim\(\s*'Güncelleme kuruldu'/.test(main));

console.log('');
console.log('SONUÇ: ' + gecen + '/' + (gecen + kalan));
if (kalan > 0) { console.log('  ✘ ' + kalan + ' denetim başarısız'); process.exit(1); }
console.log('SONUÇ: GÜNCELLEME VAR BİLDİRİMİ DOĞRU ÖLÇÜLÜYOR');
