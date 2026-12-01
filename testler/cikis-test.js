#!/usr/bin/env node
// =============================================================================
//  ÇIKIŞ TESTİ (v3.45) — "oturum her açılışta kayboluyor" sınıfı
//
//  GERÇEK HATA: before-quit içinde `cookies.flushStore()` çağrılıyor ama
//  await EDİLMİYORDU (Promise döner). app.quit() hemen devam eder, süreç
//  yazma tamamlanmadan ölür → çerezler diske yazılmaz → giriş kaybolur.
//
//  Bu test hem yapıyı hem DAVRANIŞI ölçer: çıkış mantığını ayıklayıp
//  sahte bir app/session ile çalıştırır, sıralamayı doğrular.
// =============================================================================
const fs = require('node:fs');
const path = require('node:path');

const kHam = fs.readFileSync(path.join(__dirname, '..', 'app', 'main.js'), 'utf8');

function yorumlari_ayikla(metin) {
  return String(metin).split('\n').map(function (satir) {
    let tirnak = null;
    for (let i = 0; i < satir.length; i++) {
      const c = satir[i];
      if (tirnak) {
        if (c === '\\' && tirnak !== '`') { i++; continue; }
        if (c === tirnak) tirnak = null;
      } else if (c === '"' || c === "'" || c === '`') {
        tirnak = c;
      } else if (c === '/' && satir[i + 1] === '/') {
        return satir.slice(0, i);
      }
    }
    return satir;
  }).join('\n');
}
const k = yorumlari_ayikla(kHam);

function al(ad) {
  const b = k.indexOf('function ' + ad + '(');
  if (b < 0) return null;
  let d = 0;
  for (let j = k.indexOf('{', b); j < k.length; j++) {
    if (k[j] === '{') d++; else if (k[j] === '}') { d--; if (d === 0) return k.slice(b, j + 1); }
  }
}

let hata = 0, toplam = 0;
const kk = (ad, ok, ek) => {
  toplam++;
  if (!ok) hata++;
  console.log((ok ? '  ✔ ' : '  ✘ ') + ad + (ok ? '' : '  ' + (ek || '')));
};
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // ===========================================================================
  // 1) YAPI: flushStore await ediliyor mu, çıkış erteleniyor mu
  // ===========================================================================
  console.log('  --- 1) çıkış kancası yapısı ---');
  const yazFn = al('cikista_cerezleri_yaz');
  const kancaFn = al('cikis_kancasi_kur');
  kk('cikista_cerezleri_yaz fonksiyonu var', !!yazFn);
  kk('cikis_kancasi_kur fonksiyonu var', !!kancaFn);

  kk('çerez yazımı Promise olarak dönüyor', !!yazFn && /return\s+Promise\.resolve/.test(yazFn));
  kk('yazma hatası yutulmuyor (günlüğe yazılıyor)', !!yazFn && /gl\(/.test(yazFn));
  kk('çıkış preventDefault ile erteleniyor', !!kancaFn && /preventDefault/.test(kancaFn));
  kk('yazma bitince app.quit yeniden çağrılıyor', !!kancaFn && /app\.quit\(\)/.test(kancaFn));
  kk('güvenlik zaman aşımı var (uygulama kilitlenmesin)',
    !!kancaFn && /setTimeout/.test(kancaFn) && /CIKIS_YAZMA_ZAMAN_ASIMI_MS/.test(kancaFn));
  kk('zaman aşımı 1500 ms', /CIKIS_YAZMA_ZAMAN_ASIMI_MS\s*=\s*1500/.test(k));
  kk('tek seferlik bayrak var (sonsuz döngü yok)',
    !!kancaFn && /cikis_yazimi_tamam/.test(kancaFn));

  // ESKİ HATA geri gelmesin: await edilmeyen çıplak flushStore
  const ciplak = [];
  const satirlar = k.split('\n');
  for (let i = 0; i < satirlar.length; i++) {
    const l = satirlar[i];
    if (/flushStore\(\)/.test(l) && !/Promise\.resolve/.test(l) && !/await/.test(l)) {
      // setTimeout/then içinde olabilir — yine de çıplak çağrı sayılır
      ciplak.push((i + 1) + ': ' + l.trim().slice(0, 60));
    }
  }
  kk('await/Promise edilmeyen çıplak flushStore YOK', ciplak.length === 0, ciplak.join(' | '));

  kk('before-quit kancası kuruluyor', /cikis_kancasi_kur\(\);/.test(k));
  kk('önceki bozuk before-quit kaldı mı',
    !/app\.on\('before-quit',\s*\(\)\s*=>\s*\{[\s\S]{0,120}flushStore/.test(k));

  // --- v3.104: SİNYAL İŞLEYİCİSİ app.whenReady() SONRASINDA kurulmalı ---
  // ÖLÇÜM: Sinyal işleyicisi modül yüklenirken kurulduğunda Electron onu
  // SESSİZCE yok sayıyordu: SIGTERM gönderildi, uygulama 20 sn sonra hâlâ
  // yaşıyordu, günlükte "sinyal alındı" satırı yoktu. Aynı kod
  // app.whenReady() içinde kurulunca işleyici çağrılıyor ve süreç kapanıyor.
  // Bu, güncelleme sonrası devri de kilitliyordu.
  kk('sinyal işleyici fonksiyonu tanımlı',
    /function sinyal_isleyicilerini_kur\(\)/.test(k));
  // Çağrı, app.whenReady() BLOĞUNUN İÇİNDE olmalı (satır tabanlı ölçüm:
  // whenReady satırı bulunur, blok kapanışına kadar taranır).
  const kodSatirlari = k.split('\n');
  // TÜM app.whenReady() bloklarını tara: çağrı herhangi birinde olabilir.
  let cagriVar = false;
  for (let i = 0; i < kodSatirlari.length && !cagriVar; i++) {
    if (!/app\.whenReady\(\)\.then\(/.test(kodSatirlari[i])) continue;
    for (let j = i; j < Math.min(kodSatirlari.length, i + 60); j++) {
      if (/sinyal_isleyicilerini_kur\(\)/.test(kodSatirlari[j])) { cagriVar = true; break; }
      // Blok bitti mi? (whenReady tek satırda açılıyorsa)
      if (j > i && /^\s*\}\s*(else|\)|;|$)/.test(kodSatirlari[j])) break;
    }
  }
  kk('sinyal işleyicileri app.whenReady() içinde kuruluyor', cagriVar);
  // Modül seviyesinde doğrudan process.on(sinyal) kaydı OLMAMALI.
  // Ölçüm: kaydın bulunduğu satır, fonksiyon tanımı ile fonksiyonun KAPANIŞ
  // süslü parantezi arasında olmalı (yani fonksiyonun İÇİNDE).
  const kayitSatiri = kodSatirlari.findIndex((l) => /^\s*process\.on\(sinyal,/.test(l));
  const fonksiyonSatiri = kodSatirlari.findIndex((l) => /function sinyal_isleyicilerini_kur\(\)/.test(l));
  let fonksiyonKapanis = -1;
  if (fonksiyonSatiri >= 0) {
    let derinlik = 0, gordu = false;
    for (let i = fonksiyonSatiri; i < kodSatirlari.length; i++) {
      for (const ch of kodSatirlari[i]) {
        if (ch === '{') { derinlik++; gordu = true; }
        else if (ch === '}') { derinlik--; }
      }
      if (gordu && derinlik === 0) { fonksiyonKapanis = i; break; }
    }
  }
  kk('modül seviyesinde process.on(sinyal) kaydı yok',
    kayitSatiri === -1 || (fonksiyonSatiri >= 0 && fonksiyonKapanis >= 0
      && kayitSatiri > fonksiyonSatiri && kayitSatiri < fonksiyonKapanis));

  // ===========================================================================
  // 2) DAVRANIŞ: çıkış mantığını sahte app ile ÇALIŞTIR
  // ===========================================================================
  console.log('  --- 2) davranış (sahte app/session) ---');
  const tanimlar = k.split('\n')
    .filter((l) => /^const CIKIS_YAZMA_ZAMAN_ASIMI_MS\b/.test(l.trim())
      || /^let cikis_yazimi_tamam\b/.test(l.trim())
      || /^let cikis_isteniyor\b/.test(l.trim())
      || /^function cikis_niyeti_ayarla\b/.test(l.trim()))
    .join('\n');

  let yazmaBitti = false, cikildi = false, kanca = null;
  const sahteApp = { on: (ad, fn) => { if (ad === 'before-quit') kanca = fn; }, quit: () => { cikildi = true; } };
  const sahteSession = { defaultSession: { cookies: {
    flushStore: () => new Promise((r) => setTimeout(() => { yazmaBitti = true; r(); }, 120)),
  } } };
  const fabrika = new Function('app', 'session', 'gl', 'setTimeout',
    tanimlar + '\n' + yazFn + '\n' + kancaFn + '\n' +
    'cikis_kancasi_kur();\n' +
    'return { kanca: () => 0, tamam: () => cikis_yazimi_tamam, cikis_niyeti_ayarla,' +
    ' tamamBayragiSifirla: () => { cikis_yazimi_tamam = false; } };');
  let durum;
  try {
    durum = fabrika(sahteApp, sahteSession, () => {}, setTimeout);
    kk('çıkış kancası çalıştırılabiliyor', typeof kanca === 'function');
  } catch (e) {
    kk('çıkış kancası çalıştırılabiliyor', false, e.message);
  }
  const cikis_niyeti_ayarla = () => { try { durum.cikis_niyeti_ayarla(); } catch { } };

  if (typeof kanca === 'function') {
    // --- ilk before-quit: yazma bitmeden çıkılmamalı ---
    let engellendi = false;
    kanca({ preventDefault: () => { engellendi = true; } });
    kk('before-quit ERTELENDİ (preventDefault çağrıldı)', engellendi);
    await bekle(40);
    kk('yazma bitmeden ÇIKILMADI', cikildi === false, '(cikildi: ' + cikildi + ')');
    await bekle(160);
    kk('yazma tamamlandı', yazmaBitti === true);
    kk('yazma bitince çıkıldı', cikildi === true);

    // --- ikinci before-quit: artık ertelememeli (sonsuz döngü yok) ---
    cikildi = false; engellendi = false;
    kanca({ preventDefault: () => { engellendi = true; } });
    kk('ikinci before-quit ERTELEMİYOR', engellendi === false);
  }

  // --- v3.104: ÇIKIŞ NİYETİ kesinleştiyse kanca ENGEL OLMAZ ---
  // Neden: app.exit(0) de 'before-quit' olayını tetikler. Kanca engelleyince
  // Electron çıkmıyor, app.exit() sonsuz döngüye giriyor ve SİNYALLE ÇIKIŞ
  // ÇALIŞMIYORDU (ölçüm: SIGTERM'den 20 sn sonra süreç hâlâ yaşıyordu).
  // Bu, güncelleme sonrası devri de kilitlerdi.
  if (typeof kanca === 'function') {
    cikildi = false; engellendi = false;
    // ÖNEMLİ: 'cikis_yazimi_tamam' ÖNCEKİ adımdan true kalmış olurdu; kanca
    // o zaman 'if (cikis_yazimi_tamam) return;' ile erken çıkar ve test
    // yanlışlıkla GEÇERDİ. Bayrak sıfırlanmalı.
    durum.tamamBayragiSifirla();
    cikis_niyeti_ayarla();
    kanca({ preventDefault: () => { engellendi = true; } });
    kk('çıkış niyeti varken before-quit ENGELLEMEZ', engellendi === false);
  }

  // --- v3.104: çıkış niyeti YOKSA kanca yine erteler (çerez yazımı için) ---
  {
    let engellendi3 = false, kanca3 = null;
    const app3 = { on: (a, f) => { if (a === 'before-quit') kanca3 = f; }, quit: () => { } };
    const ses3 = { defaultSession: { cookies: { flushStore: () => Promise.resolve() } } };
    try {
      new Function('app', 'session', 'gl', 'setTimeout', tanimlar + '\n' + yazFn + '\n' + kancaFn + '\ncikis_kancasi_kur();')
        (app3, ses3, () => {}, setTimeout);
      kanca3({ preventDefault: () => { engellendi3 = true; } });
      kk('çıkış niyeti yokken before-quit erteliyor (çerez yazımı)', engellendi3 === true);
    } catch (e) {
      kk('çıkış niyeti yokken before-quit erteliyor (çerez yazımı)', false, e.message);
    }
  }

  // --- yazma TAKILIRSA zaman aşımı çıkışı zorlar ---
  console.log('  --- 3) yazma takılırsa ---');
  {
    let cikildi2 = false, kanca2 = null;
    const app2 = { on: (a, f) => { if (a === 'before-quit') kanca2 = f; }, quit: () => { cikildi2 = true; } };
    const ses2 = { defaultSession: { cookies: { flushStore: () => new Promise(() => {}) } } }; // hiç bitmez
    try {
      new Function('app', 'session', 'gl', 'setTimeout', tanimlar + '\n' + yazFn + '\n' + kancaFn + '\ncikis_kancasi_kur();')
        (app2, ses2, () => {}, setTimeout);
      let eng2 = false;
      kanca2({ preventDefault: () => { eng2 = true; } });
      kk('takılan yazmada çıkış yine ertelenir', eng2 === true);
      await bekle(1700);
      kk('zaman aşımı sonunda çıkış ZORLANDI (uygulama kilitlenmez)', cikildi2 === true);
    } catch (e) {
      kk('zaman aşımı senaryosu çalıştırılabiliyor', false, e.message);
    }
  }

  // ===========================================================================
  // 4) cikis() (çekmece menüsü) da yazmayı bekliyor mu
  // ===========================================================================
  console.log('  --- 4) menüden çıkış ---');
  {
    const cikisFn = al('cikis');
    kk('cikis() fonksiyonu var', !!cikisFn);
    kk('cikis() çerez yazımını çağırıyor', !!cikisFn && /cikista_cerezleri_yaz\(\)/.test(cikisFn));
    kk('cikis() yazma bitince app.quit ediyor', !!cikisFn && /\.then\(bitir\)/.test(cikisFn));
    kk('cikis() de zaman aşımıyla korunuyor', !!cikisFn && /setTimeout\(bitir/.test(cikisFn));
    kk('cikis() bayrağı önceden ayarlıyor (çift erteleme yok)', !!cikisFn && /cikis_yazimi_tamam\s*=\s*true/.test(cikisFn));

    let yazildi3 = false, cikildi3 = false, cekmeceSilindi3 = false, sira = [];
    const app3 = { quit: () => { cikildi3 = true; sira.push('quit'); } };
    const ses3 = { defaultSession: { cookies: { flushStore: () =>
      new Promise((r) => setTimeout(() => { yazildi3 = true; sira.push('yaz'); r(); }, 80)) } } };
    const cek3 = { destroy: () => { cekmeceSilindi3 = true; } };
    try {
      new Function('app', 'session', 'gl', 'setTimeout', 'cekmece', 'cikis_isteniyor_unused',
        tanimlar + '\n' + yazFn + '\n' + cikisFn + '\n' + 'return cikis;')(app3, ses3, () => {}, setTimeout, cek3)
        ();
      await bekle(20);
      kk('menüden çıkışta yazma bitmeden ÇIKILMADI', cikildi3 === false);
      await bekle(120);
      kk('menüden çıkışta önce YAZILDI, sonra çıkıldı',
        yazildi3 === true && cikildi3 === true && sira.join(',') === 'yaz,quit', '(' + sira.join(',') + ')');
      kk('çekmece yazma bitince kaldırıldı', cekmeceSilindi3 === true);
    } catch (e) {
      kk('menüden çıkış senaryosu çalıştırılabiliyor', false, e.message);
    }
  }

  console.log('');
  console.log(hata === 0 ? 'SONUÇ: ÇIKIŞTA OTURUM KORUNUYOR (' + (toplam - hata) + '/' + toplam + ')'
    : 'SONUÇ: ' + hata + ' HATA (' + (toplam - hata) + '/' + toplam + ')');
  process.exit(hata === 0 ? 0 : 1);
})();
