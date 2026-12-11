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

// ---------------------------------------------------------------------------
// v3.121 — TIKLANABİLİR "GÜNCELLEME VAR" BİLDİRİMİ: saf karar parçaları.
//
// ÖLÇÜLEN BOŞLUK (kullanıcı gözlemi, v3.120): masaüstünde "güncelleme var"
// uyarısı YOK; bildirim yalnız kurulum BİTTİKTEN SONRA çıkıyordu ve
// tıklamak pencere geometrisini korumadan yeniden başlatıyordu.
// Bu dört saf işlev kararı ölçülebilir hale getirir (ağ/Electron gerekmez).
// ---------------------------------------------------------------------------

// 'kanal:sürüm' — bildirim tekrarı (spam) korumasının anahtarı.
function guncelleme_bildirim_anahtari(kanal, surum) {
  return String(kanal == null ? '' : kanal) + ':' + String(surum == null ? '' : surum);
}

// Bu anahtar için bildirim gösterilmeli mi? (koleksiyon Set ya da dizi olabilir)
function guncelleme_bildirim_gerekiyor(bildirilenler, anahtar) {
  if (!bildirilenler) return true;
  if (typeof bildirilenler.has === 'function') return !bildirilenler.has(anahtar);
  if (Array.isArray(bildirilenler)) return bildirilenler.indexOf(anahtar) < 0;
  return true;
}

// Aynı sürüm bu oturumda zaten kuruldu mu? (periyodik denetimde tekrar
// kurulum — 100+ MB yeniden yazma — olmasın)
function guncelleme_tekrar_kurulum_gerekli(kurulduSurum, hedefSurum) {
  if (hedefSurum == null || hedefSurum === '') return true;
  if (kurulduSurum == null || kurulduSurum === '') return true;
  return String(kurulduSurum) !== String(hedefSurum);
}

// Bildirim tıklaması kararı: 'kur' | 'devir' | 'yok'
//   devirBekliyor  : kurulum bitti, devir sırası bekliyor
//   kurulumGerekli : kurulum henüz yapılmadı (önce kur, sonra devir)
function guncelleme_tiklama_karari(devirBekliyor, kurulumGerekli) {
  if (kurulumGerekli === true) return 'kur';
  if (devirBekliyor === true) return 'devir';
  return 'yok';
}

// Yeniden başlatma DÖNGÜSÜ var mı?
//   isaretSurum  : daha önce kurulan sürüm (kalıcı işaret)
//   calisanSurum : şu an çalışan uygulamanın sürümü
//   paketSurum   : kurulacak paketin sürümü
// Döngü şartı: paket zaten kurulmuş (işaret == paket) AMA çalışan sürüm
// pakettekiyle uyuşmuyor → kur → devir → aynı sürüm → kur → devir… sonsuz.
function guncelleme_dongusu_var(isaretSurum, calisanSurum, paketSurum) {
  if (!isaretSurum || !paketSurum) return false;
  if (String(isaretSurum) !== String(paketSurum)) return false;
  return String(calisanSurum) !== String(paketSurum);
}

module.exports = { surum_coz, surum_karsilastir, minisign_dogrula, manifest_dogrula, guncelleme_karari, blake2b512_saf,
  guncelleme_bildirim_anahtari, guncelleme_bildirim_gerekiyor, guncelleme_tekrar_kurulum_gerekli, guncelleme_tiklama_karari,
  guncelleme_dongusu_var };
