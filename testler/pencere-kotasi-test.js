#!/usr/bin/env node
// PENCERE KOTASI DAVRANIŞ testleri (v3.113).
//
// ÖLÇÜLEN BOŞLUK: v3.35'te "pencere sayısı kontrolden çıkıyor" hatası düzeltildi
// (kota + hız sınırı) ama ölçüm yalnızca existence-check'e düşüyordu —
// gerçekten yeni pencere açılıyor mu, kota doluysa aynı pencereye düşüp
// düşmediği, hız sınırının gerçekten çürüdüğü hiç doğrulanmıyordu.
//
// Bu test işlevleri GERÇEK kaynaktan ayırır (app/main.js) ve sahte bir
// BrowserWindow üzerinde koşturur; ölçülen davranış da budur.
'use strict';
const path = require('node:path');
const ky = require('./kaynak-yardimci.js');

let gecen = 0, kalan = 0;
function kontrol(ad, kosul, ek) {
  if (kosul) { gecen += 1; console.log('  ✔ ' + ad); }
  else { kalan += 1; console.log('  ✘ ' + ad + (ek ? '  ' + ek : '')); }
}

for (const a of ['pencere_kotasi_dolu', 'ayni_pencerede_ac', 'yeni_pencere_ac']) {
  if (!ky.islev(a, 'app/main.js')) {
    console.log('  ✘ kaynaktan işlev bulunamadı: ' + a);
    process.exit(1);
  }
}
kontrol('kaynaktan pencere kotası işlevleri ayıklanabiliyor', true);

// ---- Sandbox -----------------------------------------------------------------
function sandbox() {
  const kayitlar = { yonlendirme: [], pencereler: [] };

  function sahtePencere() {
    const w = {
      gosterildi: false, odaklandi: false, yikildi: false,
      closeHandlers: [],
      show() { w.gosterildi = true; },
      focus() { w.odaklandi = true; },
      isVisible: () => w.gosterildi,
      isDestroyed: () => w.yikildi,
      loadURL(url) { kayitlar.yonlendirme.push(String(url)); return Promise.resolve(); },
      setMenuBarVisibility() {},
      setMenu() {},
      on(ev, fn) { if (ev === 'closed') w.closeHandlers.push(fn); },
      close() { w.yikildi = true; w.closeHandlers.forEach((f) => f()); },
    };
    w.webContents = {
      setUserAgent() {},
      on() {},
      setWindowOpenHandler() {},
      isDestroyed: () => w.isDestroyed(),
      reload() {},
    };
    return w;
  }

  const BrowserWindow = function () {
    const w = sahtePencere();
    kayitlar.pencereler.push(w);
    return w;
  };

  const parcalar = [
    ky.sabit('PENCERE_LIMIT', 'app/main.js'),
    ky.sabit('PENCERE_HIZ_LIMIT', 'app/main.js'),
    ky.sabit('PENCERE_HIZ_MS', 'app/main.js'),
    'const KIMLIKSIZ = false;',
    "const TARAYICI_UA = 'test-ua';",
    'let pencere_acma_zamanlari = [];',
    'let alt_pencereler = new Set();',
    'let pencere = null;',
    ky.islev('ayni_pencerede_ac', 'app/main.js'),
    ky.islev('pencere_kotasi_dolu', 'app/main.js'),
    ky.islev('yeni_pencere_ac', 'app/main.js'),
    'return {',
    '  ayni_pencerede_ac, pencere_kotasi_dolu, yeni_pencere_ac,',
    '  mk: () => mk(),',
    '  get alt_pencereler() { return alt_pencereler; },',
    '  get pencere_acma_zamanlari() { return pencere_acma_zamanlari; },',
    '  setPencere(w) { pencere = w; },',
    '};',
  ];

  const gl = () => {};
  const mk = () => sahtePencere();
  const api = new Function(
    'BrowserWindow', 'gl', 'gorunurluk_emniyeti_kur', 'uygulama_menusu',
    'guvenli_adres_mi', 'giris_adresi_mi', 'kullanici_girise_tikladi',
    'giris_penceresi_ac', 'path', '__dirname',
    'kayitlar', 'mk',
    parcalar.join('\n'))(
    BrowserWindow, gl,
    () => {}, () => ({}), () => true, () => false, () => false, () => {},
    path, '/tmp', kayitlar, mk);

  // Girdi sırası: fonksiyonlar yeni_pencere_ac'da ham `path`/`__dirname` kullanır.
  return Object.assign(api, { kayitlar });
}

// ---- Senaryo 1: yaşayan pencere sayısı pencere kotası ------------------------
{
  const s = sandbox();
  s.setPencere(null);
  for (let i = 0; i < 6; i++) s.alt_pencereler.add(s.mk());
  kontrol('6 yaşayan pencere → kota DOLU', s.pencere_kotasi_dolu() === true);

  // yıkılmış SAYILMAZ: 2 yıkılmış + 4 yaşayan = 6 kayıt ama 4 yaşayan
  s.alt_pencereler.clear();
  const yikilan = [s.mk(), s.mk()];
  yikilan.forEach((w) => w.close());
  s.alt_pencereler.add(yikilan[0]); s.alt_pencereler.add(yikilan[1]);
  for (let i = 0; i < 4; i++) s.alt_pencereler.add(s.mk());
  kontrol('yıkılmış 2 + yaşayan 4 → kota BOŞ', s.pencere_kotasi_dolu() === false);

  // 6 yaşayan (yıkık saymadan) → dolu
  s.alt_pencereler.clear();
  for (let i = 0; i < 6; i++) s.alt_pencereler.add(s.mk());
  kontrol('6 yaşayan (yıkık saymadan) → kota DOLU', s.pencere_kotasi_dolu() === true);
}

// ---- Senaryo 2: hız sınırı ---------------------------------------------------
{
  const s = sandbox();
  s.setPencere(null);
  s.alt_pencereler.clear();
  s.pencere_acma_zamanlari.length = 0;
  const simdi = Date.now();
  s.pencere_acma_zamanlari.push(simdi, simdi - 100, simdi - 200, simdi - 300);
  kontrol('10 sn içinde 4 açma → hız sınırı DOLU', s.pencere_kotasi_dolu() === true);

  // 5 ayrı pencere, her biri kendi hız kaydıyla — kota 6 altında, hız sınırı 4
  s.pencere_acma_zamanlari.length = 0;
  s.pencere_acma_zamanlari.push(simdi - 11000, simdi - 12000, simdi - 11001, simdi - 9999);
  kontrol('çürümüş kayıtlar hız sınırında SAYILMAZ → kota BOŞ', s.pencere_kotasi_dolu() === false);
}

// ---- Senaryo 3: kota DOLU → YENİ pencere OLUŞTURULMAZ -----------------------
{
  const s = sandbox();
  s.setPencere(null);
  const pencerelerOnce = s.kayitlar.pencereler.length;
  const acilan = s.yeni_pencere_ac('https://arena.ai/yeni');
  kontrol('kota açıkken yeni pencere oluşturuluyor', s.kayitlar.pencereler.length === pencerelerOnce + 1);

  // Artık dolu: 6 yaşayan alt pencereye geç (geri kalan eski alt pencere
  // yıkık sayılmaz — pencereler arasında aynı işlev)
  s.alt_pencereler.clear();
  for (let i = 0; i < 6; i++) s.alt_pencereler.add(s.mk());

  const ikinci = s.yeni_pencere_ac('https://arena.ai/baska');
  kontrol('kota DOLU → YENİ BİR pencere daha YARATILMADI', s.kayitlar.pencereler.length === pencerelerOnce + 1);
  kontrol('kota DOLU → adres mevcut pencerede açıldı',
    s.kayitlar.yonlendirme.some((u) => u === 'https://arena.ai/baska'));
  kontrol('kota DOLU → var olan pencere geri döndü (null değil)', ikinci != null);
}

// ---- Senaryo 4: hız sınırı DOLU → yeni pencere açılmaz -----------------------
{
  const s = sandbox();
  s.setPencere(null);
  s.alt_pencereler.clear();
  s.pencere_acma_zamanlari.length = 0;
  const pencerelerOnce = s.kayitlar.pencereler.length;
  const anaPencere = s.mk();
  s.setPencere(anaPencere);
  const simdi = Date.now();
  s.pencere_acma_zamanlari.push(simdi, simdi - 100, simdi - 200, simdi - 300);
  s.yeni_pencere_ac('https://arena.ai/y');
  kontrol('hız sınırı doluyken YENİ pencere açılmadı', s.kayitlar.pencereler.length === pencerelerOnce);
  kontrol('hız sınırı doluyken ana pencerede açıldı',
    s.kayitlar.yonlendirme.some((u) => u === 'https://arena.ai/y'));
}

// ---- Senaryo 5: yeni pencere alt_pencereler setine eklenir -------------------
{
  const s = sandbox();
  s.setPencere(null);
  const acilan = s.yeni_pencere_ac('https://arena.ai/o');
  kontrol('yeni pencere alt_pencereler setinde', s.alt_pencereler.has(acilan));
  kontrol('açma kaydı pencere_acma_zamanlarına eklendi', s.pencere_acma_zamanlari.length === 1);
  // Pencere kapanınca setten çıkarılır (zamanlayıcıyla yeniden açma yolu)
  acilan.close();
  kontrol('kapanan pencere alt_pencereler setinden çıkarılır', !s.alt_pencereler.has(acilan));
}

// ---- Senaryo 6: pencere kapanınca hız kaydı eski temizliği de sade -----------
{
  const s = sandbox();
  s.setPencere(null);
  s.pencere_acma_zamanlari.length = 0;
  const simdi = Date.now();
  s.pencere_acma_zamanlari.push(simdi - 11000);
  s.yeni_pencere_ac('https://arena.ai/z');
  // eski kayıt çürümüş ama boş olan set → yeni kayıt eklendi
  kontrol('yeni açma eski (çürümüş) kayıtları hız sınırında aday yapmaz',
    s.pencere_acma_zamanlari.length === 1);
}

console.log('');
console.log(gecen + '/' + (gecen + kalan) + ' geçti');
if (kalan > 0) { console.log('SONUÇ: ' + kalan + ' HATA'); process.exit(1); }
console.log('SONUÇ: PENCERE KOTASI DAVRANIŞI DOĞRU');
