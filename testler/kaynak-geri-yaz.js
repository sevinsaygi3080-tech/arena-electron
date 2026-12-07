#!/usr/bin/env node
// =============================================================================
//  app/main.js düzenlemesini ÜRETİCİ KAYNAĞA (arena-ai-appimage.sh) yazar.
//
//  NEDEN (v3.115 — ölçülen hatа):
//    Üretim kaynağı `arena-ai-appimage.sh` içindeki heredoc'tur; `app/main.js`
//    ÜRETİLEN dosyadır (kaynak-esitle.js heredoc'tan üretir). Yani app/main.js
//    üzerinde yapılan bir düzenleme, kaynak-esitle.js çalıştırıldığında
//    SİLİNİR. Ölçülen olay: v3.115'te altı düzenleme app/main.js'te yapıldı,
//    sonra bir kırma ölçümünde kaynak-esitle.js çalıştı → düzenlemeler
//    kalıcı olarak SİLİNDİ (testler "kaynaktan tik_betigi/email_giris_ac
//    ayıklanamadı" diye kırmızı verdi — yani kayıp sessiz kalmadı, ölçüldü).
//
//  KULLANIM:
//    1) app/main.js'i düzenle
//    2) node testler/kaynak-geri-yaz.js     ← düzenlemeyi kalıcı yapar
//    3) node testler/kaynak-esitle.js        ← app/main.js'i kaynaktan üretir
//    4) node testler/kaynak-test.js          ← eşitlik doğrulanır
//
//  TERS YÖNLÜ ÇALIŞTIRMA (kaynak-esitle.js) ÇALIŞMAZ DÜZENLEMESİ YAPILIR.
// =============================================================================
const fs = require('node:fs');
const path = require('node:path');

const KOK = path.join(__dirname, '..');
const BETIK = path.join(KOK, 'arena-ai-appimage.sh');
const HEDEF = path.join(KOK, 'app', 'main.js');
const PUB = path.join(KOK, 'anahtarlar', 'arena-ai.pub');

function heredocCikar(betikYolu) {
  const satirlar = fs.readFileSync(betikYolu, 'utf8').split('\n');
  const b = satirlar.findIndex((l) => l.startsWith('cat > "$BUILD_CTX/main.js" <<'));
  const e = satirlar.findIndex((l, i) => i > b && l === 'MAINJS');
  if (b < 0 || e < 0) throw new Error('main.js heredoc bulunamadı: ' + betikYolu);
  return { satirlar, b, e };
}

function calistir() {
  if (!fs.existsSync(HEDEF)) throw new Error('app/main.js yok');
  if (!fs.existsSync(PUB)) throw new Error('genel anahtar yok: ' + PUB);

  const anahtar = fs.readFileSync(PUB, 'utf8').split('\n')[1].trim();
  if (!/^RWS[A-Za-z0-9+/=]{50,}$/.test(anahtar)) throw new Error('genel anahtar biçimi geçersiz');

  const { satirlar, b, e } = heredocCikar(BETIK);
  const mevcutGovde = satirlar.slice(b + 1, e).join('\n');
  if (!mevcutGovde.includes('__ARENA_PUBKEY__')) {
    throw new Error('heredoc içinde __ARENA_PUBKEY__ yer tutucusu yok — anahtar gömülü kalmış, yazma yapılmadı');
  }
  if (mevcutGovde.includes(anahtar)) {
    throw new Error('heredoc içinde genel anahtar metni var (yer tutucu kullanılmamış) — yazma yapılmadı');
  }

  // Anahtarı yer tutucuya çevir → YENİ heredoc gövdesi
  const yeni = fs.readFileSync(HEDEF, 'utf8');
  const govde = yeni.split(anahtar).join('__ARENA_PUBKEY__');
  if (!govde.includes('__ARENA_PUBKEY__')) {
    throw new Error('genel anahtar bulunamadı — app/main.js bu sürümün kopyası olabilir');
  }

  // Gövde, heredoc'un "boş satır + MAINJS" kapanışını KORUR: app/main.js
  // '\n' ile bitiyorsa govde de '\n' ile biter → split sonrası son eleman
  // boş satır olur → üretilen dosya da '\n' ile kapanır. (Son satırın
  // atılması dosyayı 1 bayt eksik kapatıyordu.)
  const yeniGovde = govde;
  const yeniSatirlar = [...satirlar.slice(0, b + 1), ...yeniGovde.split('\n'), ...satirlar.slice(e)];

  if (mevcutGovde === yeniGovde) {
    console.log('heredoc zaten güncel (değişiklik yok)');
    return;
  }
  fs.writeFileSync(BETIK, yeniSatirlar.join('\n'));
  console.log('heredoc güncellendi: ' + (e - b - 1) + ' → ' + yeniGovde.split('\n').length + ' satır');
  console.log('  → şimdi: node testler/kaynak-esitle.js && node testler/kaynak-test.js');
}

if (require.main === module) {
  try {
    calistir();
  } catch (e) {
    console.error('✘ ' + ((e && e.message) || e));
    process.exit(1);
  }
}

module.exports = { calistir, heredocCikar };
