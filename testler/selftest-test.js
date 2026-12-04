#!/usr/bin/env node
// =============================================================================
//  SELFTEST'İN KENDİSİNİ TEST EDER (v3.46)
//
//  NEDEN: selftest 137 kontrol koşuyor ve kullanıcının tek "hepsi geçti mi?"
//  cevabı o. Ama selftest'in kendisini denetleyen hiçbir şey yoktu.
//
//  BULUNAN AÇIK: sonuç yalnız "kaç kontrol geçti" diyordu. Bir bölüm sessizce
//  atlansa (koşul yüzünden hiç çalışmasa), çıktı yine "BASARILI (117/117)"
//  olurdu — eksik ölçüm görünmezdi.
//
//  Bu test şunları ölçer:
//    1. Kontrol sayısı beyan edilen en-az sayının ALTINA düşemez
//    2. Aynı ad iki kez kullanılamaz (kopyala-yapıştır hatası gizlenmesin)
//    3. Her kontrol bir BOOLEAN ifade ölçer (sabit/boş ifade yok)
//    4. Selftest erişilemez bir bölüm içermez (try/catch ile yutulan yok)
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

let hata = 0, toplam = 0;
const kk = (ad, ok, ek) => {
  toplam++;
  if (!ok) hata++;
  console.log((ok ? '  ✔ ' : '  ✘ ') + ad + (ok ? '' : '  ' + (ek || '')));
};

// ---- selftest gövdesini çıkar ----
function govde(ad) {
  const b = k.indexOf('function ' + ad + '(');
  if (b < 0) return '';
  let d = 0;
  for (let j = k.indexOf('{', b); j < k.length; j++) {
    if (k[j] === '{') d++; else if (k[j] === '}') { d--; if (d === 0) return k.slice(b, j + 1); }
  }
  return '';
}
const st = govde('selftest_calistir');

// ---- kontrol() çağrılarını parantez sayarak çıkar ----
const cagrilar = [];
{
  // TÜM "kontrol(" konumlarını topla (regex ile — indexOf döngüsü bir noktada
  // takılıp 137 yerine 4 buluyordu), sonra her birinin parantezini say.
  const konumlar = [];
  {
    const d = /\bkontrol\s*\(/g;
    let m;
    while ((m = d.exec(st)) !== null) konumlar.push(m.index);
  }
  for (const c of konumlar) {
    // `const kontrol = (ad, kosul) =>` TANIM satırı: atla
    const oncesi = st.slice(Math.max(0, c - 10), c);
    if (/const\s*$/.test(oncesi)) continue;
    const acilan = st.indexOf('(', c);
    if (acilan < 0) continue;
    let d2 = 0;
    for (let j2 = acilan; j2 < st.length; j2++) {
      if (st[j2] === '(') d2++;
      else if (st[j2] === ')') { d2--; if (d2 === 0) { cagrilar.push(st.slice(c, j2 + 1)); break; } }
    }
  }
}

// ilk parametre: ad
const adlar = [];
const ifadeler = [];
for (const c of cagrilar) {
  const ic = c.slice('kontrol('.length, -1);
  // ilk virgülü ÜST DÜZEYDE bul (parantez/tırnak say)
  let d = 0, tirnak = null, virgul = -1;
  for (let i = 0; i < ic.length; i++) {
    const ch = ic[i];
    if (tirnak) { if (ch === '\\') { i++; continue; } if (ch === tirnak) tirnak = null; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { tirnak = ch; continue; }
    if (ch === '(' || ch === '[' || ch === '{') d++;
    else if (ch === ')' || ch === ']' || ch === '}') d--;
    else if (ch === ',' && d === 0) { virgul = i; break; }
  }
  if (virgul < 0) continue;
  adlar.push(ic.slice(0, virgul).trim());
  ifadeler.push(ic.slice(virgul + 1).trim());
}

console.log('  --- 1) kontrol sayısı ---');
const statikBeyan = Number((k.match(/const SELFTEST_KODDAKI_KONTROL = (\d+)/) || [, '0'])[1]);
const calismaBeyan = Number((k.match(/const SELFTEST_EN_AZ_KONTROL = (\d+)/) || [, '0'])[1]);

// if/else YEDEĞİ olan çağrılar: çalışma anında koşmazlar
const yedekSayisi = cagrilar.filter((c) => {
  const konum = st.indexOf(c);
  const yakin = st.slice(Math.max(0, konum - 300), konum);
  return /(else|catch\s*\([^)]*\))\s*\{[^{}]*$/.test(yakin);
}).length;
const beklenenCalisma = cagrilar.length - yedekSayisi;

kk('selftest gövdesi bulundu', st.length > 10000, '(' + st.length + ' karakter)');
kk('kontrol() çağrıları çıkarıldı', cagrilar.length >= 100, '(' + cagrilar.length + ')');

// v3.47 — İKİ SAYI AYRI DOĞRULANIR.
// v3.46'da tek sayı vardı ve ÇALIŞMA ANINDAKİ sayıyla karşılaştırılıyordu;
// eşiği statik sayıya (136) ayarlayınca kullanıcının makinesinde geçerli bir
// derleme 128/128 ile YANLIŞLIKLA başarısız oldu. İkisi ayrı şeydir.
kk('kodda çağrı sayısı beyanı var', statikBeyan > 0, '(beyan: ' + statikBeyan + ')');
kk('çalışma anı alt sınırı beyanı var', calismaBeyan > 0, '(beyan: ' + calismaBeyan + ')');
kk('KODDAKİ sayı beyanı gerçekle AYNI',
  statikBeyan === cagrilar.length, '(kaynak: ' + cagrilar.length + ', beyan: ' + statikBeyan + ')');
kk('ÇALIŞMA ANI sayısı = kodda - if/else yedekleri',
  calismaBeyan === beklenenCalisma,
  '(kodda ' + cagrilar.length + ' - yedek ' + yedekSayisi + ' = ' + beklenenCalisma + ', beyan: ' + calismaBeyan + ')');
kk('çalışma anı sınırı koddaki sayıdan BÜYÜK değil', calismaBeyan <= statikBeyan,
  '(çalışma: ' + calismaBeyan + ', kodda: ' + statikBeyan + ')');
kk('if/else yedeği sayısı makul (0 < n <= 20)', yedekSayisi > 0 && yedekSayisi <= 20,
  '(yedek: ' + yedekSayisi + ')');

// EN KRİTİK: kullanıcının makinesinde 128 koştu. Sınır 128'in ÜSTÜNDE olursa
// geçerli derleme yanlışlıkla başarısız olur (v3.46'da tam bu oldu).
kk('çalışma anı sınırı GERÇEK koşu sayısını aşmıyor (yanlış alarm yok)',
  calismaBeyan <= beklenenCalisma,
  '(sınır: ' + calismaBeyan + ', beklenen koşu: ' + beklenenCalisma + ')');
kk('sınır çok gevşek değil (en az 100) — koruma işe yarıyor', calismaBeyan >= 100,
  '(sınır: ' + calismaBeyan + ')');
kk('sonuç raporu eksik ölçümü BAŞARISIZ sayıyor',
  /eksik\s*=\s*sonuc\.length\s*<\s*SELFTEST_EN_AZ_KONTROL/.test(st));
kk('rapor iki sayıyı da açıklıyor (kodda vs çalışma anı)',
  /SELFTEST_KODDAKI_KONTROL/.test(st));
kk('sonuç raporu eksik ölçümü YAZIYOR',
  /EKSİK ÖLÇÜM/.test(st));

console.log('  --- 2) kontrol adları ---');
{
  // Bazı adlar BİLİNÇLİ olarak iki kez geçer: `if (...) { kontrol(ad, gerçek) }
  // else { kontrol(ad, false) }` — aynı anda yalnız biri çalışır, ölçüm yapılır.
  // YASAK olan: ana yolda (if/else dışında) iki kez aynı adı kullanmak →
  // ikinci ölçüm birincinin sonucunu raporda ezer, fark görünmez.
  const anaYolTekrar = [];
  {
    const sayac = {};
    adlar.forEach((a, i) => {
      const yer = cagrilar[i];
      const konum = st.indexOf(yer);
      const yakin = st.slice(Math.max(0, konum - 300), konum);
      // else/catch bloğunun içinde mi
      const yedek = /(else|catch\s*\([^)]*\))\s*\{[^{}]*$/.test(yakin);
      if (!yedek) { sayac[a] = (sayac[a] || 0) + 1; }
    });
    for (const a of Object.keys(sayac)) if (sayac[a] > 1) anaYolTekrar.push(a + ' x' + sayac[a]);
  }
  kk('ana yolda tekrar eden kontrol adı YOK', anaYolTekrar.length === 0, anaYolTekrar.join(' | '));

  const tekrar = adlar.filter((a, i) => adlar.indexOf(a) !== i);
  console.log('    (bilgi) toplam ' + cagrilar.length + ' kontrol, ' +
    [...new Set(tekrar)].length + ' ad if/else yedeği olarak iki kez geçiyor');
  kk('her kontrolün adı var', adlar.every((a) => a.length > 3));
  kk('kontrol adları Türkçe ve açıklayıcı (ort. uzunluk > 15)',
    adlar.reduce((t, a) => t + a.length, 0) / adlar.length > 15,
    '(' + (adlar.reduce((t, a) => t + a.length, 0) / adlar.length).toFixed(1) + ')');
  kk('sonuç raporu tekrar eden adı YAZIYOR', /TEKRAR EDEN KONTROL ADI/.test(st));
  kk('tekrar eden ad BAŞARISIZ sayılıyor', /tekrar\.length === 0/.test(st));
}

console.log('  --- 3) ifadeler gerçekten ölçüyor mu ---');
{
  // 'false' ifadesi yalnız if/else YEDEĞİ olarak meşru (pencerenin oluşmadığı
  // dalda "ölçülemedi = başarısız"). Ana yolda sabit ifade YASAK.
  const sabitler = [];
  adlar.forEach((a, i) => {
    if (ifadeler[i] !== 'true' && ifadeler[i] !== 'false' && ifadeler[i] !== '') return;
    const konum = st.indexOf(cagrilar[i]);
    const yakin = st.slice(Math.max(0, konum - 300), konum);
    const yedek = /(else|catch\s*\([^)]*\))\s*\{[^{}]*$/.test(yakin);
    if (!yedek) sabitler.push(a + ' → ' + ifadeler[i]);
  });
  kk('ana yolda sabit (true/false) ifade YOK', sabitler.length === 0, sabitler.join(' | '));
  console.log('    (bilgi) if/else yedeği olarak ' +
    ifadeler.filter((x) => x === 'false' || x === 'true').length + ' sabit ifade var (meşru)');

  // "typeof X === 'function'" tek başına zayıf: varlık ölçer, davranış değil
  const zayif = [];
  adlar.forEach((a, i) => {
    if (/^typeof\s+[\w.]+\s*===\s*['"]function['"]$/.test(ifadeler[i])) zayif.push(a);
  });
  kk('sadece "typeof ... === function" olan kontrol YOK', zayif.length === 0, zayif.join(' | '));

  // daima doğru olan kalıplar
  const daima = [];
  adlar.forEach((a, i) => {
    const f = ifadeler[i];
    if (/^['"][^'"]*['"]\s*===\s*['"][^'"]*['"]$/.test(f)) {
      const m = f.match(/^(['"])([^'"]*)\1\s*===\s*(['"])([^'"]*)\3$/);
      if (m && m[2] === m[4]) daima.push(a + ' (sabit===kendisi)');
    }
    if (/^\d+\s*===\s*\d+$/.test(f)) daima.push(a + ' (sayı===sayı)');
  });
  kk('daima doğru ifade YOK', daima.length === 0, daima.join(' | '));
}

console.log('  --- 4) erişilebilirlik ---');
{
  // selftest'in ilk bölümü bir koşula bağlıysa (ör. if (pencere)) o bölüm atlanabilir
  const kosulluBolum = [];
  const satirlar = st.split('\n');
  for (let i = 0; i < satirlar.length; i++) {
    const l = satirlar[i].trim();
    // "if (!pencere) { ... } else {" gibi bir yapı varsa bölüm atlanabilir
    if (/^if\s*\(/.test(l) && i + 1 < satirlar.length && /kontrol\(/.test(satirlar.slice(i, i + 6).join(' '))) {
      kosulluBolum.push('satır ' + (i + 1) + ': ' + l.slice(0, 50));
    }
  }
  // UYARI düzeyinde: tamamen yasak değil, ama rapor edilir
  console.log('    (bilgi) koşula bağlı kontrol bölümü: ' + kosulluBolum.length);

  kk('selftest sonucu app.exit ile dönüyor (süreç kodu doğru)',
    /app\.exit\(\s*gecti\s*\?\s*0\s*:\s*1\s*\)/.test(st));
  kk('istisna durumunda BAŞARISIZ ve çıkış kodu 1',
    /catch[\s\S]{0,200}SONUC: BASARISIZ[\s\S]{0,80}app\.exit\(1\)/.test(st));
  kk('her kontrolün sonucu yazdırılıyor', /for \(const \[ad, ok\] of sonuc\)/.test(st));
}

console.log('  --- 5) selftest ile testler çelişmiyor mu ---');
{
  // Ana pencerenin görünürlüğü hem selftest'te hem pencere-test'te ölçülüyor.
  kk('selftest ana pencerenin görünürlüğünü ölçüyor',
    /kontrol\('ana pencere görünür'/.test(st));
  kk('selftest menü çubuğunu ölçüyor', /isMenuBarVisible\(\)/.test(st));
  kk('selftest tek pencere kuralını ölçüyor', /tek pencere/.test(st));
  kk('selftest güvenlik kancalarını ölçüyor', /güvenli olmayan/.test(st));
  kk('selftest çerez aktarma güvenliğini ölçüyor', /çerez: saldırgan alan adı/.test(st));
  kk('selftest çıkış yazımını ölçüyor', /çıkış: zaman aşımı/.test(st));
}

console.log('  --- 6) dalgalanma koruması (v3.111, ölçüldü: 151/152) ---');
{
  // ÖLÇÜLEN HATA: engelleme sayaçları olaydan ASENKRON artıyor; sabit
  // `await bekle(N)` yük altında yetmediği için 'harici istekler sessizce
  // engellendi' kontrolü tek tek düşüyordu (151/152). Düzeltme: sayaç
  // YOKLANIR. Aşağıdaki kontroller o düzeltmenin sessizce geri alınmasını
  // engeller — sabit beklemeye dönülürse burada kırılır.
  kk('gezinme sayacı yoklanıyor (sabit bekleme değil)',
    /for \(let _i = 0; _i < 60 && sayac\.gezinmeEngellendi === 0/.test(st));
  kk('harici engelleme sayacı yoklanıyor',
    /for \(let _i = 0; _i < 60 && sayac\.hariciEngellendi === 0/.test(st));
  // Tıklamasız harici engelleme dalı arena-disar-ac: şemasıyla ölçülür;
  // https example.com adresi v3.31 politikasında UYGULAMA-İÇİ pencere açar
  // ve sayacı artırmaz (eski yanlış düzenek — geri dönerse yine dalgalanır).
  kk('harici-engelleme dalı sayaç artıran şemayla ölçülüyor',
    /arena-disar-ac:https:\/\/example\.com\/gezinme-test/.test(st));
}

console.log('');
console.log(hata === 0 ? 'SONUÇ: SELFTEST GÜVENİLİR (' + (toplam - hata) + '/' + toplam + ')'
  : 'SONUÇ: ' + hata + ' HATA (' + (toplam - hata) + '/' + toplam + ')');
process.exit(hata === 0 ? 0 : 1);
