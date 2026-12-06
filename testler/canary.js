#!/usr/bin/env node
// arena.ai uyumluluk kanaryası — site sessizce bozuldu mu?
//
// NEDEN: uygulama bir web sayfasını sarmalıyor. arena.ai yönlendirme, bot
// duvarı ya da kimlik akışını değiştirdiğinde uygulama 'açılıyor ama boş'
// kalır ve bunu ancak kullanıcı fark eder. Bu kanarya her gün ölçer.
//
// SINIRI: HTTP katmanını ölçer, sayfa içi JavaScript'i çalıştırmaz.
// Gerçek arayüz sağlığı --selftest ile ölçülür (bkz. derle-kapisi.sh).
//
// ---------------------------------------------------------------------------
// v3.113 — ÖLÇÜM YAPILAMADI / SİTE BOZULDU AYRIMI (önemli düzeltme)
//
// ÖLÇÜLEN KIRILMA: GitHub Actions runner'ı arena.ai'ye istekte 403 + "just a
// moment" (Cloudflare bot duvarı) alıyordu. Kanarya bunu "kanarya sustu
// (UYUMSUZ)" diye RAPORLUYORDU — yani site çalışırken "site bozuldu" sinyali
// üretiyordu (YANLIŞ İBARE). Kırmızı koşuların nedeni uyumluluk değil, runner
// IP'sinin itibarıydı; kullanıcı bu yüzden "arena.ai değişti" diye yanlış
// teşhis koyabiliyordu.
//
// ÜÇÜNCÜ BİR DURUM EKLENDİ — "ölçülemedi" (bot duvarı / 429 / 5xx / ağ hatası):
//   uyumlu      : 2xx + beklenen boyut + bot duvarı yok        → çıkış 0
//   uyumsuz     : 2xx ama sayfa beklenenden küçük/bozuk        → çıkış 1 (GERÇEK sinyal)
//   ÖLÇÜLEMEDİ : duvar/429/5xx/ağ hatası — site hakkında BİR ŞEY ÖLÇÜLEMEZ
//                 → çıkış 78 ve durum=olculemedi (kırmızı değil, UYARI)
// "Ölçüm yoksa yeşil yok" kuralı burada şöyle uygulanır: ölçülemediğinde
// "uyumlu" DENİRMEZ; ama "uyumsuz" da denmez — ölçüm yapılamadı denir.
// İş akışı (canary.yml) bunu ::warning:: + özet olarak görünür kılar.
//
// EK: eşik (ASGARI_BAYT) ölçümle birlikte gelir; CI'da bot duvarı sırasında
// boyut ölçümü anlamsızdır, o yüzden duvar/429/5xx ÖNCE sınıflandırılır.
'use strict';
const HEDEF = process.env.ARENA_URL || 'https://arena.ai';
const ASGARI_BAYT = Number(process.env.ASGARI_BAYT || 20000);
const DENEME = Number(process.env.CANARY_DENEME || 3);
const BEKLEME_MS = Number(process.env.CANARY_BEKLEME_MS || 5000);

// GitHub Actions adımına durumu taşır (workflow kararını buna göre verir).
function durum_yaz(durum) {
  console.log('SONUÇ-DURUM: ' + durum);
  try {
    if (process.env.GITHUB_OUTPUT) {
      require('node:fs').appendFileSync(process.env.GITHUB_OUTPUT, 'durum=' + durum + '\n');
    }
    if (process.env.GITHUB_STEP_SUMMARY) {
      require('node:fs').appendFileSync(process.env.GITHUB_STEP_SUMMARY,
        '### arena.ai kanaryası — **' + durum + '**\n\n' +
        (durum === 'olculemedi'
          ? 'Ölçüm yapılamadı (bot duvarı / erişim kısıtı). Bu, **site bozuldu** anlamına gelmez.\n'
          : durum === 'uyumsuz'
            ? 'Ölçüm yapıldı ve **uyumsuzluk** sinyali alındı.\n'
            : 'Ölçüm yapıldı: **uyumlu**.\n'));
    }
  } catch { }
}

const DUVAR_ISARETLERI = [
  'just a moment',
  'cf-challenge',
  'attention required',
  'access denied',
  'are you a robot',
  'checking your browser',
];

const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

function olc(ad, deger, sinir, ters) {
  const uygun = ters ? deger < sinir : deger >= sinir;
  console.log((uygun ? '✔ ' : '✘ ') + ad + ' = ' + deger);
  return uygun;
}

(async () => {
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
      son = { durum: yanit.status, son: yanit.url, boyut: Buffer.byteLength(govde, 'utf8'), govde };
      sonHata = null;
    } catch (e) {
      son = null;
      sonHata = e.message;
    }

    // Duvar/erişim kısıtı: ölçüm yapılamadı (site hakkında bilgi yok).
    if (son) {
      const kucuk = son.govde.toLowerCase();
      const duvar = DUVAR_ISARETLERI.filter((i) => kucuk.includes(i));
      const engelli = duvar.length > 0 || son.durum === 403 || son.durum === 429 || son.durum >= 500;
      if (!engelli) break;                       // ölçüm yapıldı
      if (deneme < DENEME) {
        console.log('  (' + deneme + '/' + DENEME + ' deneme: ölçüm engellendi — tekrar deneniyor)');
        await bekle(BEKLEME_MS);
      }
    } else {
      if (deneme < DENEME) {
        console.log('  (' + deneme + '/' + DENEME + ' deneme: ağ hatası — tekrar deneniyor)');
        await bekle(BEKLEME_MS);
      }
    }
  }

  console.log('hedef: ' + HEDEF + (son ? '  son adres: ' + son.son : ''));

  // --- Durum 1: HİÇBİR ÖLÇÜM YAPILAMADI ------------------------------------
  if (!son) {
    console.log('✘ istek başarısız: ' + (sonHata || 'bilinmiyor'));
    console.log('SONUÇ: kanarya ÖLÇÜLEMEDİ (ağ hatası) — site uyumluluğu hakkında bilgi YOK');
    durum_yaz('olculemedi');
    process.exit(78);
  }

  const kucuk = son.govde.toLowerCase();
  const duvar = DUVAR_ISARETLERI.filter((i) => kucuk.includes(i));
  const engelli = duvar.length > 0 || son.durum === 403 || son.durum === 429 || son.durum >= 500;

  if (engelli) {
    console.log('✘ ölçüm engellendi: HTTP ' + son.durum +
      (duvar.length ? ' (bot duvarı işareti: ' + duvar.join(', ') + ')' : ''));
    console.log('  Bu, arena.ai\'nin BOZULDUĞU anlamına gelmez — istek (IP itibarı / bot ' +
      'duvarı nedeniyle) sunucuya ulaşmadan engellendi.');
    console.log('  Site hakkında ÖLÇÜLEBİLİR bir bilgi yok; "uyumlu" da "uyumsuz" da denmiyor.');
    console.log('SONUÇ: kanarya ÖLÇÜLEMEDİ (bot duvarı / erişim engeli) — uyumluluk bilinmiyor');
    durum_yaz('olculemedi');
    process.exit(78);
  }

  // --- Durum 2: ÖLÇÜM YAPILDI — uyumlu mu? ---------------------------------
  let gecti = true;
  gecti = olc('HTTP durumu', son.durum, 200) && gecti;
  gecti = olc('yanıt boyutu', son.boyut, ASGARI_BAYT) && gecti;
  console.log('✔ bot duvarı işareti yok');

  if (gecti) {
    console.log('SONUÇ: kanarya ötüyor (uyumlu)');
    durum_yaz('uyumlu');
    process.exit(0);
  }

  console.log('✘ uyumluluk sinyali: HTTP ' + son.durum + ', ' + son.boyut + ' bayt (eşik ' +
    ASGARI_BAYT + ')');
  console.log('SONUÇ: kanarya sustu (UYUMSUZ) — ölçüm yapıldı ve sayfa beklenenden farklı');
  durum_yaz('uyumsuz');
  process.exit(1);
})();
