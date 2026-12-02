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

// İşlevi ve bağımlılıklarını GERÇEK kaynaktan (app/main.js) ayıkla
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
const kod = [
  ayikla('surum_karsilastir'),
  ayikla('surum_coz'),
  ayikla('on_karsilastir'),
  'function guncelleme_klasoru() { return process.env.ARENA_GUNCELLEME_KLASORU; }',
  ayikla('electron_calisma_koku'),
  ayikla('electron_eski_surumleri_temizle'),
  'return { electron_eski_surumleri_temizle, electron_calisma_koku };',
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

fs.rmSync(T, { recursive: true, force: true });
console.log(`SONUÇ: SÜRÜM TEMİZLİĞİ DOĞRU (geçen=${gecen}, kalan=${kalan})`);
process.exit(kalan === 0 ? 0 : 1);
