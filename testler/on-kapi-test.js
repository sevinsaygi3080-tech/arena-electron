#!/usr/bin/env node
// Ön-kapı (v3.111, sıralı iş #7): commit'lenmeden ÖNCE yakalanması gereken
// sürüklenmeleri ve sızıntıları ölçer. Her kontrol DİSKRİMİNATİF: bugünkü
// ağaçta geçer, bozulduğunda kırılır.
//
// Neden: proje artık git altında; "anahtar repoya girdi", "yama imzası bayatladı",
// "app/main.js kaynaktan farklı" gibi hatalar sessizce birikir ve ancak
// kullanıcıya ulaştığında görülür.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const KOK = path.join(__dirname, '..');
process.chdir(KOK);

let gecen = 0, kalan = 0;
function kontrol(ad, kosul, ek) {
  if (kosul) { gecen += 1; console.log('  ✔ ' + ad); }
  else { kalan += 1; console.log('  ✘ ' + ad + (ek ? '  ' + ek : '')); }
}
function git(args) {
  try { return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch { return null; }
}

console.log('=== ÖN-KAPI (commit öncesi sürüklenme denetimi) ===');

// --- 1) Gizli anahtar repoda DEĞİL ---
const izlenen = (git(['ls-files']) || '').split('\n').filter(Boolean);
kontrol('git izlenen dosyalarda gizli anahtar (*.key) YOK',
  !izlenen.some((f) => /(^|\/)anahtarlar\/.*\.key$/.test(f)),
  izlenen.filter((f) => /\.key$/.test(f)).join(','));
kontrol('genel anahtar repoda VAR (uygulamaya gömülür)',
  izlenen.some((f) => /anahtarlar\/arena-ai\.pub$/.test(f)));
kontrol('.gitignore gizli anahtarı dışlıyor',
  /^anahtarlar\/\*\.key$/m.test(fs.readFileSync('.gitignore', 'utf8')));

// --- 2) app/main.js kaynakla EŞİT (kaynaktan üretilen dosya sürüklenmesin) ---
try {
  const cikti = execFileSync('node', ['testler/kaynak-test.js'], { encoding: 'utf8' });
  kontrol('app/main.js kaynak heredoc ile eşit', /KAYNAK EŞİT/.test(cikti),
    (cikti.match(/SONUÇ:[^\n]*/) || [''])[0]);
} catch (e) {
  kontrol('app/main.js kaynak heredoc ile eşit', false, 'kaynak-test düştü');
}

// --- 3) Yama imzası güncel ---
try {
  const c = execFileSync('node', ['yamalar/uygula.js', '--dogrula'], { encoding: 'utf8', stdio: ['pipe','pipe','pipe'] });
  process.stdout.write(c);
  kontrol('yamalar/DURUM.json imzası DOĞRU', true);
} catch (e) {
  const out = (e.stdout || '') + (e.stderr || '');
  process.stdout.write(out);
  kontrol('yamalar/DURUM.json imzası DOĞRU', false, 'node yamalar/uygula.js --imza');
}

// --- 4) Build çıktısı ve geçiciler izlenmiyor ---
{
  const kirli = izlenen.filter((f) =>
    /^output\//.test(f) || /^\.gecici\//.test(f) || /\.test-out-.*\.log$/.test(f) ||
    /^squashfs-root\//.test(f) || /\.sahte-appimage$/.test(f));
  kontrol('derleme çıktısı/geçici dosyalar izlenmiyor', kirli.length === 0, kirli.slice(0, 3).join(','));
}

// --- 5) Sürüm adları tutarlı (CHANGELOG + betik; semver karşılaştırmalı) ---
// ESKİSİ sözlükseldi: "3.112.0" >= "3.99.0" gibi beta.10 < beta.2 tuzakları
// (v3.112'de ölçülen hata) burada da vardı. Artık guncelleme çekirdeğinin
// surum_karsilastir'ı kullanılır; app/package.json <-> BETIK_SURUM kilidi
// testler/surum-test.js'te (1b) ölçülür — burada çift bakılmaz.
{
  const changelog = fs.readFileSync('CHANGELOG.md', 'utf8');
  const enUst = (changelog.match(/^## \[([0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?)\]/m) || [, ''])[1];
  const betikSurum = (fs.readFileSync('arena-ai-appimage.sh', 'utf8')
    .match(/^BETIK_SURUM="([^"]+)"/m) || [, ''])[1];
  let karsilastir = null;
  try { karsilastir = require('../guncelleme/cekirdek.js').surum_karsilastir; } catch {}
  const cmp = (karsilastir && enUst && betikSurum) ? karsilastir(enUst, betikSurum) : null;
  kontrol('CHANGELOG en üst sürümü betik sürümünden KÜÇÜK değil (semver)',
    cmp !== null && cmp >= 0, `changelog=${enUst} betik=${betikSurum}`);
}

// --- 6) Güncelleme akışı TEK uygulama taşır (v3.113) ---
// ÖLÇÜLEN ESKİ DURUM: aynı üç işlevin ÜÇ kopyası vardı (app/main.js,
// guncelleme/akis.js ve — öncesinde — eklenti). Kopyalar sapmıştı: akis.js
// manifest imzasını hiç denetlemiyordu, disk ön denetimi önce yalnız main.js'e
// girmişti. Artık gövde tek yerde: app/guncelleme-io.js. Burada ölçülen:
// (a) koruma tek kaynakta mı, (b) kopya ÇOĞALMAMIŞ mı, (c) çağıranlar ona
// gerçekten bağlı mı (biri kendi gövdesini yazarsa yakalanır).
{
  const io = fs.readFileSync('app/guncelleme-io.js', 'utf8');
  const akis = fs.readFileSync('guncelleme/akis.js', 'utf8');
  const main = fs.readFileSync('app/main.js', 'utf8');
  kontrol('disk ön denetimi tek kaynakta (app/guncelleme-io.js)',
    /disk yetersiz/.test(io) && /statfsSync/.test(io));
  kontrol('MB biçimi tek kaynakta',
    /disk yetersiz: ' \+ Math\.round\(gerekli \/ 1048576\)/.test(io));
  // Kopya çoğalma denetimi: 'disk yetersiz' metni paketlenen kaynaklarda ve
  // akis.js'te YALNIZ bir kez geçmeli.
  const tumu = [io, akis, main,
    fs.readFileSync('app/surum.js', 'utf8'),
    fs.readFileSync('app/blake2b.js', 'utf8'),
    fs.readFileSync('app/guncelleme-cekirdek.js', 'utf8')];
  const adet = tumu.reduce((t, x) => t + (x.match(/disk yetersiz/g) || []).length, 0);
  kontrol('disk ön denetimi kopyalanmamış (tek uygulama)', adet === 1, 'bulunan: ' + adet);
  kontrol('akis.js ince kabuk (kendi gövdesi yok)',
    /guncelleme-io/.test(akis) && !/statfsSync/.test(akis) && !/sha256 UYUŞMUYOR/.test(akis));
  kontrol('app/main.js aynı modülü kullanıyor', /require\('\.\/guncelleme-io\.js'\)/.test(main));
  kontrol('gömülü anahtar modüle açıkça geçiriliyor',
    /genel_anahtar_ayarla: guncelleme_anahtarini_ayarla/.test(main) &&
    /guncelleme_anahtarini_ayarla\(ARENA_GENEL_ANAHTAR\)/.test(main));
}

// --- 7) Test listesi gerçekten var olan dosyaları gösteriyor ---
{
  const hepsi = fs.readFileSync('testler/hepsi.sh', 'utf8');
  const yollar = [...hepsi.matchAll(/(?:kos_node\s+\S+\s+|kos\s+\S+\s+(?:\.\/)?)(testler\/[\w.\/-]+\.(?:js|sh))/g)]
    .map((m) => m[1]);
  const eksik = yollar.filter((y) => !fs.existsSync(y));
  kontrol('hepsi.sh içindeki tüm test dosyaları var', eksik.length === 0, eksik.join(','));
}

// --- 8) Sır/anahtar sızıntısı: commit'lenen metin dosyalarında özel anahtar ---
{
  const metinler = izlenen.filter((f) => /\.(js|sh|json|md|yml|patch)$/.test(f));
  const supheli = [];
  for (const f of metinler) {
    let s;
    try { s = fs.readFileSync(f, 'utf8'); } catch { continue; }
    // minisign özel anahtar dosyası biçimi
    if (/untrusted comment: minisign (secret|encrypted secret) key/.test(s)) supheli.push(f);
  }
  kontrol('izlenen dosyalarda minisign ÖZEL anahtar metni yok', supheli.length === 0, supheli.join(','));
}

console.log(`SONUÇ: ÖN-KAPI TEMİZ (geçen=${gecen}, kalan=${kalan})`);
process.exit(kalan === 0 ? 0 : 1);
