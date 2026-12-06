#!/usr/bin/env node
// YANIT VERMEYEN PENCERE (unresponsive) KURTARMASI testi (v3.113).
//
// ÖLÇÜLEN BOŞLUK: `render-process-gone` (süreç öldü) ele alınıyordu ama
// `unresponsive` (süreç yaşıyor, arayüz dondu) hiç dinlenmiyordu — kullanıcı
// donmuş pencereye bakıp uygulamayı öldürüyordu.
//
// Bu test işlevi GERÇEK kaynaktan ayıklayıp SAHTE bir pencere (EventEmitter)
// üzerinde koşturur; zamanlayıcı gerçekten kurulur/kebeği temizlenir.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');

let gecen = 0, kalan = 0;
function kontrol(ad, kosul, ek) {
  if (kosul) { gecen += 1; console.log('  ✔ ' + ad); }
  else { kalan += 1; console.log('  ✘ ' + ad + (ek ? '  ' + ek : '')); }
}

console.log('=== YANITSIZ PENCERE KURTARMASI TESTİ ===');
const main = fs.readFileSync(path.join(__dirname, '..', 'app', 'main.js'), 'utf8');

function ayikla(ad) {
  const b = main.indexOf('function ' + ad + '(');
  if (b < 0) return null;
  let d = 0;
  for (let j = main.indexOf('{', b); j < main.length; j++) {
    if (main[j] === '{') d++;
    else if (main[j] === '}') { d--; if (d === 0) return main.slice(b, j + 1); }
  }
  return null;
}

if (!ayikla('pencere_yanit_izle')) {
  console.log('  ✘ pencere_yanit_izle bulunamadı — kurtarma kurulmamış');
  process.exit(1);
}
kontrol('app/main.js içinde pencere_yanit_izle var', true);
kontrol('ana pencereye bağlı', /pencere_yanit_izle\(pencere\)/.test(main));
kontrol('giriş penceresine bağlı', /pencere_yanit_izle\(giris_penceresi\)/.test(main));

// Sabitler: bekleme süresi kaynakta tanımlı ve gerçekçi (10-120 sn)
const bekleme = (main.match(/const YANITSIZ_BEKLEME_MS = (\d+);/) || [])[1];
kontrol('YANITSIZ_BEKLEME_MS tanımlı ve makul',
  !!bekleme && Number(bekleme) >= 10000 && Number(bekleme) <= 120000, 'değer: ' + bekleme);

// Sandbox: 40 ms beklemeyle hızlı ölçüm (davranış aynı, süre kısa)
const SANDBOX_BEKLEME = 40;
function sandbox() {
  const parcalar = [
    'const GORUNURLUK_EMNIYET_MS = 1;',
    'const YANITSIZ_BEKLEME_MS = ' + SANDBOX_BEKLEME + ';',
    'const COKME_KURTARMA_SINIRI = 3;',
    'const COKME_PENCERE_MS = 60000;',
    'const COKME_KAYITLARI = [];',
    ayikla('cokme_kurtarilabilir_mi'),
    ayikla('pencere_yanit_izle'),
    'return { pencere_yanit_izle, COKME_KAYITLARI, cokme_kurtarilabilir_mi };',
  ];
  const gunluk = [];
  const bildirimler = [];
  const gorunurluk = [];
  const api = new Function(
    'gl', 'dialog_yerine_bildirim', 'pencereyi_gorunur_yap',
    parcalar.join('\n'))(
    (m) => gunluk.push(String(m)),
    (a, b) => bildirimler.push(String(a) + ' | ' + String(b)),
    (w) => gorunurluk.push(w));
  return Object.assign(api, { gunluk, bildirimler, gorunurluk });
}

function sahtePencere() {
  const w = new EventEmitter();
  w.reloadSayisi = 0;
  w.isDestroyed = () => false;
  w.webContents = {
    isDestroyed: () => false,
    reload: () => { w.reloadSayisi += 1; },
  };
  return w;
}
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // 1) Donma bildirilir, süre dolarsa BİR kez yenilenir
  {
    const s = sandbox();
    const w = sahtePencere();
    s.pencere_yanit_izle(w);
    w.emit('unresponsive');
    kontrol('unresponsive günlüğe yazılıyor', s.gunluk.some((m) => /YANIT VERMİYOR/.test(m)),
      s.gunluk.join(' | '));
    kontrol('donma kullanıcıya bildiriliyor', s.bildirimler.length === 1, s.bildirimler.join(' | '));
    kontrol('bekleme sırasında HENÜZ yenileme yok', w.reloadSayisi === 0, String(w.reloadSayisi));
    await bekle(SANDBOX_BEKLEME * 4);
    kontrol('süre dolunca bir kez yenilendi', w.reloadSayisi === 1, String(w.reloadSayisi));
    kontrol('kurtarma bütçesine kaydedildi', s.COKME_KAYITLARI.length === 1);
    kontrol('pencere görünür yapıldı (sessiz kalmıyor)', s.gorunurluk.length === 1);
    // Kurtarma sonrası YENİDEN donma: bu YENİ bir olaydır, yeni tur başlar
    // (bütçe elverdiği sürece). Bekleme sırasında gelen mükerrer olay ise
    // ikinci bildirim üretmez — aşağıda ölçülüyor.
    w.emit('unresponsive');
    kontrol('kurtarma sonrası yeniden donma yeni bildirim üretir',
      s.bildirimler.length === 2, s.bildirimler.join(' | '));
    w.emit('unresponsive');   // aynı tur içinde mükerrer
    kontrol('aynı tur içinde mükerrer unresponsive ek bildirim ÜRETMEZ',
      s.bildirimler.length === 2, s.bildirimler.join(' | '));
    await bekle(SANDBOX_BEKLEME * 4);
    kontrol('ikinci tur da bir kez yenilendi', w.reloadSayisi === 2, String(w.reloadSayisi));
  }

  // 2) Pencere kendine gelirse yenileme İPTAL
  {
    const s = sandbox();
    const w = sahtePencere();
    s.pencere_yanit_izle(w);
    w.emit('unresponsive');
    await bekle(SANDBOX_BEKLEME / 2);
    w.emit('responsive');
    kontrol('responsive günlüğe yazılıyor', s.gunluk.some((m) => /responsive/.test(m)));
    await bekle(SANDBOX_BEKLEME * 4);
    kontrol('zamanında yanıt gelince yenileme YOK', w.reloadSayisi === 0, String(w.reloadSayisi));
    kontrol('yanıt gelince bütçe harcanmadı', s.COKME_KAYITLARI.length === 0);
    // responsive olayı zamanlayıcı yokken de çökmemeli
    let hata = null;
    try { w.emit('responsive'); } catch (e) { hata = e; }
    kontrol('zamanlayıcı yokken responsive çökmez', hata === null, hata && hata.message);
  }

  // 3) Döngü koruması: bütçe dolunca otomatik yenileme DURUR, kullanıcı bilgilendirilir
  {
    const s = sandbox();
    const w = sahtePencere();
    s.pencere_yanit_izle(w);
    for (let i = 0; i < 4; i++) {
      w.emit('unresponsive');
      await bekle(SANDBOX_BEKLEME * 4);
    }
    kontrol('bütçe dolunca yenileme DURDU (en çok 3)', w.reloadSayisi === 3, String(w.reloadSayisi));
    kontrol('sınır aşımı günlüğe yazıldı', s.gunluk.some((m) => /SINIRI aşıldı/.test(m)),
      s.gunluk.slice(-3).join(' | '));
    kontrol('kullanıcıya "yeniden başlat" önerisi gösterildi',
      s.bildirimler.some((b) => /Yenile/.test(b)), s.bildirimler.join(' | '));
  }

  // 4) Pencere kapanınca zamanlayıcı temizlenir (kapalı pencereye reload yok)
  {
    const s = sandbox();
    const w = sahtePencere();
    s.pencere_yanit_izle(w);
    w.emit('unresponsive');
    w.emit('closed');
    await bekle(SANDBOX_BEKLEME * 4);
    kontrol('kapanan pencereye yenileme YOK', w.reloadSayisi === 0, String(w.reloadSayisi));
  }

  // 5) Bozuk pencere nesnesi çökertmez (webContents yok, on yok)
  {
    const s = sandbox();
    let hata = null;
    try {
      s.pencere_yanit_izle(null);
      s.pencere_yanit_izle({});
      const w = new EventEmitter();          // webContents YOK
      s.pencere_yanit_izle(w);
      w.emit('unresponsive');
    } catch (e) { hata = e; }
    kontrol('eksik/bozuk pencere çökertmez', hata === null, hata && hata.message);
  }

  console.log('');
  console.log(gecen + '/' + (gecen + kalan) + ' geçti');
  if (kalan > 0) { console.log('SONUÇ: ' + kalan + ' HATA'); process.exit(1); }
  console.log('SONUÇ: YANITSIZ PENCERE KURTARMASI DOĞRU');
})();
