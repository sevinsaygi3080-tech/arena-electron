// Güncelleme çekirdeği — saf/doğrulama fonksiyonları (tek kaynak).
// app/main.js ve guncelleme/cekirdek.js bunu kullanır.
'use strict';

const crypto = require('node:crypto');
const { blake2b512_saf } = require('./blake2b.js');
const { surum_coz, surum_karsilastir, manifest_dogrula, guncelleme_karari } = require('./surum.js');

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

module.exports = { surum_coz, surum_karsilastir, minisign_dogrula, manifest_dogrula, guncelleme_karari, blake2b512_saf };
