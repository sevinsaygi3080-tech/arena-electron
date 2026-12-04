#!/usr/bin/env node
// Tekrarlanabilir derleme testi (v3.111, sıralı iş #5).
// NEDEN: "aynı kaynak → aynı sha256" iddiası ÖLÇÜLMEDEN bırakılırsa imzanın
// neyi güvenceye aldığı belirsiz kalır. Burada iddia iki koldan ölçülür:
//   (a) MEKANİZMA: SDE docker run -e ile geçiyor mu, AppDir mtime'ları
//       gerçekten normalize ediliyor mu (gerçek dizinde, gerçek `find|touch`),
//   (b) UÇTAN UCA (isteğe bağlı, ARENA_REPROD=1): iki derleme aynı sha'yı
//       veriyor mu — pahalı olduğu için varsayılan kapalı, atlanınca ATLANDI der
//       (sessiz yeşil yok).
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const KOK = path.join(__dirname, '..');
const BETIK = path.join(KOK, 'arena-ai-appimage.sh');
const icerik = fs.readFileSync(BETIK, 'utf8');

let gecen = 0, kalan = 0, atlanan = 0;
function kontrol(ad, kosul, ek) {
  if (kosul) { gecen += 1; console.log('  ✔ ' + ad); }
  else { kalan += 1; console.log('  ✘ ' + ad + (ek ? '  ' + ek : '')); }
}
function atla(ad, neden) {
  atlanan += 1;
  console.log('  … ' + ad + '  ATLANDI (' + neden + ')');
}

console.log('=== TEKRARLANABİLİR DERLEME TESTİ ===');

// --- 1) SDE docker run -e ile geçiyor mu? (kanıtlı blok deseni) ---
const dockerBolum = ((icerik.match(/docker run[\s\S]*?bash \/app\/src\/paketle\.sh/) || [''])[0]);
kontrol('SDE docker run -e ile geçiriliyor',
  /-e\s+"SOURCE_DATE_EPOCH=/.test(dockerBolum), dockerBolum.slice(0, 60));
kontrol('SDE varsayılanı deterministik (git commit zamanı, yoksa 0)',
  /SDE="\$\{SOURCE_DATE_EPOCH:-.*git log -1 --format=%ct[\s\S]{0,40}echo 0/.test(icerik));

// --- 2) AppDir mtime normalizasyonu kaynakta var mı? ---
kontrol('AppDir mtime normalizasyonu var (find + touch -h)',
  /find "\$APPDIR" -exec touch -h -d "@\$SOURCE_DATE_EPOCH" \{\} \+/.test(icerik));
kontrol('normalizasyon SDE yokken sessiz kalmıyor (uyarı basar)',
  /mtime normalizasyonu YOK \(SOURCE_DATE_EPOCH tanımsız\)/.test(icerik));
kontrol('özet SDE satırı taşıyor (summary + damga)',
  /echo "  sde      : \$\{SOURCE_DATE_EPOCH:-yok\}"/.test(icerik) &&
  /echo "sde     : \$SDE"/.test(icerik));

// --- 3) Normalizasyon GERÇEKTEN iş görüyor mu? (gerçek dizin, gerçek komut) ---
{
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-reprod-'));
  const alt = path.join(d, 'usr', 'lib');
  fs.mkdirSync(alt, { recursive: true });
  const dosyalar = [path.join(d, 'a.txt'), path.join(alt, 'b.txt'), path.join(alt, 'c.sh')];
  for (const [i, f] of dosyalar.entries()) {
    fs.writeFileSync(f, 'x');
    const t = 1600000000 + i * 86400;                    // her biri farklı zaman
    execFileSync('touch', ['-d', '@' + t, f]);
  }
  const once = dosyalar.map((f) => Math.floor(fs.statSync(f).mtimeMs / 1000));
  kontrol('başlangıçta mtime\'lar FARKLI (düzenek anlamlı)',
    new Set(once).size === dosyalar.length, once.join(','));

  const SDE = 1700000000;
  execFileSync('bash', ['-c',
    `find "${d}" -exec touch -h -d "@${SDE}" {} +`]);
  const sonra = dosyalar.map((f) => Math.floor(fs.statSync(f).mtimeMs / 1000));
  kontrol('normalizasyon sonrası mtime\'lar EŞİT ve SDE\'ye eşit',
    new Set(sonra).size === 1 && sonra[0] === SDE, sonra.join(','));

  // Klasörün kendisi de normalize edilmeli (yoksa tar sha'sı kayar)
  const dizinZamani = Math.floor(fs.statSync(alt).mtimeMs / 1000);
  kontrol('dizinlerin mtime\'ı da normalize edildi', dizinZamani === SDE, String(dizinZamani));
  fs.rmSync(d, { recursive: true, force: true });
}

// --- 4) Uçtan uca: iki derleme aynı sha (isteğe bağlı) ---
if (process.env.ARENA_REPROD === '1') {
  const hedef = process.env.ARENA_REPROD_OUT || path.join(os.tmpdir(), 'arena-reprod-iki');
  fs.mkdirSync(hedef, { recursive: true });
  const sha = [];
  for (const etiket of ['a', 'b']) {
    console.log('    derleme ' + etiket + ' … (uzun sürebilir)');
    const r = spawnSync('bash', [BETIK], {
      cwd: KOK,
      env: { ...process.env, SOURCE_DATE_EPOCH: process.env.SOURCE_DATE_EPOCH || '1700000000' },
      encoding: 'utf8',
    });
    const uretilen = path.join(KOK, 'output', 'ArenaAI-x86_64.AppImage');
    if (r.status !== 0 || !fs.existsSync(uretilen)) {
      kontrol('derleme ' + etiket + ' başarılı', false, 'rc=' + r.status);
      sha.push(null);
      continue;
    }
    sha.push(execFileSync('sha256sum', [uretilen], { encoding: 'utf8' }).split(' ')[0]);
  }
  kontrol('iki derleme AYNI sha256 (tekrarlanabilir)', !!sha[0] && sha[0] === sha[1],
    sha.map((s) => String(s).slice(0, 12)).join(' vs '));
} else {
  atla('iki derleme aynı sha256', 'ARENA_REPROD=1 ile koşulur — pahalı');
}

console.log(`SONUÇ: TEKRARLANABİLİR DERLEME (geçen=${gecen}, kalan=${kalan}, atlanan=${atlanan})`);
process.exit(kalan === 0 ? 0 : 1);
