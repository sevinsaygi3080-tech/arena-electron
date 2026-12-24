#!/usr/bin/env node
// TEK DİSK KOTASI / RETENTION POLİTİKASI testi (v3.113).
//
// ÖLÇÜLEN EKSİK: günlük, eski Electron sürümleri, bayat .part ve Chromium
// önbellekleri AYRI AYRI kurallarla sınırlanıyordu; tek bir politika nesnesi
// ve kullanıcıya gösterilebilir bir kullanım raporu yoktu.
//
// Bu test İŞLEVLERİ GERÇEK dizinlerle koşturur (sahte kullanıcı kökü) ve
// ölçüm yapamazsa YEŞİL VERMEZ: fonksiyon bulunamazsa / politika okunamazsa
// hata verir.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let gecen = 0, kalan = 0;
function kontrol(ad, kosul, ek) {
  if (kosul) { gecen += 1; console.log('  ✔ ' + ad); }
  else { kalan += 1; console.log('  ✘ ' + ad + (ek ? '  ' + ek : '')); }
}

console.log('=== DİSK KOTASI / RETENTION POLİTİKASI TESTİ ===');

const main = fs.readFileSync(path.join(__dirname, '..', 'app', 'main.js'), 'utf8');

// Fonksiyonu gerçek kaynaktan süslü parantez dengesiyle ayıkla.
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
// Politika nesnesini de kaynaktan al (kopyalamıyoruz: tek kaynak gerçekten o).
const politikaBas = main.indexOf('const DISK_POLITIKASI = {');
if (politikaBas < 0) {
  console.log('  ✘ DISK_POLITIKASI bulunamadı — politika tek kaynak değil');
  process.exit(1);
}
let pd = 0, politikaSon = -1;
for (let j = main.indexOf('{', politikaBas); j < main.length; j++) {
  if (main[j] === '{') pd++;
  else if (main[j] === '}') { pd--; if (pd === 0) { politikaSon = j + 1; break; } }
}
const politikaKaynak = main.slice(politikaBas, politikaSon);
if (politikaSon < 0) {
  console.log('  ✘ DISK_POLITIKASI kapanışı bulunamadı');
  process.exit(1);
}

const T = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-disk-'));
const USER_DATA = path.join(T, 'userdata');
const GUNC = path.join(T, 'guncelleme');
const STATE = path.join(T, 'state');
fs.mkdirSync(USER_DATA, { recursive: true });
fs.mkdirSync(GUNC, { recursive: true });
fs.mkdirSync(STATE, { recursive: true });
process.env.ARENA_GUNCELLEME_KLASORU = GUNC;
process.env.XDG_STATE_HOME = STATE;

// app/surum.js: electron_eski_surumleri_temizle sürümleri surum_karsilastir
// ile sıralar. Bu bağımlılık verilmezse işlev KENDİ try/catch'i içinde sessizce
// düşer (ölçüldü: 45.0.0 silinmiyordu ve hata listesi boş görünüyordu).
const surumSrc = fs.readFileSync(path.join(__dirname, '..', 'app', 'surum.js'), 'utf8');
function ayiklaSurum(ad) {
  const b = surumSrc.indexOf('function ' + ad + '(');
  if (b < 0) throw new Error('app/surum.js içinde yok: ' + ad);
  let d = 0;
  for (let j = surumSrc.indexOf('{', b); j < surumSrc.length; j++) {
    if (surumSrc[j] === '{') d++;
    else if (surumSrc[j] === '}') { d--; if (d === 0) return surumSrc.slice(b, j + 1); }
  }
  throw new Error('kapanış yok: ' + ad);
}

const parcalar = [
  politikaKaynak,
  ayiklaSurum('surum_coz'),
  ayiklaSurum('on_karsilastir'),
  ayiklaSurum('surum_karsilastir'),
  'let GUNLUK_YOL = null;',      // main.js'te modül düzeyinde tanımlı
  ayikla('gunluk_dosyasi'),
  ayikla('guncelleme_klasoru'),
  ayikla('electron_calisma_koku'),
  ayikla('diski_tart'),
  ayikla('onbellek_klasorleri'),
  ayikla('disk_kullanim_raporu'),
  ayikla('onbellek_kotasini_uygula'),
  ayikla('guncelleme_bayak_artik_temizle'),
  ayikla('guncelleme_eski_manifesti_sil'),
  ayikla('guncelleme_bayat_kaynak_temizle'),
  "function guncelleme_kaynagi_oku() { return { durum: 'yok', neden: 'test' }; }",
  "function guncelleme_karari() { return { durum: 'ayni' }; }",
  ayikla('electron_eski_surumleri_temizle'),
  ayikla('disk_kullanimini_goster'),
  ayikla('disk_temizligi_calistir'),
  ayikla('disk_temizle_ve_bildir'),
  'const MB = 1024 * 1024;',
  ayikla('mb') || '',
  'return { DISK_POLITIKASI, diski_tart, onbellek_klasorleri, disk_kullanim_raporu, onbellek_kotasini_uygula, mb, MB,' +
  ' disk_kullanimini_goster, disk_temizligi_calistir, disk_temizle_ve_bildir };',
].filter(Boolean);

const glMesajlari = [];
let api;
try {
  api = new Function('fs', 'path', 'os', 'app', 'gl', parcalar.join('\n'))(
    fs, path, os, { getPath: () => USER_DATA, getVersion: () => '3.137.1' }, (m) => glMesajlari.push(String(m)));
} catch (e) {
  console.log('  ✘ işlevler ayıklanamadı: ' + ((e && e.message) || e));
  process.exit(1);
}

// ---- 1) Politika tek kaynak ve makul ----
console.log('1) Politika tek kaynak');
{
  const P = api.DISK_POLITIKASI;
  kontrol('DISK_POLITIKASI okunuyor', !!P);
  kontrol('günlük sınırı = 1 MB', P.gunlukAzamiBayt === 1024 * 1024, String(P.gunlukAzamiBayt));
  kontrol('bayat .part eşiği = 2 saat', P.bayatArtikMs === 2 * 3600 * 1000, String(P.bayatArtikMs));
  kontrol('eski sürüm koruması = 7 gün',
    P.eskiSurumKorumaMs === 7 * 24 * 3600 * 1000, String(P.eskiSurumKorumaMs));
  kontrol('önbellek kotası tanımlı ve > 0', P.onbellekAzamiBayt > 0);

  // Tek kaynak gerçekten kullanılıyor mu? (sabit sayılar kopyalanmamış olmalı)
  kontrol('GUNLUK_AZAMI_BAYT politikadan türetiliyor',
    /const GUNLUK_AZAMI_BAYT = DISK_POLITIKASI\.gunlukAzamiBayt;/.test(main));
  kontrol('.part eşiği politikadan okunuyor',
    /const enEskiMs = DISK_POLITIKASI\.bayatArtikMs;/.test(main));
  kontrol('eski sürüm eşiği politikadan okunuyor',
    /if \(yas < DISK_POLITIKASI\.eskiSurumKorumaMs\)/.test(main));
  kontrol('20 sn temizlik zamanlayıcısı önbellek kotasını uyguluyor',
    /try \{ onbellek_kotasini_uygula\(\); \} catch \{ \}/.test(main));
  kontrol('destek bilgisi disk raporunu içeriyor',
    /disk: ' \+ disk_kullanim_raporu\(\)\.metin/.test(main));
}

// ---- 2) diski_tart gerçek boyutları topluyor ----
console.log('2) Ölçüm (diski_tart)');
{
  const d = path.join(T, 'olcum');
  fs.mkdirSync(path.join(d, 'alt', 'derin'), { recursive: true });
  fs.writeFileSync(path.join(d, 'a.bin'), Buffer.alloc(1000));
  fs.writeFileSync(path.join(d, 'alt', 'b.bin'), Buffer.alloc(2000));
  fs.writeFileSync(path.join(d, 'alt', 'derin', 'c.bin'), Buffer.alloc(3000));
  kontrol('iç içe dizinler toplanıyor', api.diski_tart(d) === 6000, String(api.diski_tart(d)));
  kontrol('olmayan dizin 0 döndürür (çökmez)', api.diski_tart(path.join(T, 'yok-boyle')) === 0);
  // sembolik bağ döngüsü ölçümü kilitlemez
  try { fs.symlinkSync(d, path.join(d, 'dongu')); } catch { }
  kontrol('sembolik bağ döngüsünde sonsuz döngü yok', api.diski_tart(d) === 6000, String(api.diski_tart(d)));
  fs.rmSync(d, { recursive: true, force: true });
}

// ---- 3) Kota altında önbelleğe DOKUNULMAZ ----
console.log('3) Kota altı: silme yok');
{
  const P = api.DISK_POLITIKASI;
  const eskiSinir = P.onbellekAzamiBayt;
  P.onbellekAzamiBayt = 1024 * 1024;                 // 1 MB (test için küçültüldü)
  const onbellek = path.join(USER_DATA, 'Cache');
  fs.mkdirSync(onbellek, { recursive: true });
  fs.writeFileSync(path.join(onbellek, 'kucuk.bin'), Buffer.alloc(1000));
  const r = api.onbellek_kotasini_uygula();
  kontrol('kota altında temizlendi=false', r.temizlendi === false, JSON.stringify(r));
  kontrol('kota altında dosya KORUNDU', fs.existsSync(path.join(onbellek, 'kucuk.bin')));
  P.onbellekAzamiBayt = eskiSinir;
}

// ---- 4) Kota aşılınca önbellek boşaltılır, oturum verisi KORUNUR ----
console.log('4) Kota aşımı: yalnız yeniden üretilebilir önbellek');
{
  const P = api.DISK_POLITIKASI;
  const eskiSinir = P.onbellekAzamiBayt;
  P.onbellekAzamiBayt = 1;                            // her şey kotayı aşsın

  const onbellekler = ['Cache', 'Code Cache', 'GPUCache'];
  for (const ad of onbellekler) {
    const yol = path.join(USER_DATA, ad);
    fs.mkdirSync(path.join(yol, 'alt'), { recursive: true });
    fs.writeFileSync(path.join(yol, 'buyuk.bin'), Buffer.alloc(5000));
    fs.writeFileSync(path.join(yol, 'alt', 'parca.bin'), Buffer.alloc(5000));
  }
  // ASLA silinmemesi gerekenler
  const korunacak = ['Local Storage', 'IndexedDB', 'Cookies', 'Session Storage', 'Service Worker'];
  for (const ad of korunacak) {
    fs.mkdirSync(path.join(USER_DATA, ad), { recursive: true });
    fs.writeFileSync(path.join(USER_DATA, ad, 'onemli.db'), 'oturum-verisi');
  }
  fs.writeFileSync(path.join(USER_DATA, 'Preferences'), '{}');

  const r = api.onbellek_kotasini_uygula();
  kontrol('kota aşılınca temizlendi=true', r.temizlendi === true, JSON.stringify(r));
  kontrol('önbellek klasörleri BOŞALTILDI',
    onbellekler.every((ad) => api.diski_tart(path.join(USER_DATA, ad)) === 0),
    onbellekler.map((ad) => ad + '=' + api.diski_tart(path.join(USER_DATA, ad))).join(','));
  kontrol('önbellek klasörleri hâlâ var (yeniden oluşturulabilir)',
    onbellekler.every((ad) => fs.existsSync(path.join(USER_DATA, ad))));
  const oku = (ad) => {
    try { return fs.readFileSync(path.join(USER_DATA, ad, 'onemli.db'), 'utf8'); } catch { return null; }
  };
  kontrol('oturum/çerez verisi KORUNDU',
    korunacak.every((ad) => oku(ad) === 'oturum-verisi'),
    'silinenler: ' + korunacak.filter((ad) => oku(ad) === null).join(','));
  kontrol('Preferences KORUNDU', fs.existsSync(path.join(USER_DATA, 'Preferences')));
  P.onbellekAzamiBayt = eskiSinir;
}

// ---- 5) Rapor: toplam + kalemler + metin ----
console.log('5) Kullanım raporu');
{
  const gunlukDizin = path.join(STATE, 'arena-ai');
  fs.mkdirSync(gunlukDizin, { recursive: true });
  fs.writeFileSync(path.join(gunlukDizin, 'uygulama.log'), Buffer.alloc(4096));
  const guncDosya = path.join(GUNC, 'electron-v45.4.1-linux-x64.zip');
  fs.writeFileSync(guncDosya, Buffer.alloc(8192));

  const r = api.disk_kullanim_raporu();
  kontrol('rapor toplam > 0', r.toplam > 0, String(r.toplam));
  kontrol('rapor günlüğü sayıyor', r.kalemler.some((k) => k.ad === 'günlük' && k.bayt >= 4096),
    JSON.stringify(r.kalemler));
  kontrol('rapor güncelleme klasörünü sayıyor',
    r.kalemler.some((k) => k.ad === 'güncelleme' && k.bayt >= 8192), JSON.stringify(r.kalemler));
  kontrol('rapor metni MB cinsinden', /MB/.test(r.metin), r.metin);
  kontrol('rapor sınırı politikadan', r.sinir === api.DISK_POLITIKASI.onbellekAzamiBayt);
}

// ---- 6) Kullanıcı yüzeyi: rapor + "şimdi temizle" ----
console.log('6) Kullanıcı yüzeyi (menü eylemleri)');
{
  // Sahte pano/bildirim: gerçekten çağrıldı mı ölçülür.
  const olaylar = [];
  const gl3 = [];
  const api3 = new Function('fs', 'path', 'os', 'app', 'gl', 'clipboard', 'dialog_yerine_bildirim', parcalar.join('\n'))(
    fs, path, os, { getPath: () => USER_DATA }, (m) => gl3.push(String(m)),
    { writeText: (t) => olaylar.push('pano:' + t.split('\n')[0]) },
    (a, b) => olaylar.push('bildirim:' + a));

  // Rapor: panoya yazılır + bildirim gösterilir; metin disk kalemlerini taşır.
  const r = api3.disk_kullanimini_goster();
  kontrol('disk_kullanimini_goster panoya yazıyor',
    olaylar.some((o) => o.startsWith('pano:Arena AI disk kullanımı')), olaylar.join(' | '));
  kontrol('disk_kullanimini_goster bildirim gösteriyor',
    olaylar.some((o) => o === 'bildirim:Disk kullanımı (panoya kopyalandı)'), olaylar.join(' | '));
  kontrol('rapor günlük+güncelleme kalemlerini içeriyor',
    /günlük|güncelleme/.test(r.metin), r.metin);

  // Temizlik: bayat .part + eski Electron sürümü gerçekten silinir.
  const bayatPart = path.join(GUNC, 'eski.AppImage.part');
  fs.writeFileSync(bayatPart, Buffer.alloc(4096));
  const eskiZaman = new Date(Date.now() - 3 * 3600 * 1000);
  fs.utimesSync(bayatPart, eskiZaman, eskiZaman);

  // ÜÇ sürüm: KULLAN + bir önceki (geri dönüş yedeği) korunur, daha eskisi silinir.
  const kok = path.join(GUNC, 'electron');
  const esk = new Date(Date.now() - 30 * 24 * 3600 * 1000);
  for (const [ad, boy] of [['45.0.0', 1024], ['45.1.0', 2048], ['45.2.0', 2048]]) {
    fs.mkdirSync(path.join(kok, ad), { recursive: true });
    fs.writeFileSync(path.join(kok, ad, 'electron'), Buffer.alloc(boy));
    fs.utimesSync(path.join(kok, ad), esk, esk);
  }
  fs.writeFileSync(path.join(kok, 'KULLAN'), '45.2.0\n');

  // v3.122 — zip'ler de aynı kurala (ÖLÇÜLDÜ: vault'ta 4 x 119 MB zip birikmişti,
  // politika yalnız kurulu kopyaları siliyordu). KULLAN + bir önceki korunur;
  // daha eskiler ve kurulu kopyası olmayan eski zip silinir; taze zip korunur.
  const zip = (surum, eski) => {
    const p = path.join(GUNC, 'electron-v' + surum + '-linux-x64.zip');
    fs.writeFileSync(p, Buffer.alloc(4096));
    if (eski) fs.utimesSync(p, esk, esk);
    return p;
  };
  const zip450 = zip('45.0.0', true);
  const zip451 = zip('45.1.0', true);
  const zip452 = zip('45.2.0', true);
  const zip4599 = zip('45.9.9', true);
  const zipTaze = zip('45.3.0', false);

  // Önbellek kotası testte küçültülür (512 MB'lık gerçek sınır ölçülemez).
  const onb = path.join(USER_DATA, 'Cache');
  fs.mkdirSync(onb, { recursive: true });
  fs.writeFileSync(path.join(onb, 'buyuk.bin'), Buffer.alloc(20000));
  const eskiKota = api3.DISK_POLITIKASI.onbellekAzamiBayt;
  api3.DISK_POLITIKASI.onbellekAzamiBayt = 4096;

  const once = api3.disk_kullanim_raporu().toplam;
  const t = api3.disk_temizligi_calistir();
  kontrol('temizlik bayat .part sildi', !fs.existsSync(bayatPart));
  kontrol('temizlik daha eski Electron sürümünü sildi (45.0.0)', !fs.existsSync(path.join(kok, '45.0.0')));
  kontrol('temizlik KULLAN sürümünü KORUDU', fs.existsSync(path.join(kok, '45.2.0')));
  kontrol('temizlik geri dönüş yedeğini KORUDU (bir önceki)', fs.existsSync(path.join(kok, '45.1.0')));
  kontrol('temizlik önbelleği boşalttı', api3.diski_tart(onb) === 0);
  kontrol('temizlik önbellek bayrağını bildirdi', t.onbellek === true, JSON.stringify(t));
  api3.DISK_POLITIKASI.onbellekAzamiBayt = eskiKota;
  kontrol('kazanılan = önce - sonra (ölçülmüş)',
    t.kazanilan === Math.max(0, t.once - t.sonra) && t.kazanilan > 0,
    JSON.stringify(t));
  kontrol('temizlik hata listesi boş', t.hatalar.length === 0, t.hatalar.join(';'));
  kontrol('temizlik eski Electron ZİPİNİ sildi (45.0.0)', !fs.existsSync(zip450));
  kontrol('temizlik KULLAN zipini KORUDU (45.2.0)', fs.existsSync(zip452));
  kontrol('temizlik yedek zipini KORUDU (45.1.0)', fs.existsSync(zip451));
  kontrol('temizlik kurulu kopyasız eski zipi sildi (45.9.9)', !fs.existsSync(zip4599));
  kontrol('temizlik taze zipi KORUDU (7 gün kuralı, 45.3.0)', fs.existsSync(zipTaze));
  // İşlevler kendi try/catch'lerinde sessizce düşmesin: günlükte hata izi olmasın.
  const glHata = gl3.filter((m) => /silinemedi|temizliği:|atlandı/i.test(m));
  kontrol('temizlik günlükte sessiz hata bırakmadı', glHata.length === 0, glHata.join(' | '));

  // İkinci kez: silinecek bir şey yok → kazanılan 0, çökme yok.
  const t2 = api3.disk_temizligi_calistir();
  kontrol('ikinci temizlik 0 kazanır (idempotent)', t2.kazanilan === 0, JSON.stringify(t2));

  // Menü eylemi: kullanıcıya sonuç söylenir.
  olaylar.length = 0;
  api3.disk_temizle_ve_bildir();
  kontrol('disk_temizle_ve_bildir bildirim gösteriyor',
    olaylar.some((o) => o === 'bildirim:Disk temizliği'), olaylar.join(' | '));

  // Bayat .part temizliği eşiği POLİTİKADAN geliyor mu? (taze .part korunur)
  const tazePart = path.join(GUNC, 'taze.AppImage.part');
  fs.writeFileSync(tazePart, 'x');
  api3.disk_temizligi_calistir();
  kontrol('taze .part korunur (2 saat eşiği politikadan)', fs.existsSync(tazePart));
  fs.rmSync(tazePart, { force: true });
  kontrol('ölçüm referansı: temizlik öncesi kullanım > 0', once > 0, String(once));
}

// ---- 7) Eksik dizinlerde çökmez ----
console.log('6) Dayanıklılık');
{
  const bosKok = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-disk-bos-'));
  let hata = null;
  try {
    const api2 = new Function('fs', 'path', 'os', 'app', 'gl', parcalar.join('\n'))(
      fs, path, os, { getPath: () => bosKok }, () => { });
    api2.disk_kullanim_raporu();
    api2.onbellek_kotasini_uygula();
  } catch (e) { hata = e; }
  kontrol('hiç kayıt yokken çökmez', hata === null, hata && hata.message);
  fs.rmSync(bosKok, { recursive: true, force: true });
}

fs.rmSync(T, { recursive: true, force: true });
console.log('');
console.log(gecen + '/' + (gecen + kalan) + ' geçti');
if (kalan > 0) { console.log('SONUÇ: ' + kalan + ' HATA'); process.exit(1); }
console.log('SONUÇ: DİSK POLİTİKASI DOĞRU');
