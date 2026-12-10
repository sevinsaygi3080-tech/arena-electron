#!/usr/bin/env node
// Electron sürüm nöbetçisi: sabitlenmiş ELECTRON_SURUM eskiyor mu?
// NEDEN: sürüm betikte sabit. Haftalık nöbetçi, KANALDA daha yeni Electron
// çıkınca sıfırdan farklı döner; güvenlik yaması sessizce beklemez.
// Kullanım: node scripts/electron-surum.js [--guncelle]
//
// v3.119 — ÖLÇÜLEN KAYNAK AYRILIĞI: nöbetçi yalnız npm "latest" okuyordu,
// ama uygulamanın çalışma zamanı kanalı GitHub releases/latest okuyor
// (electron_latest_surum). İkisi ayrışınca nöbetçi "GÜNCEL" derken ürün
// kanalda yeni sürüm görüyordu (ölçüldü: npm latest=45.6.1, GitHub
// latest=45.6.2). Artık karar kaynağı GitHub; npm yalnız bilgi/düşüş
// kanıtıdır. GitHub okunamazsa "GÜNCEL" DENMEZ (ölçülemedi ≠ güncel).
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const BETIK = path.join(__dirname, '..', 'arena-ai-appimage.sh');
const GITHUB_LATEST = 'https://api.github.com/repos/electron/electron/releases/latest';
const NPM_LATEST = 'https://registry.npmjs.org/electron/latest';

function shasumsAdresi(surum) {
  return 'https://github.com/electron/electron/releases/download/v' + surum + '/SHASUMS256.txt';
}

// v3.116 — ÖLÇÜLEN HATA: eski regex yalnız "ELECTRON_SURUM=\"${ELECTRON_SURUM:-<sabit>}\"
// biçimini arıyordu. Betik artık varsayılanı AYRI bir değişkende tutuyor
// (ELECTRON_SURUM_VARSAYILAN="45.4.1") → regex "$ELECTRON_SURUM_VARSAYILAN" gibi
// bir DEĞİŞKEN adını yakalıyor, karşılaştırma yapılamıyor, nöbetçi HER
// seferinde "ölçülemedi" (çıkış 2) diye yanlış alarm veriyordu.
// Ölçüldü: yerel koşu "sabit: $ELECTRON_SURUM_VARSAYILAN ... karşılaştırma
// yapılamadı" (çıkış 2). Artık: önce VARSAYILAN değişkeni, yoksa eski biçim.
function sabitSurumuBul(metin) {
  const v1 = /^ELECTRON_SURUM_VARSAYILAN="([^"]+)"/m.exec(metin);
  if (v1 && /^\d+\.\d+\.\d+$/.test(v1[1].trim())) return { surum: v1[1].trim(), kaynak: 'ELECTRON_SURUM_VARSAYILAN' };
  const v2 = /^ELECTRON_SURUM="\$\{ELECTRON_SURUM:-(\d+\.\d+\.\d+)\}"/m.exec(metin);
  if (v2) return { surum: v2[1].trim(), kaynak: 'ELECTRON_SURUM' };
  return null;
}

function ayristir(s) {
  const p = String(s).replace(/^v/, '').split('.').map((x) => parseInt(x, 10));
  return p.length === 3 && p.every((x) => Number.isFinite(x)) ? p : null;
}
function karsilastir(a, b) {
  const x = ayristir(a), y = ayristir(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

// SHASUMS256.txt satırı: "<64 hex> *electron-v<x.y.z>-linux-x64.zip"
function shaBul(metin, surum) {
  const dosya = 'electron-v' + String(surum).replace(/^v/, '') + '-linux-x64.zip';
  for (const satir of String(metin).split(/\r?\n/)) {
    const m = /^([0-9a-f]{64})[ \t]+\*?([^ \t]+)$/.exec(satir.trim());
    if (m && m[2] === dosya) return m[1];
  }
  return null;
}

// Sürüm + sha çiftini betiğe yazar. Dockerfile ARG varsayılanları da
// güncellenir (önceki hâl: ARG defaults 45.4.1'de çürümüştü; build-arg
// verilmezse yanlış sürüm + sabit sha ile derleme düşerdi).
function metniGuncelle(metin, surum, sha) {
  if (!ayristir(surum)) throw new Error('geçersiz sürüm: ' + surum);
  if (!/^[0-9a-f]{64}$/.test(sha)) throw new Error('geçersiz sha256: ' + sha);
  let yeni = metin;
  const degistir = (desen, uret, ad) => {
    if (!desen.test(yeni)) throw new Error(ad + ' bulunamadı — dosya değiştirilmedi');
    desen.lastIndex = 0;
    yeni = yeni.replace(desen, uret);
  };
  if (/^ELECTRON_SURUM_VARSAYILAN="[^"]+"/m.test(yeni)) {
    degistir(/^ELECTRON_SURUM_VARSAYILAN="[^"]+"/m, () => 'ELECTRON_SURUM_VARSAYILAN="' + surum + '"', 'ELECTRON_SURUM_VARSAYILAN');
  } else {
    degistir(/^ELECTRON_SURUM="\$\{ELECTRON_SURUM:-[^}]+\}"/m, () => 'ELECTRON_SURUM="${ELECTRON_SURUM:-' + surum + '}"', 'ELECTRON_SURUM');
  }
  degistir(/^ELECTRON_SHA256_VARSAYILAN="[^"]+"/m, () => 'ELECTRON_SHA256_VARSAYILAN="' + sha + '"', 'ELECTRON_SHA256_VARSAYILAN');
  degistir(/^ARG ELECTRON_VERSION=[^\s]+$/m, () => 'ARG ELECTRON_VERSION=' + surum, 'Dockerfile ARG ELECTRON_VERSION');
  degistir(/^ARG ELECTRON_SHA256=[^\s]+$/m, () => 'ARG ELECTRON_SHA256=' + sha, 'Dockerfile ARG ELECTRON_SHA256');
  if (yeni === metin) throw new Error('değişiklik üretilmedi');
  return yeni;
}

async function jsonGetir(adres, baslik) {
  const yanit = await fetch(adres, { headers: Object.assign({ accept: 'application/json' }, baslik || {}) });
  if (!yanit.ok) throw new Error('HTTP ' + yanit.status + ' (' + adres + ')');
  return yanit.json();
}

async function githubSonSurum() {
  const veri = await jsonGetir(GITHUB_LATEST, { 'User-Agent': 'ArenaAI-Electron-Channel' });
  const tag = String((veri && veri.tag_name) || '').replace(/^v/, '');
  if (!ayristir(tag)) throw new Error('GitHub latest sürümü çözülemedi: ' + tag);
  if (veri.prerelease === true || veri.draft === true) throw new Error('GitHub latest kararlı değil: ' + tag);
  return tag;
}

async function npmSonSurum() {
  const veri = await jsonGetir(NPM_LATEST);
  const surum = String((veri && veri.version) || '').replace(/^v/, '');
  if (!ayristir(surum)) throw new Error('npm latest sürümü çözülemedi: ' + surum);
  return surum;
}

async function resmiShaBul(surum) {
  const yanit = await fetch(shasumsAdresi(surum));
  if (!yanit.ok) throw new Error('HTTP ' + yanit.status + ' (SHASUMS256.txt v' + surum + ')');
  const sha = shaBul(await yanit.text(), surum);
  if (!sha) throw new Error('SHASUMS256.txt içinde electron-v' + surum + '-linux-x64.zip yok');
  return sha;
}

async function main() {
  let metin;
  try {
    metin = fs.readFileSync(BETIK, 'utf8');
  } catch (e) {
    console.error('betik okunamadı: ' + e.message);
    return 2;
  }
  const bulunan = sabitSurumuBul(metin);
  if (!bulunan) { console.error('ELECTRON_SURUM sabiti bulunamadı'); return 2; }
  const sabit = bulunan.surum;
  const guncelle = process.argv.includes('--guncelle');

  let son = null;
  let githubHata = null;
  try { son = await githubSonSurum(); } catch (e) { githubHata = e; }
  let npm = null;
  try { npm = await npmSonSurum(); } catch { /* bilgi amaçlı; kararı kilitlemez */ }

  if (!son) {
    // Karar kaynağı ölçülemedi. npm daha yeniyse bu ölçülebilir bir
    // eskime kanıtıdır (çıkış 1); değilse "GÜNCEL" DENEMEZ (çıkış 2).
    if (npm && karsilastir(npm, sabit) > 0) {
      console.log('sabit: ' + sabit + ' (' + bulunan.kaynak + ')  npm son: ' + npm);
      console.error('ESKİ (npm) — ' + npm + ' mevcut; GitHub ölçülemedi: ' + githubHata.message);
      return 1;
    }
    console.error('ölçülemedi — GitHub: ' + (githubHata && githubHata.message) + '; npm son: ' + (npm || 'okunamadı'));
    return 2;
  }

  const c = karsilastir(son, sabit);
  console.log('sabit: ' + sabit + ' (' + bulunan.kaynak + ')  github son: ' + son +
    (npm && npm !== son ? '  npm son: ' + npm + ' (kaynaklar ayrışık; karar GitHub)' : ''));
  if (c === null) { console.error('karşılaştırma yapılamadı'); return 2; }
  if (c <= 0) { console.log('GÜNCEL — yapılacak bir şey yok'); return 0; }
  if (!guncelle) {
    console.error('ESKİ — ' + son + ' mevcut. Güncelle: node scripts/electron-surum.js --guncelle');
    return 1;
  }
  let sha;
  try {
    sha = await resmiShaBul(son);
  } catch (e) {
    console.error('resmi sha doğrulanamadı: ' + e.message + ' — hiçbir dosya değiştirilmedi');
    return 2;
  }
  try {
    fs.writeFileSync(BETIK, metniGuncelle(metin, son, sha));
  } catch (e) {
    console.error('güncelleme yapılamadı: ' + e.message);
    return 2;
  }
  console.log('GÜNCELLENDİ -> ' + son + ' sha256 ' + sha.slice(0, 12) + '… (Dockerfile varsayılanları da güncellendi)');
  return 0;
}

if (require.main === module) {
  main()
    .then((kod) => process.exit(kod))
    .catch((e) => { console.error('nöbetçi hatası: ' + e.message); process.exit(2); });
}

module.exports = {
  sabitSurumuBul, ayristir, karsilastir, shaBul, metniGuncelle,
  shasumsAdresi, GITHUB_LATEST, NPM_LATEST,
};
