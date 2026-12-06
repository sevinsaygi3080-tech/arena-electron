// SemVer + güncelleme karar/manifest mantığı — tek kaynak (app ve guncelleme bunu kullanır).
'use strict';

function surum_coz(metin) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(metin || '').trim());
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: +m[3], on: m[4] || '' };
}

// SemVer ön-sürüm karşılaştırması: sayısal tanımlayıcılar sayısal,
// sayısal olmayanlar lexikografik karşılaştırılır (beta.9 < beta.10).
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

module.exports = { surum_coz, surum_karsilastir, on_karsilastir, manifest_dogrula, guncelleme_karari };
