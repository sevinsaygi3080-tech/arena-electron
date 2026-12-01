#!/usr/bin/env node
// =============================================================================
//  GÜVENLİK TESTİ (v3.41) — "kança var mı" değil, "GERÇEKTEN engelliyor mu"
//
//  Ölçülen başlıklar:
//    1. Pencere ayarları (sandbox / nodeIntegration / contextIsolation)
//    2. Protokol güvenliği: file:, javascript:, data:, chrome:, about: ENGELLENİR
//    3. İzinler: kamera/mikrofon/konum/bildirim/pano/... HEPSİ reddedilir
//    4. İndirme dosya adı temizleme (path traversal, gizli dosya, kontrol karakteri)
//    5. Harici tarayıcı: yalnız 1 yol, otomatik açma yok
//    6. Sertifika hatası: yükleme durur (preventDefault)
//    7. webview gömme yasak
//    8. preload: sayfaya Node/ipc sızdırmıyor
// =============================================================================
const fs = require('node:fs');
const path = require('node:path');
const kHam = fs.readFileSync(path.join(__dirname, '..', 'app', 'main.js'), 'utf8');
// v3.42: yorum satırlarını ayıkla — yorumdaki bir söz "açık" sayılmasın.
const k = kHam.split('\n').map(function (satir) {
  const i = satir.indexOf('//');
  return i >= 0 ? satir.slice(0, i) : satir;
}).join('\n');
const p = fs.readFileSync(path.join(__dirname, '..', 'app', 'preload.js'), 'utf8');

function al(ad) {
  const b = k.indexOf('function ' + ad + '(');
  if (b < 0) return null;
  let d = 0;
  for (let j = k.indexOf('{', b); j < k.length; j++) {
    if (k[j] === '{') d++; else if (k[j] === '}') { d--; if (d === 0) return k.slice(b, j + 1); }
  }
}

function guvenliAdresKullaniyor(govde) {
  return /guvenli_adres_mi\s*\(/.test(String(govde));
}

let hata = 0;
let toplam = 0;
const kk = (ad, ok, ek) => {
  toplam++;
  if (!ok) hata++;
  console.log((ok ? '  ✔ ' : '  ✘ ') + ad + (ok ? '' : '  ' + (ek || '')));
};

// ===========================================================================
// 1) PENCERE AYARLARI
// ===========================================================================
console.log('  --- 1) pencere ayarları ---');
{
  // her BrowserWindow webPreferences bloğunu çıkar
  const bloklar = [...k.matchAll(/webPreferences:\s*\{/g)].map((m) => {
    let d = 0, i = m.index + m[0].length - 1;
    for (let j = i; j < k.length; j++) {
      if (k[j] === '{') d++;
      else if (k[j] === '}') { d--; if (d === 0) return k.slice(i, j + 1); }
    }
    return '';
  });
  // v3.42: birçok pencere artık ortak guvenli_web_preferences() kullanıyor,
  // bu yüzden satır içi blok sayısı 3. KAPSAM 9. bölümde ayrıca ölçülür.
  kk('pencere ayar blokları bulundu', bloklar.length >= 3, '(bulunan: ' + bloklar.length + ')');
  const tehlikeli = [];
  bloklar.forEach((b, i) => {
    if (/nodeIntegration:\s*true/.test(b)) tehlikeli.push('blok' + i + ': nodeIntegration true');
    if (/contextIsolation:\s*false/.test(b)) tehlikeli.push('blok' + i + ': contextIsolation false');
    if (/sandbox:\s*false/.test(b)) tehlikeli.push('blok' + i + ': sandbox false');
    if (/webSecurity:\s*false/.test(b)) tehlikeli.push('blok' + i + ': webSecurity false');
    if (/allowRunningInsecureContent:\s*true/.test(b)) tehlikeli.push('blok' + i + ': insecure content');
    if (/webviewTag:\s*true/.test(b)) tehlikeli.push('blok' + i + ': webviewTag true');
  });
  kk('hiçbir pencerede tehlikeli ayar YOK', tehlikeli.length === 0, tehlikeli.join(' | '));
  kk('her blokta sandbox: true', bloklar.every((b) => /sandbox:\s*true/.test(b)),
    bloklar.map((b, i) => /sandbox:\s*true/.test(b) ? null : 'blok' + i).filter(Boolean).join(','));
  kk('sandbox: false HİÇ geçmiyor', !/sandbox:\s*false/.test(k));
  kk('her blokta nodeIntegration: false', bloklar.every((b) => /nodeIntegration:\s*false/.test(b)));
  kk('her blokta contextIsolation: true', bloklar.every((b) => /contextIsolation:\s*true/.test(b)));
}

// ===========================================================================
// 2) PROTOKOL GÜVENLİĞİ — saf fonksiyon, GERÇEK adreslerle denenir
// ===========================================================================
console.log('  --- 2) protokol güvenliği ---');
{
  const govde = al('guvenli_adres_mi');
  kk('guvenli_adres_mi fonksiyonu var', !!govde);
  if (govde) {
    const GUVENLI_PROTOKOLLER = ['http:', 'https:'];
    const f = new Function('GUVENLI_PROTOKOLLER', govde + '\nreturn guvenli_adres_mi;')(GUVENLI_PROTOKOLLER);

    const engellenmeli = [
      'file:///etc/passwd',
      'file:///home/elma/.bashrc',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'chrome://settings',
      'about:blank',
      'vbscript:msgbox(1)',
      'blob:https://arena.ai/abc',
      'ftp://ornek.example/dosya',
      '',
      null,
      'bu bir adres degil',
      // NOT: 'https:/eksik-egik-cizgi' listeden ÇIKARILDI — URL ayrıştırıcı bunu
      // https://eksik-egik-cizgi/ olarak normalize eder, yani hâlâ https'tir ve zararsızdır.
    ];
    let kacak = [];
    for (const a of engellenmeli) {
      let sonuc;
      try { sonuc = f(a); } catch { sonuc = 'HATA'; }
      if (sonuc === true) kacak.push(String(a).slice(0, 40));
    }
    kk(engellenmeli.length + ' tehlikeli adres ENGELLENDİ', kacak.length === 0,
      'GEÇENLER: ' + kacak.join(', '));

    const gecmeli = ['https://arena.ai/', 'http://127.0.0.1:8099/', 'https://accounts.google.com/x'];
    let yanlis = gecmeli.filter((a) => f(a) !== true);
    kk('normal http/https adresleri GEÇİYOR', yanlis.length === 0, 'engellenen: ' + yanlis.join(','));
  }
  // will-navigate gerçekten bu fonksiyonu kullanıyor mu?
  // HER will-navigate işleyicisi KENDİ gövdesinde denetim yapmalı.
  // (Eski test 900 karakter ileriye bakıyordu ve alt pencerenin denetimini de sayıyordu.)
  {
    const isleyiciler = [];
    let i = 0;
    while ((i = k.indexOf("on('will-navigate'", i)) >= 0) {
      let d = 0, j = k.indexOf('{', i);
      for (; j < k.length; j++) {
        if (k[j] === '{') d++;
        else if (k[j] === '}') { d--; if (d === 0) break; }
      }
      isleyiciler.push(k.slice(i, j + 1));
      i = j + 1;
    }
    kk('will-navigate işleyicisi sayısı >= 2', isleyiciler.length >= 2, '(bulunan: ' + isleyiciler.length + ')');
    const denetimsiz = isleyiciler
      .map((g, n) => (guvenliAdresKullaniyor(g) ? null : 'işleyici#' + n))
      .filter(Boolean);
    kk('HER will-navigate işleyicisi güvenli_adres_mi kullanıyor', denetimsiz.length === 0,
      denetimsiz.join(', '));
  }
  kk('alt pencere popup güvenli_adres_mi kullanıyor', /setWindowOpenHandler[\s\S]{0,300}guvenli_adres_mi\(url\)/.test(k));
}

// ===========================================================================
// 3) İZİNLER
// ===========================================================================
console.log('  --- 3) izinler ---');
{
  const govde = al('izin_verilsin_mi');
  kk('izin_verilsin_mi fonksiyonu var', !!govde);
  if (govde) {
    const f = new Function(govde + '\nreturn izin_verilsin_mi;')();
    const izinler = ['media', 'geolocation', 'notifications', 'clipboard-read', 'clipboard-sanitized-write',
      'midi', 'midiSysex', 'pointerLock', 'fullscreen', 'openExternal', 'idle-detection',
      'display-capture', 'serial', 'hid', 'usb', 'window-management', 'unknown-izin'];
    const verilen = izinler.filter((i) => f(i) === true);
    kk(izinler.length + ' izin türünün HEPSİ reddedildi', verilen.length === 0, 'verilen: ' + verilen.join(','));
  }
  kk('izin istek handler izin_verilsin_mi kullanıyor',
    /setPermissionRequestHandler[\s\S]{0,200}izin_verilsin_mi\(/.test(k));
  kk('izin KONTROL handler izin_verilsin_mi kullanıyor',
    /setPermissionCheckHandler[\s\S]{0,200}izin_verilsin_mi\(/.test(k));
  kk('webview gömme yasak', /will-attach-webview[\s\S]{0,200}preventDefault/.test(k));
}

// ===========================================================================
// 4) İNDİRME DOSYA ADI TEMİZLEME
// ===========================================================================
console.log('  --- 4) indirme dosya adı ---');
{
  const govde = al('dosya_adi_temizle');
  kk('dosya_adi_temizle fonksiyonu var', !!govde);
  if (govde) {
    const f = new Function(govde + '\nreturn dosya_adi_temizle;')();
    const durumlar = [
      ['../../.bashrc', (r) => !r.includes('/') && !r.includes('..')],
      ['..%2F..%2Fetc/passwd', (r) => !r.includes('/')],
      ['/etc/shadow', (r) => !r.startsWith('/')],
      ['C:\\\\Windows\\\\system32', (r) => !r.includes('\\\\')],
      ['..', (r) => r !== '..' && r.length > 0],
      ['.gizli', (r) => !r.startsWith('.')],
      ['a\u0000b.txt', (r) => !/\x00/.test(r)],
      ['', (r) => r.length > 0],
      [null, (r) => r.length > 0],
      ['normal-dosya.pdf', (r) => r === 'normal-dosya.pdf'],
      ['uzun'.repeat(200) + '.pdf', (r) => r.length <= 180 && r.endsWith('.pdf')],
    ];
    let kotu = [];
    for (const [giris, kontrol] of durumlar) {
      let r;
      try { r = f(giris); } catch (e) { kotu.push(String(giris).slice(0, 20) + ' HATA'); continue; }
      if (!kontrol(r)) kotu.push(JSON.stringify(giris).slice(0, 24) + ' → ' + JSON.stringify(r).slice(0, 30));
    }
    kk(durumlar.length + ' dosya adı senaryosu güvenli', kotu.length === 0, kotu.join(' | '));
  }
  // v3.97 — indirme mantığı app/indirme-yonetici.js modülüne taşındı (rehber §2).
  // main.js will-download'ı indirmeKur() ile delege eder; modül dosya adı temizleme
  // ve benzersiz yol üretimiyle güvenliği sağlar.
  kk('will-download indirmeKur ile delege eder', /will-download[\s\S]{0,600}indirmeKur\(/.test(k));
  const indirmeModul = fs.readFileSync(path.join(__dirname, '..', 'app', 'indirme-yonetici.js'), 'utf8');
  kk('indirme modülü dosya adı temizleme sağlıyor', /dosyaAdiTemizle/.test(indirmeModul));
  kk('indirme modülü benzersiz yol üretimi sağlıyor', /benzersizYol/.test(indirmeModul));
  kk('indirme modülü XDG downloads dizini tespiti yapıyor', /indirmeDiziniBul/.test(indirmeModul));
}

// ===========================================================================
// 5) HARİCİ TARAYICI
// ===========================================================================
console.log('  --- 5) harici tarayıcı ---');
{
  // DİKKAT: yalnız ÇAĞRIYU say ('openExternal' bir izin ADI olarak da geçiyor)
  const sayi = (k.match(/shell\.openExternal\s*\(/g) || []).length;
  kk('shell.openExternal YALNIZ 1 yerde ÇAĞRILIYOR', sayi === 1, '(bulunan: ' + sayi + ')');
  // v3.49: harici_ac() ARTIK ÖN DENETİMLE BAŞLIYOR (şema denetimi, günlük, sayaç),
  // bu yüzden openExternal 400 karakterlik pencerenin DIŞINDA kalıyor.
  // Gevşetmek yerine fonksiyonun TAM GÖVDESİ çıkarılıp ona bakılıyor.
  const govde = (() => {
    const i = k.indexOf('function harici_ac(');
    if (i < 0) return '';
    let d = 0;
    for (let j = k.indexOf('{', i); j < k.length; j++) {
      if (k[j] === '{') d++; else if (k[j] === '}') { d--; if (d === 0) return k.slice(i, j + 1); }
    }
    return '';
  })();
  kk('harici açma yalnız harici_ac() içinde — ve harici_ac() açıkça çıkıyor',
    govde.length > 0 && /openExternal\s*\(/.test(govde), '(gövde: ' + govde.length + ' karakter)');
  kk('sayfadan gelen istekte otomatik harici açma YOK',
    !/setWindowOpenHandler[\s\S]{0,400}openExternal/.test(k));
  kk('yönlendirmede otomatik harici açma YOK',
    !/did-navigate[\s\S]{0,400}openExternal/.test(k));
}

// ===========================================================================
// 6-7) SERTİFİKA + WEBVIEW
// ===========================================================================
console.log('  --- 6-7) sertifika / webview ---');
// v3.59 — BU TEST DÜZELTİLDİ. Eskiden "preventDefault var" diyordu ve YANLIŞ
// davranışı kilitliyordu. Gerçek Electron 45.4.1 ölçümü (kendinden imzalı
// sertifika, Xvfb):
//   preventDefault()      -> ne did-finish-load ne did-fail-load; sayfa ASKIDA
//   hiçbir şey yapmamak   -> sayfa GÜVENSİZ yüklenir (sessiz kabul)
//   callback(false)       -> did-fail-load(-202); "Sayfa yüklenemedi" ekranı çıkar
// Doğrusu callback(false); preventDefault çağrılmamalı.
{
  const blok = (k.match(/certificate-error[\s\S]{0,600}/) || [''])[0];
  kk('sertifika hatası geri çağrı ile reddediliyor (callback(false))',
    /geriCagri\(false\)|callback\(false\)|cb\(false\)/.test(blok));
  kk('sertifika hatasında preventDefault ÇAĞRILMIYOR (sayfayı askıda bırakır)',
    !/olay\.preventDefault\(\)/.test(blok));
}
kk('sertifika hatası günlüğe yazılıyor', /certificate-error[\s\S]{0,400}gl\(/.test(k));
kk('webview eklenirse engellenir', /will-attach-webview[\s\S]{0,200}olay\.preventDefault\(\)/.test(k));

// ===========================================================================
// 8) PRELOAD SIZINTISI
// ===========================================================================
console.log('  --- 8) preload ---');
{
  const expose = p.match(/exposeInMainWorld\([^,]+,\s*\{([\s\S]*?)\}\);/);
  // v3.97 — iki güvenli contextBridge açısı: arenaUygulama ve arenaIndirme
  kk('sayfaya açılan API beyaz listeli (exposeInMainWorld 2 çağrı)',
    (p.match(/exposeInMainWorld/g) || []).length === 2);
  kk('sayfaya ipcRenderer AÇILMIYOR',
    !/exposeInMainWorld[\s\S]{0,500}ipcRenderer\s*[,}]/.test(p));
  kk('sayfaya require/node AÇILMIYOR',
    !/exposeInMainWorld[\s\S]{0,500}\b(require|process\.binding|module)\b/.test(p));
  kk('preload yalnız bilinen zararsız alanları paylaşıyor',
    !!expose && /surum|platform|bilgi/.test(expose[1]));
  // v3.97 — indirme paneli 5 yeni ipcRenderer.send kanalı kullanır; hepsi whitelist'te
  const sendKanallari = [...p.matchAll(/ipcRenderer\.send\('\s*'([^']+)'/g)].map((x) => x[1]);
  const GUVENLI_SEND = [
    'arena:giris-tiklamasi', 'arena:bul-sonuc',
    'arena:indirme-konum-sec', 'arena:indirme-iptal', 'arena:indirme-klasor-ac',
    'arena:indirme-dosya-ac', 'arena:indirme-liste-iste',
  ];
  const gucsuz = sendKanallari.filter((c) => !GUVENLI_SEND.includes(c));
  kk('ipcRenderer.send kanalları hepsi beyaz listede', gucsuz.length === 0,
    'güvenli olmayan: ' + gucsuz.join(', '));
}


// ===========================================================================
// 9) HER PENCERE KENDİ AYARINI VERİYOR MU (v3.42)
//
//    v3.41'e kadar 3 pencere (tanı / yedek / pano testi) `webPreferences`
//    HİÇ vermiyordu → Electron varsayılanı sandbox:false. Yukarıdaki 1)
//    bölümü yalnız VAR OLAN blokları denetlediği için bu boşluğu görmüyordu.
//    Artık her `new BrowserWindow(` çağrısı kendi gövdesinde ölçülür.
// ===========================================================================
console.log('  --- 9) her pencere webPreferences veriyor ---');
{
  // her new BrowserWindow( ... ) çağrısının gövdesini parantez sayarak çıkar
  const govdeler = [];
  const desen = /new BrowserWindow\(/g;
  let m;
  while ((m = desen.exec(k))) {
    let d = 0, bas = m.index + m[0].length - 1;
    for (let j = bas; j < k.length; j++) {
      if (k[j] === '(') d++;
      else if (k[j] === ')') { d--; if (d === 0) { govdeler.push(k.slice(bas, j + 1)); break; } }
    }
  }
  kk('BrowserWindow çağrıları bulundu', govdeler.length >= 6, '(bulunan: ' + govdeler.length + ')');

  const ayarsiz = [];
  govdeler.forEach((g, i) => {
    // v3.109: çağrı argümanı BİR DEĞİŞKEN olabilir (pencere_olustur'daki
    // `new BrowserWindow(secenek)` — devir geometrisi koşula bağlı). Basit
    // tanımlayıcıysa, değişkenin nesne değişmezinin webPreferences içerdiğini
    // AYNI dosyada doğrula; içi boşsa yine kırmızıya düşer.
    let incelenecek = g;
    const tekDegisken = /^\(\s*([A-Za-z_$][\w$]*)\s*\)$/.exec(g);
    if (tekDegisken) {
      const ad = tekDegisken[1];
      const t = new RegExp('(let|const|var)\\s+' + ad + '\\s*=\\s*\\{');
      const tm = t.exec(k);
      if (tm) {
        // değişmez gövdesini parantez parantez sayarak topla
        let d = 0, bas = k.indexOf('{', tm.index);
        for (let j = bas; j < k.length; j++) {
          if (k[j] === '{') d++;
          else if (k[j] === '}') { d--; if (d === 0) { incelenecek = k.slice(bas, j + 1); break; } }
        }
        // koşullu atamalar (secenek.x = ...) gövdeye girmez; webPreferences
        // anahtarının değişmezde OLMASI yeter — ek atamalar güvenlik ayarını
        // değiştirmez. İç bulgu aşağıdaki varMi testini tetikler.
      }
    }
    const varMi = /webPreferences\s*:/.test(incelenecek) ||
      /ana_pencere_secenekleri\s*\(/.test(incelenecek) ||
      /\bBrowserWindow\.getFocusedWindow\(\)/.test(incelenecek);
    if (!varMi) ayarsiz.push('çağrı#' + i + ': ' + g.replace(/\s+/g, ' ').slice(0, 60));
  });
  kk('HER pencere webPreferences alıyor (ayarsız pencere YOK)',
    ayarsiz.length === 0, ayarsiz.join(' | '));

  // ayarların kaynağı tek fonksiyon mu
  const tekKaynak = /function guvenli_web_preferences\(/.test(k);
  kk('pencere ayarlarının tek kaynağı var (guvenli_web_preferences)', tekKaynak);
  kk('ayar fonksiyonu sandbox: true veriyor',
    (() => { const g = al('guvenli_web_preferences'); return !!g && /sandbox:\s*true/.test(g); })());
  kk('ayar fonksiyonu nodeIntegration: false veriyor',
    (() => { const g = al('guvenli_web_preferences'); return !!g && /nodeIntegration:\s*false/.test(g); })());
  kk('ayar fonksiyonu webviewTag: false veriyor',
    (() => { const g = al('guvenli_web_preferences'); return !!g && /webviewTag:\s*false/.test(g); })());
  kk('ayar fonksiyonu webSecurity: false GEÇMİYOR',
    (() => { const g = al('guvenli_web_preferences'); return !!g && !/webSecurity:\s*false/.test(g); })());
}

// ===========================================================================
// 10) IPC GÖNDERİCİ DOĞRULAMASI (v3.42)
//     "arena:bul-sonuc" herhangi bir webContents'ten kabul ediliyordu.
// ===========================================================================
console.log('  --- 10) ipc gönderici doğrulaması ---');
{
  const bul = k.slice(k.indexOf("ipcMain.on('arena:bul-sonuc'"));
  const govde = bul.slice(0, 1400);
  kk('bul-sonuc göndericiyi doğruluyor', /bilinen_pencere_mi\s*\(/.test(govde));
  kk('bilinmeyen gönderici reddediliyor', /bilinen_pencere_mi[\s\S]{0,120}return/.test(govde));
  kk('işlem adı beyaz listede', /BUL_ISLEMLERI\.includes\s*\(/.test(govde));
  const wp = al('bilinen_pencere_mi');
  kk('bilinen_pencere_mi yalnız tanımlı pencereleri kabul ediyor',
    !!wp && /webContents\s*===\s*wc/.test(wp) && /isDestroyed/.test(wp));

  // v3.97 — 2 mevcut + 5 yeni indirme kanalı = 7 ipcMain kanalı; hepsi whitelist'te
  const kanallar = [...k.matchAll(/ipcMain\.(?:on|handle)\(\s*'([^']+)'/g)].map((x) => x[1]);
  const GUVENLI_IPCMAIN = [
    'arena:giris-tiklamasi', 'arena:bul-sonuc',
    'arena:indirme-konum-sec', 'arena:indirme-iptal', 'arena:indirme-klasor-ac',
    'arena:indirme-dosya-ac', 'arena:indirme-liste-iste',
  ];
  const gucsuz = kanallar.filter((c) => !GUVENLI_IPCMAIN.includes(c));
  kk('ipcMain kanalları hepsi beyaz listede (7 kanal)',
    gucsuz.length === 0 && kanallar.length === 7,
    'bulunan: ' + kanallar.join(', ') + ', güvenli olmayan: ' + gucsuz.join(', '));
}

console.log('');
console.log(hata === 0 ? 'SONUÇ: GÜVENLİK DOĞRU (' + (toplam - hata) + '/' + toplam + ')'
  : 'SONUÇ: ' + hata + ' GÜVENLİK AÇIĞI (' + (toplam - hata) + '/' + toplam + ')');
process.exit(hata === 0 ? 0 : 1);
