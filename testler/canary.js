#!/usr/bin/env node
// arena.ai uyumluluk kanaryası — site sessizce bozuldu mu?
//
// NEDEN: uygulama bir web sayfasını sarmalıyor. arena.ai yönlendirme, bot
// duvarı ya da kimlik akışını değiştirdiğinde uygulama 'açılıyor ama bozuk'
// kalır ve bunu ancak kullanıcı fark eder. Bu kanarya her gün ölçer.
//
// SINIRI: HTTP katmanını ölçer, sayfa içi JavaScript'i çalıştırmaz.
// Gerçek arayüz sağlığı --selftest ile ölçülür (bkz. derle-kapisi.sh).
//
// ---------------------------------------------------------------------------
// v3.113 — ÜÇ DURUM: "ölçülemedi" ayrıldı (ve YANLIŞ ihbar düzeldi)
//
// ÖLÇÜLEN KIRILMA: GitHub runner'ı arena.ai'den 403 + "just a moment"
// (Cloudflare bot duvarı) alıyordu; kanarya bunu "kanarya sustu (UYUMSUZ)"
// diye bildiriyordu — yani site çalışırken "site bozuldu" sinyali üretiyordu
// (YANLIŞ İBARE, her gün kırmızı).
//
//   uyumlu (0)      : 2xx + beklenen boyut + bot duvarı yok
//   uyumsuz (1)     : ölçüm yapıldı, sayfa beklenenden farklı → GERÇEK sinyal
//   ÖLÇÜLEMEDİ (78) : bot duvarı / 429 / 5xx / ağ hatası → site hakkında bilgi
//                     YOK. "uyumlu" da "uyumsuz" da denmez.
//
// TASARIM (v3.113, basitleştirilmiş): sınıflandırma SAF bir fonksiyondur
// (siniflandir) → ağ olmadan, saniyeler içinde birim testiyle ölçülür
// (testler/canary-test.js). GitHub'a özel çıktı/özet üretme ve YAML'da
// karar verme mekaniği YOK: durum çıkış koduyla taşınır, mesaj logda durur
// ("::warning::" ile Actions'a da görünür).
'use strict';

const HEDEF = process.env.ARENA_URL || 'https://arena.ai';
const ASGARI_BAYT = Number(process.env.ASGARI_BAYT || 20000);
const DENEME = Number(process.env.CANARY_DENEME || 3);
const BEKLEME_MS = Number(process.env.CANARY_BEKLEME_MS || 5000);

const DUVAR_ISARETLERI = [
  'just a moment',
  'cf-challenge',
  'attention required',
  'access denied',
  'are you a robot',
  'checking your browser',
];

// ---------------------------------------------------------------------------
// SAF SINIFLANDIRICI — ağ yok, test edilebilir.
// girdi : { durum: HTTP kodu, govde: metin }
// çıktı: { durum: 'uyumlu'|'uyumsuz'|'olculemedi', neden: string }
function siniflandir(yanit, esikBayt) {
  // Yanıt hiç yok → ağ hatası → ölçüm yapılamadı (site hakkında bilgi YOK).
  if (!yanit) return { durum: 'olculemedi', neden: 'yanıt yok (ağ hatası)' };
  const govde = String((yanit && yanit.govde) || '');
  const boyut = Buffer.byteLength(govde, 'utf8');
  const durum = Number((yanit && yanit.durum) || 0);
  const kucuk = govde.toLowerCase();
  const duvar = DUVAR_ISARETLERI.filter((i) => kucuk.includes(i));

  // 1) Ölçüm engellendi mi? (bot duvarı / 403 / 429 / 5xx)
  if (duvar.length) return { durum: 'olculemedi', neden: 'bot duvarı işareti: ' + duvar.join(', ') };
  if (durum === 403 || durum === 429) return { durum: 'olculemedi', neden: 'HTTP ' + durum + ' (erişim kısıtı)' };
  if (durum >= 500) return { durum: 'olculemedi', neden: 'HTTP ' + durum + ' (sunucu hatası)' };

  // 2) Ölçüm yapıldı — sayfa beklenenden mi?
  if (durum < 200 || durum >= 300) return { durum: 'uyumsuz', neden: 'HTTP ' + durum };
  if (boyut < esikBayt) return { durum: 'uyumsuz', neden: boyut + ' bayt (eşik ' + esikBayt + ')' };
  return { durum: 'uyumlu', neden: 'HTTP ' + durum + ', ' + boyut + ' bayt' };
}

const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

async function olc() {
  let son = null;
  let sonHata = null;
  for (let deneme = 1; deneme <= Math.max(1, DENEME); deneme += 1) {
    try {
      const yanit = await fetch(HEDEF, {
        redirect: 'follow',
        headers: {
          'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) ArenaAI-canary/1.0',
          'accept': 'text/html,application/xhtml+xml,*/*;q=0.8',
          'accept-language': 'tr-TR,tr;q=0.9,en;q=0.8',
        },
      });
      const govde = await yanit.text();
      son = { durum: yanit.status, son: yanit.url, govde };
      sonHata = null;
    } catch (e) {
      son = null;
      sonHata = e.message;
    }

    // Engellenmediyse ölçüm tamamlandı; engellendiyse tekrar dene.
    const sinif = son ? siniflandir(son, ASGARI_BAYT) : { durum: 'olculemedi' };
    if (sinif.durum !== 'olculemedi') break;
    if (deneme < DENEME) {
      console.log('  (' + deneme + '/' + DENEME + '. deneme: ölçüm engellendi — tekrar deneniyor)');
      await bekle(BEKLEME_MS);
    }
  }
  return { son, sonHata };
}

async function main() {
  const { son, sonHata } = await olc();
  console.log('hedef: ' + HEDEF + (son ? '  son adres: ' + son.son : ''));

  if (!son) {
    console.log('✘ istek başarısız: ' + (sonHata || 'bilinmiyor'));
    console.log('SONUÇ: kanarya ÖLÇÜLEMEDİ (ağ hatası) — site uyumluluğu hakkında bilgi YOK');
    process.exit(78);
  }

  const sinif = siniflandir(son, ASGARI_BAYT);
  console.log((sinif.durum === 'uyumlu' ? '✔ ' : sinif.durum === 'uyumsuz' ? '✘ ' : '⚠ ') +
    'ölçüm: ' + sinif.neden);

  if (sinif.durum === 'olculemedi') {
    console.log('  Bu, arena.ai\'nin BOZULDUĞU anlamına gelmez — istek sunucuya ulaşmadan ' +
      'engellendi. "uyumlu" da "uyumsuz" da denmiyor.');
    console.log('::warning::arena.ai kanaryası ÖLÇÜLEMEDİ (' + sinif.neden +
      ') — site bozulduğu söylenemez, uyumluluk bu koşuda bilinmiyor.');
    console.log('SONUÇ: kanarya ÖLÇÜLEMEDİ — uyumluluk bilinmiyor');
    process.exit(78);
  }
  if (sinif.durum === 'uyumsuz') {
    console.log('SONUÇ: kanarya sustu (UYUMSUZ) — ölçüm yapıldı ve sayfa beklenenden farklı');
    process.exit(1);
  }
  console.log('SONUÇ: kanarya ötüyor (uyumlu)');
  process.exit(0);
}

if (require.main === module) {
  main().catch((e) => {
    console.error('✘ kanarya çöktü: ' + ((e && e.stack) || e));
    process.exit(78);
  });
} else {
  module.exports = { siniflandir, DUVAR_ISARETLERI };
}
