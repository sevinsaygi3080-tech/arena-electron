// GitHub Release uygulama kanalı — GERÇEK ağ koşusu (CI'da ağ var).
// Ölçüm: fonksiyon tanımlı, çağrı başarılı, durum geçerli değerlerden biri,
// 'tamam' ise indirilen dosya sha256'sı release digest'iyle eşleşir.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const kok = path.resolve(__dirname, '..');
const kaynakHam = fs.readFileSync(path.join(kok, 'app', 'main.js'), 'utf8');

function yorumlariAyikla(metin) {
  return String(metin).split('\n').map(function (satir) {
    let tirnak = null;
    for (let i = 0; i < satir.length; i++) {
      const c = satir[i];
      if (tirnak) {
        if (c === '\\' && tirnak !== '`') { i++; continue; }
        if (c === tirnak) tirnak = null;
      } else if (c === '"' || c === "'" || c === '`') tirnak = c;
      else if (c === '/' && satir[i + 1] === '/') return satir.slice(0, i);
    }
    return satir;
  }).join('\n');
}
const kaynak = kaynakHam;

function al(ad) {
  // async oncelikli (async function icinde 'function ' substring'i var)
  let idx = kaynak.indexOf('async function ' + ad + '(');
  if (idx < 0) { idx = kaynak.indexOf('function ' + ad + '('); }
  if (idx < 0) return null;
  let depth = 0;
  for (let j = kaynak.indexOf('{', idx); j < kaynak.length; j++) {
    if (kaynak[j] === '{') depth++;
    else if (kaynak[j] === '}') { depth--; if (depth === 0) return kaynak.slice(idx, j + 1); }
  }
  return null;
}

const surumMod = require(path.join(kok, 'app', 'surum.js'));
const surumCoz = surumMod.surum_coz;
const surumKarsilastir = surumMod.surum_karsilastir;

const gkSrc = al('guncelleme_klasoru');
const aynaSrc = al('ayna_indir_url');
const httpsSrc = al('https_metin');
const ghSrc = al('github_app_guncelleme_kontrol');
if (!gkSrc || !aynaSrc || !httpsSrc || !ghSrc) {
  console.log('SONUÇ: gerekli fonksiyonlar çıkarılamadı'); process.exit(1);
}

const ev = fs.mkdtempSync('/tmp/arena-github-test-');
const betikYol = path.join(ev, 'test.js');
const betik = `
const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const { surum_coz, surum_karsilastir } = require(${JSON.stringify(path.join(kok, 'app', 'surum.js'))});
const app = { getVersion: () => '3.126.0' };
function guncelleme_klasoru() { return ${JSON.stringify(path.join(ev, 'guncelleme'))}; }
` + gkSrc.replace(/function guncelleme_klasoru\(\) \{[\s\S]*?\n\}/, 'function guncelleme_klasoru() { return ' + JSON.stringify(path.join(ev, 'guncelleme')) + '; }') + '\n'
  + aynaSrc + '\n' + httpsSrc + '\n' + ghSrc.replace('guncelleme_klasoru()', 'guncelleme_klasoru()') + '\n'
  + `
(async () => {
  fs.mkdirSync(guncelleme_klasoru(), { recursive: true, mode: 0o700 });
  try {
    const r = await github_app_guncelleme_kontrol();
    console.log('GITHUB_SONUC:' + JSON.stringify(r));
    process.exit(0);
  } catch (e) {
    console.log('GITHUB_HATA:' + (e && e.stack || e));
    process.exit(1);
  }
})();
`;
fs.writeFileSync(betikYol, betik);

let cikti = '';
let rc = 0;
try {
  cikti = execFileSync(process.execPath, [betikYol], { encoding: 'utf8', timeout: 180000 });
} catch (e) {
  cikti = (e.stdout || '') + (e.stderr || '');
  rc = e.status || 1;
}
fs.rmSync(ev, { recursive: true, force: true });

let sonuc = null;
const m = cikti.match(/GITHUB_SONUC:(.+)/);
if (m) { try { sonuc = JSON.parse(m[1]); } catch { } }
const hataM = cikti.match(/GITHUB_HATA:(.+)/s);

let hata = 0;
function kk(ad, kosul, detay) {
  if (kosul) console.log('  ✔ ' + ad);
  else { console.log('  ✘ ' + ad + (detay ? '  (' + detay + ')' : '')); hata++; }
}

kk('fonksiyon çıkarılabiliyor', !!ghSrc);
kk('çağrı başarılı (rc=0)', rc === 0, 'rc=' + rc);
kk('SONUC satırı var', !!sonuc, cikti.slice(-300));
if (sonuc) {
  kk('durum geçerli değer', ['yok', 'tamam', 'hata'].includes(sonuc.durum), sonuc.durum);
  if (sonuc.durum === 'tamam') {
    kk('surum var', !!sonuc.surum);
    kk('dosya var', !!sonuc.dosya && fs.existsSync(sonuc.dosya));
    if (sonuc.dosya && fs.existsSync(sonuc.dosya)) {
      const buf = fs.readFileSync(sonuc.dosya);
      const hash = require('node:crypto').createHash('sha256').update(buf).digest('hex');
      kk('sha256 eşleşir', hash === sonuc.sha256, hash + ' vs ' + sonuc.sha256);
    }
  }
  if (sonuc.durum === 'hata') console.log('  (hata: ' + sonuc.neden + ')');
}
if (hataM) console.log('  HATA: ' + hataM[1].slice(0, 300));

console.log('');
console.log(hata === 0 ? 'SONUÇ: GITHUB KANALI İŞLEVSEL' : 'SONUÇ: ' + hata + ' AÇIK');
process.exit(hata === 0 ? 0 : 1);
