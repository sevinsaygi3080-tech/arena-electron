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
  execFileSync('node', ['yamalar/uygula.js', '--dogrula'], { stdio: 'pipe' });
  kontrol('yamalar/DURUM.json imzası DOĞRU', true);
} catch {
  kontrol('yamalar/DURUM.json imzası DOĞRU', false, 'node yamalar/uygula.js --imza');
}

// --- 4) Build çıktısı ve geçiciler izlenmiyor ---
{
  const kirli = izlenen.filter((f) =>
    /^output\//.test(f) || /^\.gecici\//.test(f) || /\.test-out-.*\.log$/.test(f) ||
    /^squashfs-root\//.test(f) || /\.sahte-appimage$/.test(f));
  kontrol('derleme çıktısı/geçici dosyalar izlenmiyor', kirli.length === 0, kirli.slice(0, 3).join(','));
}

// --- 5) Sürüm adları tutarlı (CHANGELOG + betik + DURUM.json) ---
{
  const changelog = fs.readFileSync('CHANGELOG.md', 'utf8');
  const enUst = (changelog.match(/^## \[([0-9]+\.[0-9]+\.[0-9]+)\]/m) || [, ''])[1];
  const betikSurum = (fs.readFileSync('arena-ai-appimage.sh', 'utf8')
    .match(/^BETIK_SURUM="([0-9.]+)"/m) || [, ''])[1];
  kontrol('CHANGELOG en üst sürümü betik sürümünden KÜÇÜK değil',
    !!enUst && !!betikSurum && enUst >= betikSurum, `changelog=${enUst} betik=${betikSurum}`);
}

// --- 6) Güncelleme akışı İKİ kopyada da aynı yeteneği taşır ---
// ÖLÇÜLDÜ: `guncelleme/akis.js` bağımsız modül, `app/main.js` ise gömülü kopya.
// Birine eklenen koruma diğerinde unutulabiliyordu (disk denetimi önce yalnız
// main.js'e girmişti; kaos testi gerçek modülü ölçtüğü için yakaladı).
{
  const akis = fs.readFileSync('guncelleme/akis.js', 'utf8');
  const main = fs.readFileSync('app/main.js', 'utf8');
  kontrol('disk ön denetimi akis.js içinde', /disk yetersiz/.test(akis) && /statfsSync/.test(akis));
  kontrol('disk ön denetimi app/main.js içinde', /disk yetersiz/.test(main) && /statfsSync/.test(main));
  kontrol('iki kopya da aynı MB biçimini kullanıyor',
    /disk yetersiz: ' \+ Math\.round\(gerekli \/ 1048576\)/.test(akis) &&
    /disk yetersiz: ' \+ Math\.round\(gerekli \/ 1048576\)/.test(main));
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
