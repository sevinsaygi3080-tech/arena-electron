// Güncelleme G/Ç katmanı — paket hazırlama, kaynak okuma, atomik yerleştirme.
//
// NEDEN AYRI DOSYA (v3.113): bu üç işlev yalnız `node:fs`/`node:path`/`crypto`
// kullanır; Electron'a bağlı DEĞİLDİR. app/main.js içinde 5.700 satırın arasında
// dururken hem testler onları kaynaktan ayıklamak zorundaydı hem de "hangi
// davranış nerede" sorusu kayboluyordu. Burada:
//   * doğrulama zinciri -> ./guncelleme-cekirdek.js (minisign + manifest + karar)
//   * disk işleri       -> bu dosya
// app/main.js ve guncelleme/akis.js bu dosyayı kullanır; DAVRANIŞ değişmedi.
//
// GÜVENLİK KURALLARI (korunur):
//   * .part'a kopyala -> sha256 -> minisign -> imzalı sürüm == manifest sürümü
//   * atomik yerleştirme: ÖNCE .bak, SONRA rename; hata olursa geri al
//   * disk doluysa kopyalamaya BAŞLAMADAN net hata (yarım .part bırakma)
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { minisign_dogrula, manifest_dogrula, surum_coz } = require('./guncelleme-cekirdek.js');

// Gömülü genel anahtar derleme sırasında main.js'te doldurulur; modül kendi
// kopyasını taşımaz (tek kaynak). main.js açılışta bir kez ayarlar.
let VARSAYILAN_ANAHTAR = '';
function genel_anahtar_ayarla(anahtar) { VARSAYILAN_ANAHTAR = String(anahtar || ''); }
function genel_anahtar() { return VARSAYILAN_ANAHTAR; }

// Kaynak klasördeki imzalı manifesti okur.
// durum: 'var' | 'yok' | 'hata'
function guncelleme_kaynagi_oku(klasor, anahtarArg) {
  const anahtar = anahtarArg || VARSAYILAN_ANAHTAR;
  try {
    const manifestYolu = path.join(klasor, 'guncelleme.json');
    const imzaYolu = manifestYolu + '.minisig';
    // v3.109 — ÖLÇÜLDÜ (kullanıcı ekranı, 3.108.0): klasör VAR ve içinde
    // Electron zip'leri varken günlük "yerel klasör yok" diyordu — durum:'yok'
    // her halde aynı cümleyi kuruyordu. Artık klasörün gerçek hâli yazılır.
    if (!fs.existsSync(manifestYolu)) {
      const klasorVar = fs.existsSync(klasor);
      let icerik = '';
      if (klasorVar) {
        try {
          const adlar = fs.readdirSync(klasor).filter((a) => !a.startsWith('.'));
          if (adlar.length) icerik = ' — içeride: ' + adlar.slice(0, 4).join(', ') + (adlar.length > 4 ? ' (+' + (adlar.length - 4) + ')' : '');
        } catch { }
      }
      return { durum: 'yok', neden: klasorVar ? ('klasör VAR ama imzalı guncelleme.json yok' + icerik) : 'klasör yok: guncelleme.json bulunamadı' };
    }
    if (!fs.existsSync(imzaYolu)) return { durum: 'yok', neden: 'manifest var ama imzası (guncelleme.json.minisig) yok' };

    // v3.59 — TOCTOU: manifest DAHA ÖNCE iki kez okunuyordu — bir kez JSON.parse
    // için, bir kez imza doğrulaması için. Arada dosya değiştirilirse İMZALANAN
    // BAYTLAR ile KULLANILAN VERİ farklı olur. Artık TEK okuma: aynı tampon hem
    // imzaya hem JSON'a gider.
    const manifestTamponu = fs.readFileSync(manifestYolu);
    const ham = manifestTamponu.toString('utf8');
    const nesne = JSON.parse(ham);          // istisna aşağıda yakalanır

    // Manifestin KENDİSİ de imzalı olmalı: imza, dosyadaki BAYTLAR üzerinden.
    const imzaMetni = fs.readFileSync(imzaYolu, 'utf8');
    const im = minisign_dogrula(manifestTamponu, imzaMetni, anahtar);
    if (!im.gecerli) return { durum: 'hata', neden: 'manifest imzası: ' + im.neden };

    const md = manifest_dogrula(nesne);
    if (!md.gecerli) return { durum: 'hata', neden: 'manifest geçersiz: ' + md.neden };

    return { durum: 'var', manifest: nesne, manifestYolu, imzaYolu };
  } catch (e) {
    return { durum: 'hata', neden: 'kaynak okunamadı: ' + ((e && e.message) || e) };
  }
}

// Paketi .part'a kopyala, doğrula. ATOMİK YERLEŞTİRME YAPMAZ.
function guncelleme_paketi_hazirla(kaynak, manifest, hedefKlasor, genelAnahtarArg) {
  // genelAnahtarArg yalnız --selftest içinde verilir (geçici test anahtarı).
  // Üretimde her zaman gömülü anahtar kullanılır.
  const anahtar = genelAnahtarArg || VARSAYILAN_ANAHTAR;
  try {
    const kaynakDosya = path.join(kaynak, manifest.dosya);
    if (!fs.existsSync(kaynakDosya)) {
      return { basarili: false, neden: 'paket dosyası yok: ' + manifest.dosya };
    }
    const imzaDosya = kaynakDosya + '.minisig';
    if (!fs.existsSync(imzaDosya)) {
      return { basarili: false, neden: 'paket imzası yok (.minisig)' };
    }

    const gecici = path.join(hedefKlasor, manifest.dosya + '.part');
    fs.mkdirSync(hedefKlasor, { recursive: true, mode: 0o700 });

    // v3.112 — ÖN DENETİM: disk doluysa kopya yarıda kalıp "ENOSPC" gibi
    // anlaşılmaz bir hata veriyordu (ölçüldü: kaos testinde temizleniyordu ama
    // kullanıcıya neden gösterilmiyordu). Gereken yer = paket boyu + AppImage
    // yedeği (atomik yerleştirme hedefi .bak'a taşır) + %10 pay.
    try {
      const st = fs.statfsSync ? fs.statfsSync(hedefKlasor) : null;
      if (st) {
        const bosBayt = Number(st.bavail) * Number(st.bsize);
        const paketBayt = fs.statSync(kaynakDosya).size;
        let kuruluBayt = 0;
        try { kuruluBayt = fs.statSync(hedefKlasor + '/ArenaAI-x86_64.AppImage').size; } catch { }
        const gerekli = Math.ceil((paketBayt + kuruluBayt) * 1.1);
        if (bosBayt < gerekli) {
          return { basarili: false,
            neden: 'disk yetersiz: ' + Math.round(gerekli / 1048576) + ' MB gerekli, ' +
              Math.round(bosBayt / 1048576) + ' MB boş (' + hedefKlasor + ')' };
        }
      }
    } catch { /* statfs yoksa/başarısızsa denetim atlanır, kopya yine denenir */ }

    // v3.113 — AYRI hata mesajı: kopyalama (disk/izin) ile doğrulama hataları
    // karışmasın. Önceden hepsi "hazırlama:" ile dönüyordu ve kullanıcı izin
    // sorununu "bozuk paket" sanıyordu.
    try {
      fs.copyFileSync(kaynakDosya, gecici);
    } catch (e) {
      return { basarili: false, neden: 'kopyalanamadı: ' + ((e && e.message) || e) };
    }

    const icerik = fs.readFileSync(gecici);

    // 1) sha256
    const sha = crypto.createHash('sha256').update(icerik).digest('hex');
    if (sha !== manifest.sha256) {
      try { fs.unlinkSync(gecici); } catch { }
      return { basarili: false, neden: 'sha256 UYUŞMUYOR' };
    }

    // 2) minisign
    const im = minisign_dogrula(icerik, fs.readFileSync(imzaDosya, 'utf8'), anahtar);
    if (!im.gecerli) {
      try { fs.unlinkSync(gecici); } catch { }
      return { basarili: false, neden: 'imza: ' + im.neden };
    }

    // 3) imzalı yorumdaki sürüm ile manifest sürümü aynı mı?
    const m = /surum:([0-9A-Za-z.+-]+)/.exec(im.yorum || '');
    if (m && surum_coz(m[1]) && m[1] !== manifest.surum) {
      try { fs.unlinkSync(gecici); } catch { }
      return { basarili: false, neden: 'imzalı sürüm (' + m[1] + ') manifest sürümüyle (' + manifest.surum + ') uyuşmuyor' };
    }

    return { basarili: true, gecici, icerikBoyu: icerik.length, imzaYorumu: im.yorum };
  } catch (e) {
    return { basarili: false, neden: 'hazırlama: ' + ((e && e.message) || e) };
  }
}

// Atomik yerleştirme: ÖNCE .bak, SONRA rename. Hata olursa geri al.
function guncelleme_atomik_yerlestir(gecici, hedef) {
  const yedek = hedef + '.bak';
  try {
    if (fs.existsSync(hedef)) fs.renameSync(hedef, yedek);
    fs.renameSync(gecici, hedef);
    fs.chmodSync(hedef, 0o755);
    return { basarili: true, yedek };
  } catch (e) {
    try {
      if (!fs.existsSync(hedef) && fs.existsSync(yedek)) fs.renameSync(yedek, hedef);
    } catch { }
    return { basarili: false, neden: 'yerleştirme: ' + ((e && e.message) || e) };
  }
}

module.exports = {
  guncelleme_kaynagi_oku,
  guncelleme_paketi_hazirla,
  guncelleme_atomik_yerlestir,
  genel_anahtar_ayarla,
  genel_anahtar,
};
