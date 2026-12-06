#!/usr/bin/env node
// Eski Electron sürüm temizliği testi (v3.112).
// ÖLÇÜLEN SIZINTI: her Electron güncellemesi kullanıcı dizinine ~275 MB açar ve
// hiçbir sürüm silinmiyordu. Kural: KULLAN'daki sürüm + bir önceki (geri dönüş
// yedeği) tutulur; 7 günden yeni dizinler silinmez; KULLAN yoksa hiç silinmez.
// İşlev GERÇEK dizinlerle koşturulur (sahte kullanıcı kökü).
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let gecen = 0, kalan = 0;
function kontrol(ad, kosul, ek) {
  if (kosul) { gecen += 1; console.log('  ✔ ' + ad); }
  else { kalan += 1; console.log('  ✘ ' + ad + (ek ? '  ' + ek : '')); }
}

console.log('=== ESKİ ELECTRON SÜRÜM TEMİZLİĞİ TESTİ ===');

// İşlevi ve bağımlılıklarını GERÇEK kaynaktan (app/main.js + app/surum.js) ayıkla
const main = fs.readFileSync(path.join(__dirname, '..', 'app', 'main.js'), 'utf8');
const surumSrc = fs.readFileSync(path.join(__dirname, '..', 'app', 'surum.js'), 'utf8');
function ayiklaKaynak(src, ad) {
  const b = src.indexOf('function ' + ad + '(');
  if (b < 0) return null;
  let d = 0;
  for (let j = src.indexOf('{', b); j < src.length; j++) {
    if (src[j] === '{') d++;
    else if (src[j] === '}') { d--; if (d === 0) return src.slice(b, j + 1); }
  }
  return null;
}
function ayikla(ad) { return ayiklaKaynak(main, ad) || ayiklaKaynak(surumSrc, ad); }
// v3.113 — eşikler artık DISK_POLITIKASI'ndan okunuyor; nesne GERÇEK
// kaynaktan alınır (test kendi sabitini uydurmaz).
let politikaKaynak = null;
{
  const b = main.indexOf('const DISK_POLITIKASI = {');
  if (b >= 0) {
    let d = 0;
    for (let j = main.indexOf('{', b); j < main.length; j++) {
      if (main[j] === '{') d++;
      else if (main[j] === '}') { d--; if (d === 0) { politikaKaynak = main.slice(b, j + 1); break; } }
    }
  }
}
if (!politikaKaynak) {
  console.log('  ✘ DISK_POLITIKASI bulunamadı (retention tek kaynak değil)');
  process.exit(1);
}
const kod = [
  politikaKaynak,
  ayiklaKaynak(surumSrc, 'surum_coz'),
  ayiklaKaynak(surumSrc, 'on_karsilastir'),
  ayiklaKaynak(surumSrc, 'surum_karsilastir'),
  'function guncelleme_klasoru() { return process.env.ARENA_GUNCELLEME_KLASORU; }',
  ayikla('electron_calisma_koku'),
  ayikla('electron_eski_surumleri_temizle'),
  ayikla('guncelleme_bayak_artik_temizle'),
  'return { electron_eski_surumleri_temizle, guncelleme_bayak_artik_temizle, electron_calisma_koku };',
].join('\n');
const api = new Function('fs', 'path', 'gl', kod)(fs, path, () => { });

const T = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-temizle-'));
process.env.ARENA_GUNCELLEME_KLASORU = T;
const kok = api.electron_calisma_koku();

const GUN = 24 * 3600 * 1000;
function surumDizini(ad, yasGun) {
  const p = path.join(kok, ad);
  fs.mkdirSync(p, { recursive: true });
  fs.writeFileSync(path.join(p, 'electron'), 'x');
  const t = new Date(Date.now() - yasGun * GUN);
  fs.utimesSync(p, t, t);
  return p;
}
function varMi(ad) { return fs.existsSync(path.join(kok, ad)); }

// --- 1) KULLAN yoksa hiçbir şey silinmez ---
{
  surumDizini('45.1.0', 40); surumDizini('45.2.0', 40);
  api.electron_eski_surumleri_temizle();
  kontrol('KULLAN yokken silme YOK', varMi('45.1.0') && varMi('45.2.0'));
  fs.rmSync(kok, { recursive: true, force: true });
}

// --- 2) Eski sürümler silinir, KULLAN + bir önceki kalır ---
{
  surumDizini('45.1.0', 40);
  surumDizini('45.2.0', 40);
  surumDizini('45.3.0', 40);
  surumDizini('45.4.0', 40);
  surumDizini('45.5.0', 40);
  fs.writeFileSync(path.join(kok, 'KULLAN'), '45.5.0\n');
  api.electron_eski_surumleri_temizle();
  kontrol('KULLAN\'daki sürüm korundu', varMi('45.5.0'));
  kontrol('bir önceki sürüm yedek olarak korundu', varMi('45.4.0'));
  kontrol('daha eski sürümler SİLİNDİ', !varMi('45.1.0') && !varMi('45.2.0') && !varMi('45.3.0'));
  kontrol('KULLAN işareti silinmedi', fs.existsSync(path.join(kok, 'KULLAN')));
}

// --- 3) 7 günden YENİ dizin yaşına bakılmadan silinmez ---
{
  surumDizini('45.6.0', 1);           // dün kurulmuş, KULLAN'a geçmemiş
  api.electron_eski_surumleri_temizle();
  kontrol('7 günden yeni sürüm korunur (henüz etkinleşmemiş olabilir)', varMi('45.6.0'));

  // yaşlandır → artık silinir
  const p = path.join(kok, '45.6.0');
  const t = new Date(Date.now() - 30 * GUN);
  fs.utimesSync(p, t, t);
  api.electron_eski_surumleri_temizle();
  kontrol('yaşlanınca silinir', !varMi('45.6.0'));
}

// --- 4) Sayısal sürüm sırası doğru (45.9.0 < 45.10.0, sözlüksel değil) ---
{
  surumDizini('45.9.0', 40);
  surumDizini('45.10.0', 40);
  fs.writeFileSync(path.join(kok, 'KULLAN'), '45.10.0\n');
  api.electron_eski_surumleri_temizle();
  kontrol('45.9.0 yedek olarak korundu (sayısal sıra)', varMi('45.9.0'));
  kontrol('45.10.0 KULLAN korundu', varMi('45.10.0'));
}

// --- 5) Bozuk KULLAN içeriği: silme yapılmaz (güvenli taraf) ---
{
  fs.writeFileSync(path.join(kok, 'KULLAN'), '  ???\n');
  surumDizini('40.0.0', 40);
  api.electron_eski_surumleri_temizle();
  kontrol('bozuk KULLAN içeriğinde silme YOK', varMi('40.0.0'));
}

// --- 6) KULLAN'daki sürüm dizini YOKKEN çökmez ---
{
  fs.writeFileSync(path.join(kok, 'KULLAN'), '99.0.0\n');
  let hata = null;
  try { api.electron_eski_surumleri_temizle(); } catch (e) { hata = e; }
  kontrol('KULLAN var ama dizin yoksa çökmez', hata === null, hata && hata.message);
}

// --- 7) Dosyalar (dizin olmayan) yok sayılır ---
{
  fs.writeFileSync(path.join(kok, 'notlar.txt'), 'x');
  surumDizini('45.11.0', 40);
  fs.writeFileSync(path.join(kok, 'KULLAN'), '45.11.0\n');
  let hata = null;
  try { api.electron_eski_surumleri_temizle(); } catch (e) { hata = e; }
  kontrol('dizin olmayan girdiler yok sayılır', hata === null && fs.existsSync(path.join(kok, 'notlar.txt')));
}

// --- 8) Bayat .part artıkları temizlenir (çökme/kill -9 sonrası) ---
{
  const gunc = process.env.ARENA_GUNCELLEME_KLASORU;
  fs.mkdirSync(gunc, { recursive: true });
  // eski .part dosya (>2 saat) → silinmeli
  const eskiDosya = path.join(gunc, 'ArenaAI-x86_64.AppImage.part');
  fs.writeFileSync(eskiDosya, 'yarim');
  const eskiZaman = new Date(Date.now() - 3 * 3600 * 1000);
  fs.utimesSync(eskiDosya, eskiZaman, eskiZaman);
  // eski .part dizin (electron çıkarma kalıntısı) → silinmeli
  const eskiDizin = path.join(kok, '45.11.0.part');
  fs.mkdirSync(eskiDizin, { recursive: true });
  fs.writeFileSync(path.join(eskiDizin, 'electron'), 'yarim');
  fs.utimesSync(eskiDizin, eskiZaman, eskiZaman);
  // taze .part (<2 saat) → aktif indirme olabilir, DOKUNULMAZ
  const taze = path.join(gunc, 'taze.AppImage.part');
  fs.writeFileSync(taze, 'indiriliyor');
  // .part olmayan dosya → asla silinmez
  const normal = path.join(gunc, 'guncelleme.json');
  fs.writeFileSync(normal, '{}');
  const normalEski = new Date(Date.now() - 30 * 24 * 3600 * 1000);
  fs.utimesSync(normal, normalEski, normalEski);

  api.guncelleme_bayak_artik_temizle();

  kontrol('eski .part dosyası silindi', !fs.existsSync(eskiDosya));
  kontrol('eski .part dizini silindi', !fs.existsSync(eskiDizin));
  kontrol('taze .part korunur (aktif indirme olabilir)', fs.existsSync(taze));
  kontrol('.part olmayan dosya dokunulmaz', fs.existsSync(normal));
}

// --- 9) Klasörler yokken çökmez ---
{
  process.env.ARENA_GUNCELLEME_KLASORU = path.join(T, 'yok-boyle-klasor');
  let hata = null;
  try { api.guncelleme_bayak_artik_temizle(); } catch (e) { hata = e; }
  kontrol('klasör yokken çökmez', hata === null, hata && hata.message);
  process.env.ARENA_GUNCELLEME_KLASORU = T;
}

fs.rmSync(T, { recursive: true, force: true });
console.log(`SONUÇ: SÜRÜM TEMİZLİĞİ DOĞRU (geçen=${gecen}, kalan=${kalan})`);
process.exit(kalan === 0 ? 0 : 1);
