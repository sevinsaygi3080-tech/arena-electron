#!/usr/bin/env node
// arena.ai uyumluluk kanaryası — site sessizce bozuldu mu?
//
// NEDEN: uygulama bir web sayfasını sarmalıyor. arena.ai yönlendirme, bot
// duvarı ya da kimlik akışını değiştirdiğinde uygulama 'açılıyor ama boş'
// kalır ve bunu ancak kullanıcı fark eder. Bu kanarya her gün ölçer.
//
// SINIRI: HTTP katmanını ölçer, sayfa içi JavaScript'i çalıştırmaz.
// Gerçek arayüz sağlığı --selftest ile ölçülür (bkz. derle-kapisi.sh).
'use strict';
const HEDEF = process.env.ARENA_URL || 'https://arena.ai';
const ASGARI_BAYT = Number(process.env.ASGARI_BAYT || 20000);

const DUVAR_ISARETLERI = [
  'just a moment',
  'cf-challenge',
  'attention required',
  'access denied',
  'are you a robot',
];

function olc(ad, deger, sinir, ters) {
  const uygun = ters ? deger < sinir : deger >= sinir;
  console.log((uygun ? '✔ ' : '✘ ') + ad + ' = ' + deger);
  return uygun;
}

(async () => {
  let sonuc;
  try {
    const yanit = await fetch(HEDEF, {
      redirect: 'follow',
      headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) ArenaAI-canary/1.0' },
    });
    const govde = await yanit.text();
    sonuc = { durum: yanit.status, son: yanit.url, boyut: Buffer.byteLength(govde, 'utf8'), govde };
  } catch (e) {
    console.error('✘ istek başarısız: ' + e.message);
    process.exit(1);
  }

  let gecti = true;
  console.log('hedef: ' + HEDEF + '  son adres: ' + sonuc.son);
  gecti = olc('HTTP durumu', sonuc.durum, 200) && gecti;
  gecti = olc('yanıt boyutu', sonuc.boyut, ASGARI_BAYT) && gecti;

  const kucuk = sonuc.govde.toLowerCase();
  const duvar = DUVAR_ISARETLERI.filter((i) => kucuk.includes(i));
  if (duvar.length) {
    console.log('✘ bot duvarı işareti: ' + duvar.join(', '));
    gecti = false;
  } else {
    console.log('✔ bot duvarı işareti yok');
  }

  console.log('SONUÇ: ' + (gecti ? 'kanarya ötüyor (uyumlu)' : 'kanarya sustu (UYUMSUZ)'));
  process.exit(gecti ? 0 : 1);
})();
