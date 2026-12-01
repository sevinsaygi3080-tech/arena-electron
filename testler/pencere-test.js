#!/usr/bin/env node
// =============================================================================
//  PENCERE TESTİ (v3.44) — "pencere açılmıyor" sınıfı hatalar
//
//  İki bağımsız hata sınıfı ölçülür:
//   A) GÖRÜNÜRLÜK: show:false + çıplak 'ready-to-show' beklemek. Sayfa yavaş
//      yüklenirse olay hiç gelmez → pencere HİÇ açılmaz. (Kullanıcı bunu bir kez
//      bildirdi, yalnız ana pencerede düzeltilmişti.)
//   B) KANCA KAYBI: güvenlik kancaları app.whenReady() İÇİNDE kaydedilirse,
//      o andan önce oluşan webContents'ler kancayı görmez.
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
const satirlar = k.split('\n');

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

// =============================================================================
// A) HER show:false penceresi emniyet kemerine bağlı mı
// =============================================================================
console.log('  --- A) görünürlük emniyet kemeri ---');
{
  // her new BrowserWindow(...) gövdesini çıkar — satır numarasıyla
  const pencereler = [];
  const desen = /new BrowserWindow\(/g;
  let m;
  while ((m = desen.exec(k))) {
    let d = 0, bas = m.index + m[0].length - 1;
    for (let j = bas; j < k.length; j++) {
      if (k[j] === '(') d++;
      else if (k[j] === ')') { d--; if (d === 0) { pencereler.push({ metin: k.slice(bas, j + 1), bas: bas }); break; } }
    }
  }
  kk('BrowserWindow çağrıları bulundu', pencereler.length >= 6, '(' + pencereler.length + ')');

  const gizli = pencereler.filter((p) => /show:\s*false/.test(p.metin));
  kk('show:false pencere var (görünürlük riski taşıyan)', gizli.length >= 2, '(' + gizli.length + ')');

  // Her show:false penceresinin 2000 karakter sonrasında emniyet kemeri var mı
  const kemersiz = [];
  for (const p of gizli) {
    // 400 karakter ÖNCE de bak: pencere değişkenine verilmiş mi
    const sonrasi = k.slice(Math.max(0, p.bas - 400), p.bas + 2600);
    const kemer = /gorunurluk_emniyeti_kur\s*\(/.test(sonrasi);
    // pano testi penceresi bilinçli: açılır, kullanılır, kapanır — sitil sayfa yüklemez
    const istisna = /testPenceresi|data:text\/html/.test(sonrasi);
    if (!kemer && !istisna) kemersiz.push(p.metin.replace(/\s+/g, ' ').slice(0, 70));
  }
  kk('her show:false penceresi emniyet kemerine bağlı', kemersiz.length === 0, kemersiz.join(' | '));

  // çıplak ready-to-show bekleyen kalmadı mı
  const ciplak = [];
  ['.once(\'ready-to-show\'', '.on(\'ready-to-show\''].forEach((d) => {
    let i = -1;
    while ((i = k.indexOf(d, i + 1)) !== -1) {
      const satir = k.slice(k.lastIndexOf('\n', i) + 1, k.indexOf('\n', i));
      // emniyet kemeri fonksiyonunun KENDİSİ hariç
      if (!/p\.once\('ready-to-show', goster\)/.test(satir)) ciplak.push(satir.trim().slice(0, 70));
    }
  });
  kk('çıplak ready-to-show bekleyen pencere YOK', ciplak.length === 0, ciplak.join(' | '));

  const kemer = al('gorunurluk_emniyeti_kur');
  kk('emniyet kemeri fonksiyonu var', !!kemer);
  kk('emniyet kemeri zaman aşımıyla garanti ediyor',
    !!kemer && /setTimeout\s*\(\s*goster/.test(kemer));
  kk('emniyet kemeri yükleme hatasında da gösteriyor',
    !!kemer && /did-fail-load/.test(kemer) && /goster\s*\(\)/.test(kemer));
  kk('zaman aşımı 1500 ms (sonsuz bekleme yok)',
    /GORUNURLUK_EMNIYET_MS\s*=\s*1500/.test(k));
  kk('gösterim yıkılmış pencereyi atlıyor',
    !!kemer && /isDestroyed/.test(kemer));
}

// =============================================================================
// B) GÜVENLİK KANCALARI modül seviyesinde mi (app.whenReady DIŞINDA)
// =============================================================================
console.log('  --- B) kanca kaydı zamanlaması ---');
{
  // app.whenReady().then( ... ) geri çağrılarının HEPSİNİN gövdesini çıkar.
  //
  // v3.44'te bu blok TAMAMEN BOŞ ölçüyordu: `app.whenReady(` sonrası ilk "(" o
  // çağrının kendi parantezi, hemen kapanıyordu → her "gövde" yalnız
  // "app.whenReady()" oluyordu. Kapsam testleri bu yüzden hep geçiyordu.
  // Artık `.then(` çağrısının içi alınıyor.
  const govdeler = [];
  {
    let i = -1;
    while ((i = k.indexOf('app.whenReady()', i + 1)) !== -1) {
      const thenBas = k.indexOf('.then(', i);
      if (thenBas < 0 || thenBas > i + 40) continue;
      let d = 0;
      for (let j2 = k.indexOf('(', thenBas); j2 < k.length; j2++) {
        if (k[j2] === '(') d++;
        else if (k[j2] === ')') { d--; if (d === 0) { govdeler.push(k.slice(i, j2 + 1)); break; } }
      }
    }
  }
  const govde = govdeler.join('\n');
  kk('app.whenReady().then gövdesi bulundu', govdeler.length > 0, '(' + govdeler.length + ')');
  kk('gövde gerçekten kod içeriyor (boş ölçüm değil)', govde.length > 500,
    '(' + govde.length + ' karakter)');

  // Gerçekten bir gövde bir başkasını kapsıyor mu (iç içe whenReady)
  kk('bir whenReady başka bir whenReady içinde DEĞİL',
    govdeler.every((g, idx) => govdeler.every((d2, j2) => idx === j2 || !g.includes(d2))),
    'iç içe whenReady tespit edildi');

  const icerde = [];
  for (const kanca of ["app.on('web-contents-created'", "app.on('render-process-gone'",
    "app.on('child-process-gone'", "app.on('certificate-error'"]) {
    if (govde.indexOf(kanca) >= 0) icerde.push(kanca);
  }
  kk('kritik kancalar app.whenReady İÇİNDE DEĞİL', icerde.length === 0, icerde.join(' | '));

  // modül seviyesinde mi
  const disarida = [];
  for (const kanca of ["app.on('web-contents-created'", "app.on('render-process-gone'"]) {
    if (k.indexOf(kanca) >= 0 && govde.indexOf(kanca) < 0) disarida.push(kanca);
  }
  kk('web-contents-created ve render-process-gone modül seviyesinde kayıtlı',
    disarida.length === 2, '(bulunan: ' + disarida.length + ')');

  kk('webview engeli kancası var',
    /web-contents-created[\s\S]{0,500}will-attach-webview/.test(k));
  kk('webview kancası gerçekten preventDefault ediyor',
    /will-attach-webview[\s\S]{0,200}olay\.preventDefault\(\)/.test(k));

  // kuyruk mekanizması
  kk('kanca kuyruğu var (erken olay kaybolmaz)', /function kanca_kuyruguna_ekle\(/.test(k));
  kk('kuyruk app hazır olunca boşaltılıyor', /kanca_kuyrugunu_bosalt\(\);/.test(k));
  kk('kuyruk sınırsız büyümüyor (sınır var)', /KANCA_KUYRUGU\.length\s*>\s*\d+/.test(k));

  // kuyruk GERÇEKTEN çalışıyor mu — davranış ölçümü
  const kuyrukFn = al('kanca_kuyruguna_ekle');
  const bosaltFn = al('kanca_kuyrugunu_bosalt');
  // let/const tanımlarını da al
  const tanimlar = satirlar.filter((l) => /^(const|let)\s+(KANCA_KUYRUGU|KANCA_HAZIR)\b/.test(l.trim())).join('\n');
  let kuyruk, bosalt, durum;
  try {
    const fabrika = new Function(
      'const gl = () => {};\n' + tanimlar + '\n' + kuyrukFn + '\n' + bosaltFn +
      '\nreturn { ekle: kanca_kuyruguna_ekle, bosalt: kanca_kuyrugunu_bosalt, hazir: () => KANCA_HAZIR, boy: () => KANCA_KUYRUGU.length };');
    durum = fabrika();
    kk('kuyruk fonksiyonları çalıştırılabiliyor', typeof durum.ekle === 'function');
  } catch (e) {
    kk('kuyruk fonksiyonları çalıştırılabiliyor', false, e.message);
    durum = null;
  }
  if (durum) {
    let sayac = 0;
    durum.ekle('a', () => { sayac++; });
    durum.ekle('b', () => { sayac += 10; });
    kk('kuyruğa eklenen işlev ÇALIŞMIYOR (ertelenmiş)', sayac === 0, '(sayaç: ' + sayac + ')');
    kk('kuyrukta 2 girdi var', durum.boy() === 2, '(' + durum.boy() + ')');
    durum.bosalt();
    kk('boşaltınca ikisi de çalıştı', sayac === 11, '(sayaç: ' + sayac + ')');
    kk('boşaltınca kuyruk temizlendi', durum.boy() === 0, '(' + durum.boy() + ')');
    kk('boşaltınca HAZIR işareti kondu', durum.hazir() === true);
    // boşaltma sırasında bir işlev patlarsa diğerleri yine çalışmalı
    let sonra = 0;
    durum.ekle('patlayan', () => { throw new Error('kasıtlı'); });
    durum.ekle('sonraki', () => { sonra++; });
    try { durum.bosalt(); } catch { }
    kk('patlayan kanca sonrakini engellemiyor', sonra === 1, '(sonra: ' + sonra + ')');
  }
}

// =============================================================================
// C) render-process-gone kurtarma
// =============================================================================
console.log('  --- C) renderer çökme kurtarması ---');
{
  const bas = k.indexOf("app.on('render-process-gone'");
  // v3.50: işleyicinin başına çökme SINIRI bloğu eklendi (açıklayıcı sayfa +
  // döngü durdurma). Sabit 900 karakterlik pencere artık YETMİYOR — kurtarma
  // çağrısı pencerenin DIŞINDA kalıyordu. Bu yüzden pencereli bakış bırakıldı;
  // işleyicinin kendi gövdesi ayıklanıp TAMAMI taranıyor.
  let govde = '';
  if (bas >= 0) {
    const acilis = k.indexOf('{', k.indexOf('=>', bas));
    let d = 0;
    for (let j = acilis; j < k.length; j++) {
      if (k[j] === '{') d++;
      else if (k[j] === '}') { d--; if (d === 0) { govde = k.slice(bas, j + 1); break; } }
    }
  }
  kk('çökme işleyicisinin gövdesi çıkarıldı', govde.length > 300, '(' + govde.length + ')');
  kk('renderer çökmesi kurtarılıyor', /loadURL\(URL_HEDEF\)/.test(govde));
  kk('kurtarma pencereyi görünür yapıyor', /pencereyi_gorunur_yap|\.show\(\)/.test(govde));
  kk('çökme günlüğe yazılıyor', /gl\('RENDERER ÇÖKTÜ/.test(govde));
  kk('app hazır değilse kuyruğa alınıyor', /kanca_kuyruguna_ekle\('render-process-gone'/.test(govde));
  kk('çökme olayı sessizce yutulmuyor (kayıt var)', /app\.on\('render-process-gone'/.test(k));
}

console.log('');

// v3.99 — KANCA KUYRUĞU: app hazır olunca boşaltma çağrısı yerinde mi?
// bozma-test bu çağrıyı siliyordu ve hiçbir test fark etmiyordu (5 kaçaktan biri).
kk('app hazır olunca kanca kuyruğu boşaltılıyor',
  /\n  kanca_kuyrugunu_bosalt\(\);\n/.test(k),
  'kuyruk boşaltılmıyor: app hazır olmadan gelen olaylar kaybolur');
console.log(hata === 0 ? 'SONUÇ: PENCERELER SAĞLAM (' + (toplam - hata) + '/' + toplam + ')'
  : 'SONUÇ: ' + hata + ' HATA (' + (toplam - hata) + '/' + toplam + ')');
process.exit(hata === 0 ? 0 : 1);
