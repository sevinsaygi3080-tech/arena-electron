// Güncelleme akışı — yerel klasör kaynağı (ağ YOK)
// "Yayınlanmayacak" kararı: güncelleme paketleri yerel bir klasörden gelir.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { minisign_dogrula, manifest_dogrula, guncelleme_karari, surum_coz } = require('./cekirdek.js');

function kaynagi_oku(klasor) {
  const manifestYolu = path.join(klasor, 'guncelleme.json');
  const imzaYolu = manifestYolu + '.minisig';
  if (!fs.existsSync(manifestYolu)) return { durum: 'yok', neden: 'guncelleme.json bulunamadı' };
  if (!fs.existsSync(imzaYolu)) return { durum: 'yok', neden: 'manifest imzası yok' };
  let ham;
  try { ham = fs.readFileSync(manifestYolu, 'utf8'); }
  catch (e) { return { durum: 'hata', neden: 'manifest okunamadı' }; }
  let nesne;
  try { nesne = JSON.parse(ham); }
  catch { return { durum: 'hata', neden: 'manifest JSON değil' }; }

  const md = manifest_dogrula(nesne);
  if (!md.gecerli) return { durum: 'hata', neden: 'manifest geçersiz: ' + md.neden };
  return { durum: 'var', manifest: nesne, manifestYolu, imzaYolu };
}

// İndirme: kaynak klasörden .part'a KOPYALA, doğrula, sonra atomik yerleştir.
// (yerel kopya olduğu için "delta" anlamsız; yine de .part + atomik rename korunur)
function paketi_hazirla(kaynak, manifest, hedefKlasor, genelAnahtar) {
  const kaynakDosya = path.join(kaynak, manifest.dosya);
  if (!fs.existsSync(kaynakDosya)) {
    return { basarili: false, neden: 'paket dosyası yok: ' + manifest.dosya };
  }
  const imzaDosya = kaynakDosya + '.minisig';
  if (!fs.existsSync(imzaDosya)) {
    return { basarili: false, neden: 'paket imzası yok (.minisig)' };
  }

  const gecici = path.join(hedefKlasor, manifest.dosya + '.part');

  // v3.112 — ÖN DENETİM: disk doluysa kopya yarıda kalıp anlaşılmaz bir ENOSPC
  // veriyordu. Gereken yer = paket boyu + kurulu AppImage (atomik yerleştirme
  // hedefi .bak'a taşır) + %10 pay.
  try {
    if (typeof fs.statfsSync === 'function') {
      const st = fs.statfsSync(hedefKlasor);
      const bosBayt = Number(st.bavail) * Number(st.bsize);
      const paketBayt = fs.statSync(kaynakDosya).size;
      let kuruluBayt = 0;
      try { kuruluBayt = fs.statSync(path.join(hedefKlasor, 'ArenaAI-x86_64.AppImage')).size; } catch { }
      const gerekli = Math.ceil((paketBayt + kuruluBayt) * 1.1);
      if (bosBayt < gerekli) {
        return { basarili: false,
          neden: 'disk yetersiz: ' + Math.round(gerekli / 1048576) + ' MB gerekli, ' +
            Math.round(bosBayt / 1048576) + ' MB boş (' + hedefKlasor + ')' };
      }
    }
  } catch { /* statfs yoksa/başarısızsa denetim atlanır, kopya yine denenir */ }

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

  // 2) minisign (ayrı anahtar — sunucudan bağımsız)
  const imzaMetni = fs.readFileSync(imzaDosya, 'utf8');
  const im = minisign_dogrula(icerik, imzaMetni, genelAnahtar);
  if (!im.gecerli) {
    try { fs.unlinkSync(gecici); } catch { }
    return { basarili: false, neden: 'imza: ' + im.neden };
  }

  // 3) trusted comment içindeki sürüm, manifest sürümüyle aynı mı?
  //    (imzalı alan — manifest ile oynanamaz)
  const m = /surum:([0-9A-Za-z.+-]+)/.exec(im.yorum || '');
  if (m && surum_coz(m[1]) && surum_coz(m[1]) && m[1] !== manifest.surum) {
    try { fs.unlinkSync(gecici); } catch { }
    return { basarili: false, neden: 'imzalı sürüm (' + m[1] + ') manifest sürümüyle (' + manifest.surum + ') uyuşmuyor' };
  }

  return { basarili: true, gecici, icerikBoyu: icerik.length, imzaYorumu: im.yorum };
}

// Atomik yerleştirme: ÖNCE .bak yedeği, SONRA rename.
// Çalışan süreç eski inode'u tutmaya devam eder (ölçüldü) — güvenli.
function atomik_yerlestir(gecici, hedef) {
  const yedek = hedef + '.bak';
  try {
    if (fs.existsSync(hedef)) fs.renameSync(hedef, yedek);
    fs.renameSync(gecici, hedef);
    fs.chmodSync(hedef, 0o755);
    return { basarili: true, yedek };
  } catch (e) {
    // geri alma
    try {
      if (!fs.existsSync(hedef) && fs.existsSync(yedek)) fs.renameSync(yedek, hedef);
    } catch { }
    return { basarili: false, neden: 'yerleştirme: ' + ((e && e.message) || e) };
  }
}

module.exports = { kaynagi_oku, paketi_hazirla, atomik_yerlestir };
