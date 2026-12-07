#!/usr/bin/env node
// ARKA UÇ (Wayland / X11) KARAR testleri (v3.117)
//
// ÖLÇÜLEN BOŞLUK: eski varsayılan, Wayland oturumlarında bile XWayland'i
// (X11) zorluyordu; gerekçe "KDE'de pencere açılmadan süreç kapanıyor"
// gözlemiydi (güncel olmayan Electron sürümünden).
//
// ÖLÇÜM (bu makine, KDE+Wayland, Electron 45.6.1):
//   A) Probe XWayland: 12,3 sn yaşadı, pencere açıldı.
//   B) Probe yerel Wayland: 12,3 sn yaşadı, pencere açıldı (X11 ağacında
//      YOK → gerçek Wayland yüzeyi), çekmece SNI'a kayıt oldu.
//   C) Gerçek uygulama yerel Wayland: 30+ sn yaşadı, çökme yok.
//   D) --selftest: yerel Wayland 152/152, XWayland 152/152.
// Eski gözlem YENİDEN ÜRETİLEMİYOR → varsayılan yerel Wayland.
//
// Bu test, karar fonksiyonlarını GERÇEK kaynaktan ayırıp MATRIKSI ölçer
// (saf fonksiyon — ağ/oturum yok, saniyeler içinde koşar):
//   arka_uc_karari({waylandIsteniyor, xwaylandZorlandi, xSunucusuVar,
//                   waylandOturumu}) → 'wayland' | 'x11' | 'varsayilan'
//   dusus_gerekli_mi(arkaUc, birKezGorundu, dususDenendi) → bool
// Ayrıca kaynak sözleşmesini ölçer: karar gerçekten ozone anahtarına bağlı
// mı, kaçış anahtarı belgeli mi, nöbetçi normal açılışta mı kurulu?
'use strict';
const ky = require('./kaynak-yardimci.js');

let gecen = 0, kalan = 0;
function kontrol(ad, kosul, ek) {
  if (kosul) { gecen += 1; console.log('  ✔ ' + ad); }
  else { kalan += 1; console.log('  ✘ ' + ad + (ek ? '  ' + ek : '')); }
}

const kaynak = ky.hepsi();
const fnKarar = ky.islev('arka_uc_karari', 'app/main.js');
const fnDusus = ky.islev('dusus_gerekli_mi', 'app/main.js');
if (!fnKarar || !fnDusus) {
  console.log('  ✘ kaynaktan arka_uc_karari/dusus_gerekli_mi ayıklanamadı');
  console.log('SONUÇ: 1 HATA');
  process.exit(1);
}
kontrol('kaynaktan arka_uc_karari ve dusus_gerekli_mi ayıklanabiliyor', true);

const karar = new Function(fnKarar + '; return arka_uc_karari;')();
const dusus = new Function(fnDusus + '; return dusus_gerekli_mi;')();
const uc = (o) => karar(o).arkaUc;

console.log('1) Arka uç karar matrisi');
{
  kontrol('Wayland oturumu (X sunucusu da var) → wayland (YENİ varsayılan)',
    uc({ waylandIsteniyor: false, xwaylandZorlandi: false, xSunucusuVar: true, waylandOturumu: true }) === 'wayland');
  kontrol('Wayland oturumu (X yok) → wayland',
    uc({ waylandIsteniyor: false, xwaylandZorlandi: false, xSunucusuVar: false, waylandOturumu: true }) === 'wayland');
  kontrol('X sunucusu yalnız → x11',
    uc({ waylandIsteniyor: false, xwaylandZorlandi: false, xSunucusuVar: true, waylandOturumu: false }) === 'x11');
  kontrol('ne X ne Wayland → varsayılan (Electron karar verir)',
    uc({ waylandIsteniyor: false, xwaylandZorlandi: false, xSunucusuVar: false, waylandOturumu: false }) === 'varsayilan');
  kontrol('ARENA_WAYLAND=1 → wayland (zorla)',
    uc({ waylandIsteniyor: true, xwaylandZorlandi: false, xSunucusuVar: true, waylandOturumu: false }) === 'wayland');
  kontrol('ARENA_XWAYLAND=1 → x11 (kaçış, Wayland oturumunda bile)',
    uc({ waylandIsteniyor: false, xwaylandZorlandi: true, xSunucusuVar: true, waylandOturumu: true }) === 'x11');
  kontrol('ARENA_XWAYLAND=1, ARENA_WAYLAND=1\'i ezer (kaçış en üstte)',
    uc({ waylandIsteniyor: true, xwaylandZorlandi: true, xSunucusuVar: true, waylandOturumu: true }) === 'x11');
  kontrol('her karar neden taşıyor (sessiz sınıflandırma yok)',
    typeof karar({ waylandOturumu: true }).neden === 'string' && karar({ waylandOturumu: true }).neden.length > 0);
}

console.log('2) Düşüş kararı (asılma sınıfı)');
{
  kontrol('wayland + hiç görülmedi + denenmedi → DÜŞ',
    dusus('wayland', false, false) === true);
  kontrol('wayland + göründü (kullanıcı gizledi) → DÜŞME (yanlış tetikleme yok)',
    dusus('wayland', true, false) === false);
  kontrol('wayland + zaten düşülecek → DÜŞME (döngü yok)',
    dusus('wayland', false, true) === false);
  kontrol('x11 + hiç görülmedi → DÜŞME (zaten x11)',
    dusus('x11', false, false) === false);
  kontrol('varsayılan + hiç görülmedi → DÜŞME',
    dusus('varsayilan', false, false) === false);
}

console.log('3) Kaynak sözleşmesi: karar gerçekten bağlı mı?');
{
  kontrol('ozone anahtarı ARKA_UC kararından besleniyor',
    /appendSwitch\('ozone-platform', 'wayland'\)/.test(kaynak) &&
    uc({ waylandOturumu: true, xSunucusuVar: true }) === 'wayland');
  kontrol('ozone anahtarı tek noktadan kuruluyor (iki setTimeout yok)',
    (kaynak.match(/appendSwitch\('ozone-platform'/g) || []).length === 2);
  kontrol('kaçış anahtarı ARENA_XWAYLAND kaynakta okunuyor',
    /process\.env\.ARENA_XWAYLAND/.test(kaynak));
  kontrol('nöbetçi pencere oluşturma sonrasında kuruluyor',
    /pencere_yanit_izle\(pencere\);\s*\n\s*arka_uc_nobetci_kur\(\);/.test(kaynak));
  kontrol('nöbetçi gösterim olayında iptal ediyor (görünce)',
    /pencere\.once\('show', \(\) => \{ arka_uc_gozlendi = true; \}\)/.test(kaynak));
  // ÖLÇÜLEN YANLIŞ POZİTİF (v3.117 ilk derlemesi): pencere görünürdü ama 'show'
  // olayı kaçtı → yanlış düşüş. Karar ateşlenirken görünürlük yeniden ölçülür.
  kontrol('karar anında görünürlük yeniden ölçülüyor (olay tek başına yetmez)',
    /if \(pencere && !pencere\.isDestroyed\(\) && pencere\.isVisible\(\)\) arka_uc_gozlendi = true;[\s\S]{0,200}dusus_gerekli_mi/.test(kaynak));
  kontrol('görünürlük yoklamayla da izleniyor (1 sn aralık)',
    /setInterval\(\(\) => \{[\s\S]{0,300}pencere\.isVisible\(\)/.test(kaynak));
  kontrol('nöbetçi yalnız normal açılışta (selftest/tanı hariç)',
    /SELFTEST \|\| TANI \|\| TANI_MENU \|\| TANI_AKIS \|\| TANI_GIRIS \|\| TANI_PENCERE/.test(kaynak));
  kontrol('düşüş yeni_sureci_baslat kullanıyor (yeniden başlatma kalıbı)',
    /yeni_sureci_baslat\(hedef, ''\)/.test(kaynak));
  kontrol('düşüş ARENA_XWAYLAND kuruluyor (çocuk süreç x11 kullanır)',
    /process\.env\.ARENA_XWAYLAND = '1'/.test(kaynak));
  kontrol('--tani arka ucu merkezi kararı gösteriyor',
    /Pencere arka ucu.*ARKA_UC\.arkaUc/.test(kaynak));
}

console.log('');
console.log(gecen + '/' + (gecen + kalan) + ' geçti');
if (kalan > 0) { console.log('SONUÇ: ' + kalan + ' HATA'); process.exit(1); }
console.log('SONUÇ: ARKA UÇ KARARI DOĞRU ÖLÇÜLÜYOR');
