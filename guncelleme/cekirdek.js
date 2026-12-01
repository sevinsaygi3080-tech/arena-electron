// BLAKE2b-512 — tek uygulama: guncelleme/blake2b.js
//
// v3.107: burada ayrı bir BigInt kopyası vardı (0.27 MB/s → 114 MB paket
// ~7 DAKİKA). Tek kaynak artık blake2b.js: 32-bit lo/hi, ~5 MB/s, düz Node'da
// yerleşik blake2b512 varsa yerleşik yol. Testler iki yolu da karşılaştırır.
const { blake2b512_saf } = require('./blake2b.js');

// Güncelleme çekirdeği — saf fonksiyonlar (main.js'e taşınacak)
const crypto = require('node:crypto');

// ---- semver ----
function surum_coz(metin) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(metin || '').trim());
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: +m[3], on: m[4] || '' };
}

// SemVer ön-sürüm karşılaştırması: sayısal tanımlayıcılar sayısal,
// sayısal olmayanlar lexikografik karşılaştrılır (beta.9 < beta.10).
function on_karsilastir(a, b) {
  const x = String(a || '').split('.');
  const y = String(b || '').split('.');
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i += 1) {
    if (i >= x.length) return -1;   // daha az tanımlayıcı = daha düşük öncelik
    if (i >= y.length) return 1;
    const p = x[i], q = y[i];
    const pSayi = /^\d+$/.test(p), qSayi = /^\d+$/.test(q);
    if (pSayi && qSayi) {
      const pn = Number(p), qn = Number(q);
      if (pn !== qn) return pn < qn ? -1 : 1;
    } else if (pSayi !== qSayi) {
      return pSayi ? -1 : 1;        // sayısal tanımlayıcı < sayısal olmayan
    } else if (p !== q) {
      return p < q ? -1 : 1;
    }
  }
  return 0;
}

function surum_karsilastir(a, b) {
  const x = surum_coz(a);
  const y = surum_coz(b);
  if (!x || !y) return null;
  for (const k of ['major', 'minor', 'patch']) {
    if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  }
  if (x.on === y.on) return 0;
  if (!x.on) return 1;      // sürüm (release) > ön sürüm
  if (!y.on) return -1;
  return on_karsilastir(x.on, y.on);
}

// ---- minisign ----
// Şema (minisign resmi belgesi):
//   satır1: untrusted comment
//   satır2: base64( "ED" || key_id(8) || ed25519(blake2b512(dosya)) )   -> 74 bayt
//   satır3: trusted comment            (imzalanır, değiştirilemez)
//   satır4: base64( ed25519( sig64 || trusted_comment ) )
function minisign_dogrula(icerikTamponu, imzaMetni, genelAnahtarB64) {
  try {
    const satirlar = String(imzaMetni).split('\n').map((s) => s.trim()).filter(Boolean);
    if (satirlar.length < 4) return { gecerli: false, neden: 'imza dosyası eksik satır' };

    const imza = Buffer.from(satirlar[1], 'base64');
    const guvenliSatir = satirlar[2];
    const genelImza = Buffer.from(satirlar[3], 'base64');

    if (imza.length !== 74) return { gecerli: false, neden: 'imza uzunluğu 74 değil' };
    const algoritma = imza.slice(0, 2).toString();
    if (algoritma !== 'ED') {
      return { gecerli: false, neden: 'yalnız önceden özetlenmiş (ED) kabul edilir' };
    }

    const genel = Buffer.from(String(genelAnahtarB64).trim(), 'base64');
    if (genel.length !== 42) return { gecerli: false, neden: 'genel anahtar uzunluğu 42 değil' };
    if (imza.slice(2, 10).compare(genel.slice(2, 10)) !== 0) {
      return { gecerli: false, neden: 'anahtar kimliği uyuşmuyor' };
    }

    // ham Ed25519 anahtarını SPKI DER'e sar
    const der = Buffer.concat([
      Buffer.from('302a300506032b6570032100', 'hex'),
      genel.slice(10),
    ]);
    const anahtar = crypto.createPublicKey({ key: der, format: 'der', type: 'spki' });

    // 1) içerik imzası: ed25519(blake2b512(dosya))
    const ozet = blake2b512_saf(icerikTamponu);
    if (!crypto.verify(null, ozet, anahtar, imza.slice(10))) {
      return { gecerli: false, neden: 'içerik imzası GEÇERSİZ' };
    }

    // 2) genel imza: ed25519(sig64 || trusted_comment)
    const yorum = guvenliSatir.replace(/^trusted comment:\s*/, '');
    const birlestir = Buffer.concat([imza.slice(10), Buffer.from(yorum, 'utf8')]);
    if (!crypto.verify(null, birlestir, anahtar, genelImza)) {
      return { gecerli: false, neden: 'genel imza GEÇERSİZ' };
    }

    return { gecerli: true, yorum: yorum };
  } catch (e) {
    return { gecerli: false, neden: 'istisna: ' + ((e && e.message) || e) };
  }
}

// ---- manifest ----
function manifest_dogrula(ham) {
  if (!ham || typeof ham !== 'object') return { gecerli: false, neden: 'manifest nesne değil' };
  if (typeof ham.surum !== 'string' || !surum_coz(ham.surum)) {
    return { gecerli: false, neden: 'surum geçersiz' };
  }
  if (typeof ham.dosya !== 'string' || !ham.dosya) {
    return { gecerli: false, neden: 'dosya adı yok' };
  }
  if (/[/\\]|\.\./.test(ham.dosya)) {
    return { gecerli: false, neden: 'dosya adında yol var (path traversal)' };
  }
  if (typeof ham.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(ham.sha256)) {
    return { gecerli: false, neden: 'sha256 geçersiz' };
  }
  return { gecerli: true };
}

function guncelleme_karari(mevcut, manifest) {
  const mv = surum_coz(mevcut);
  if (!mv) return { durum: 'gecersiz', neden: 'mevcut sürüm çözülemedi' };
  if (!manifest || !manifest.surum) return { durum: 'gecersiz', neden: 'manifest yok' };
  const c = surum_karsilastir(manifest.surum, mevcut);
  if (c === null) return { durum: 'gecersiz', neden: 'sürüm karşılaştırılamadı' };
  if (c > 0) return { durum: 'yeni', surum: manifest.surum };
  if (c === 0) return { durum: 'ayni', surum: manifest.surum };
  return { durum: 'eski', surum: manifest.surum };   // sürüm düşürme saldırısı
}

module.exports = { surum_coz, surum_karsilastir, minisign_dogrula, manifest_dogrula, guncelleme_karari, blake2b512_saf };
