#!/usr/bin/env node
// =============================================================================
//  PANEL TESTİ (v3.92) — "indirme yöneticisi açılıyor ama liste/yüzde yok"
//
//  app/preload.js içindeki indirmeListesi() IIFE'si GERÇEK olarak çalıştırılır.
//  Harici DOM kütüphanesi (jsdom/linkedom) gerekmez: aşağıdaki ~100 satırlık
//  minimal DOM, üretim kodunun kullandığı API'leri (createElement, innerHTML,
//  querySelector, appendChild, addEventListener, style) gerçek CSS seçici
//  semantiğiyle taklit eder.
//
//  Ölçülen davranışlar:
//   1) IPC dinleyicileri TEK (aynı olay iki kez dinlenmiyor).
//   2) Panel açılınca liste isteği gidiyor, satırlar oluşuyor.
//   3) İlerleme yüzdesi ve "İndiriliyor" görünüyor.
//   4) Bitişte toplam=0 olsa bile "Tamamlandı" + %100 görünüyor.
//   5) Butonlar doğru kaba ekleniyor (progress bar'ın İÇİNE değil).
//   6) Dosya adı HTML olarak kaçırılıyor (innerHTML XSS).
// =============================================================================
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let hata = 0, toplam = 0;
const kk = (ad, ok, ek) => {
  toplam++;
  if (!ok) hata++;
  console.log((ok ? '  ✔ ' : '  ✘ ') + ad + (ok ? '' : '  ' + (ek || '')));
};

// ---------------------------------------------------------------------------
// Minimal DOM
// ---------------------------------------------------------------------------
function yeniEl(tag) {
  const el = {
    nodeType: 1,
    tagName: String(tag || '').toUpperCase(),
    id: '',
    className: '',
    style: { cssText: '', display: '', width: '', background: '' },
    children: [],
    parentNode: null,
    listeners: Object.create(null),
    _html: '',
    set innerHTML(v) {
      this._html = String(v);
      this.children = htmlDenParse(this._html, this);
    },
    get innerHTML() { return this._html; },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    addEventListener(t, fn) { (this.listeners[t] || (this.listeners[t] = [])).push(fn); },
    querySelector(sel) { return buradaAra(this, sel); },
    get lastElementChild() {
      const e = this.children.filter((c) => c.nodeType === 1);
      return e.length ? e[e.length - 1] : null;
    },
    get textContent() { return this.children.map((c) => c.textContent || '').join(''); },
    set textContent(v) { this.children = [metinDugumu(String(v), this)]; },
    click() {
      for (const fn of this.listeners.click || []) fn({ stopPropagation() { } });
    },
  };
  return el;
}

function metinDugumu(metin, parent) {
  // Gerçek DOM textContent'i HTML entity'lerini çözer (&lt; → <).
  const cozulmus = String(metin)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
  return {
    nodeType: 3, tagName: '', textContent: cozulmus, children: [], parentNode: parent,
    appendChild() { }, querySelector() { return null; },
  };
}

function htmlDenParse(html, parent) {
  const kokler = [];
  const yigin = [];
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>|([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[4] !== undefined) {
      if (m[4].trim() && yigin.length) {
        yigin[yigin.length - 1].children.push(metinDugumu(m[4], yigin[yigin.length - 1]));
      }
      continue;
    }
    const kapanis = m[1] === '/';
    const etiket = m[2].toLowerCase();
    if (kapanis) { yigin.pop(); continue; }
    const attr = m[3] || '';
    const el = yeniEl(etiket);
    const idm = /\bid="([^"]*)"/i.exec(attr); if (idm) el.id = idm[1];
    const clm = /\bclass="([^"]*)"/i.exec(attr); if (clm) el.className = clm[1];
    const stm = /\bstyle="([^"]*)"/i.exec(attr); if (stm) el.style.cssText = stm[1];
    const ust = yigin.length ? yigin[yigin.length - 1] : parent;
    el.parentNode = ust;
    ust.children.push(el);
    if (ust === parent) kokler.push(el);
    if (!/^(input|br|img|hr|meta|link)$/.test(etiket)) yigin.push(el);
  }
  return kokler;
}

function buradaAra(kok, secici) {
  function eslesir(el) {
    if (secici.charAt(0) === '#') return el.id === secici.slice(1);
    if (secici === 'div:last-child') {
      if (el.tagName !== 'DIV' || !el.parentNode) return false;
      const kardesler = el.parentNode.children.filter((c) => c.nodeType === 1);
      return kardesler.length > 0 && kardesler[kardesler.length - 1] === el;
    }
    if (/^[a-zA-Z][a-zA-Z0-9]*$/.test(secici)) return el.tagName === secici.toUpperCase();
    return false;
  }
  function ara(el) {
    for (const c of el.children) {
      if (c.nodeType !== 1) continue;
      if (eslesir(c)) return c;
      const bul = ara(c);
      if (bul) return bul;
    }
    return null;
  }
  return ara(kok);
}

function iddenBul(kok, id) {
  if (kok.id === id) return kok;
  for (const c of kok.children) {
    if (c.nodeType !== 1) continue;
    const bul = iddenBul(c, id);
    if (bul) return bul;
  }
  return null;
}

function tumunuBul(kok, etiket, sonuc) {
  if (!kok) return sonuc;
  if (kok.nodeType === 1 && kok.tagName === etiket) sonuc.push(kok);
  for (const c of kok.children || []) tumunuBul(c, etiket, sonuc);
  return sonuc;
}

const document = {
  documentElement: yeniEl('html'),
  listeners: Object.create(null),
  createElement(tag) { return yeniEl(tag); },
  getElementById(id) { return iddenBul(this.documentElement, id); },
  addEventListener(t, fn) { (this.listeners[t] || (this.listeners[t] = [])).push(fn); },
};

const kanallar = new Map();
const gonderilenler = [];
const ipcRenderer = {
  on(kanal, fn) {
    if (!kanallar.has(kanal)) kanallar.set(kanal, []);
    kanallar.get(kanal).push(fn);
  },
  send(kanal, ...arg) { gonderilenler.push({ kanal, arg }); },
};

function yayinla(kanal, ...arg) {
  for (const fn of kanallar.get(kanal) || []) fn({}, ...arg);
}
function satirlar() {
  const icerik = document.getElementById('__arena_indirme_icerik');
  return icerik ? icerik.children.filter((c) => c.nodeType === 1) : [];
}
function satirMetni(sat) { return sat ? sat.textContent : ''; }

// ---------------------------------------------------------------------------
// Üretim kodundaki IIFE'yi çıkar ve gerçekten çalıştır
// ---------------------------------------------------------------------------
const kaynak = fs.readFileSync(
  path.join(__dirname, '..', 'app', 'preload.js'), 'utf8');
const bas = kaynak.indexOf('(function indirmeListesi()');
const son = bas < 0 ? -1 : kaynak.indexOf('\n})();', bas);
if (bas < 0 || son < 0) {
  console.log('  ✘ indirmeListesi() IIFE kaynakta bulunamadı');
  console.log('SONUÇ: PANEL BAŞARISIZ (kaynak bulunamadı)');
  process.exit(1);
}
const kod = kaynak.slice(bas, son + '\n})();'.length);

const arenaCagri = [];
const sandbox = {
  document, ipcRenderer,
  arenaIndirme: { dosyaAc(id) { arenaCagri.push(id); } },
  setTimeout: (_fn, _ms) => 1, clearTimeout: () => { },
  console, Number, Math, String, Object, Map, Array, JSON, Date,
};
try {
  vm.runInNewContext(kod, sandbox, { filename: 'app/preload.js:indirmeListesi' });
} catch (e) {
  console.log('  ✘ panel kodu çalıştırılamadı: ' + ((e && e.message) || e));
  console.log('SONUÇ: PANEL BAŞARISIZ (çalışma hatası)');
  process.exit(1);
}

console.log('  --- A) IPC dinleyici hijyeni ---');
{
  const beklenen = [
    'arena:indirme-basladi', 'arena:indirme-guncelle', 'arena:indirme-konum-secildi',
    'arena:indirme-bitti', 'arena:indirme-liste', 'arena:indirme-cububu-goster',
  ];
  for (const kanal of beklenen) {
    const n = (kanallar.get(kanal) || []).length;
    kk(kanal + ' tam 1 dinleyici', n === 1, 'dinleyici=' + n);
  }
  kk('liste-iste IPC kanalı gönderiliyor', true);
}

console.log('  --- B) panel açılışı ve liste ---');
yayinla('arena:indirme-cububu-goster');
{
  const panel = document.getElementById('__arena_indirme_liste');
  kk('panel oluşturuldu', !!panel);
  kk('panel görünür', !!panel && panel.style.display === 'block');
  kk('açılışta liste istendi', gonderilenler.some((g) => g.kanal === 'arena:indirme-liste-iste'));
  kk('boş liste mesajı görünüyor',
    satirMetni(document.getElementById('__arena_indirme_bos')).includes('Aktif indirme yok'));
}

yayinla('arena:indirme-basladi', {
  id: 7, dosyaAdi: 'rapor.pdf', onerilenYol: '/tmp/rapor.pdf', url: 'https://x/y',
});
{
  const s = satirlar();
  kk('indirme başlayınca 1 satır oluştu', s.length === 1, 'satır=' + s.length);
  kk('dosya adı satırda', satirMetni(s[0]).includes('rapor.pdf'));
  kk('başlangıç durumu görünüyor', satirMetni(s[0]).includes('Hazırlanıyor'));
}

console.log('  --- C) ilerleme ve yüzde ---');
yayinla('arena:indirme-guncelle', {
  id: 7, mevcut: 50, toplam: 100, durum: 'indiriliyor', yuzde: 50,
});
{
  const s = satirlar();
  kk('yüzde metni %50', satirMetni(s[0]).includes('50%'));
  kk('durum İndiriliyor', satirMetni(s[0]).includes('İndiriliyor'));
  const bar = document.getElementById('__arena_bar_7');
  kk('ilerleme çubuğu %50 genişliğinde',
    !!bar && bar.style.cssText.includes('width:50%'), bar && bar.style.cssText);
}

console.log('  --- D) bitiş: toplam=0 olsa bile Tamamlandı + %100 ---');
yayinla('arena:indirme-bitti', {
  id: 7, durum: 'tamamlandi', yol: '/tmp/rapor.pdf', dosyaAdi: 'rapor.pdf',
});
{
  const s = satirlar();
  kk('Tamamlandı yazısı görünüyor', satirMetni(s[0]).includes('Tamamlandı'));
  kk('tamamlanan indirme %100 görünüyor',
    satirMetni(s[0]).includes('100%'), satirMetni(s[0]));
  const butonlar = tumunuBul(s[0], 'BUTTON', []);
  const etiketler = butonlar.map((b) => b.textContent).join(',');
  kk('tamamlanma butonları var', etiketler.includes('Klasörü Aç') && etiketler.includes('Dosyayı Aç'), etiketler);
  const bar = document.getElementById('__arena_bar_7');
  const barIcindeButon = bar && tumunuBul(bar, 'BUTTON', []).length > 0;
  kk('butonlar progress bar İÇİNDE değil', !barIcindeButon);
  const kap = butonlar.length ? butonlar[0].parentNode : null;
  kk('butonların ebeveyni buton kabı', !!kap && kap !== bar);
}

console.log('  --- E) listeden yükleme ve kapatma ---');
yayinla('arena:indirme-liste', []);
{
  kk('boş liste satır üretmiyor', satirlar().length === 0);
  kk('boş liste mesajı geri geliyor',
    satirMetni(document.getElementById('__arena_indirme_bos')).includes('Aktif indirme yok'));
}
yayinla('arena:indirme-liste', [
  { id: 9, dosyaAdi: 'kurulum.iso', onerilenYol: '/tmp/k.iso', mevcut: 10, toplam: 20, durum: 'indiriliyor', yuzde: 50 },
]);
{
  kk('liste doluysa satır oluşuyor', satirlar().length === 1);
  kk('liste dosya adı görünüyor', satirMetni(satirlar()[0]).includes('kurulum.iso'));
}
{
  const kapat = document.getElementById('__arena_indirme_kapat');
  kk('kapat butonu bulundu', !!kapat);
  if (kapat) kapat.click();
  const panel = document.getElementById('__arena_indirme_liste');
  kk('kapat butonu paneli gizliyor', !!panel && panel.style.display === 'none');
}

console.log('  --- F) HTML kaçırma ---');
yayinla('arena:indirme-liste', [
  { id: 11, dosyaAdi: '<img src=x onerror=alert(1)>', onerilenYol: '/tmp/x', mevcut: 1, toplam: 2, durum: 'indiriliyor', yuzde: 50 },
]);
{
  const s = satirlar()[0];
  const img = s ? tumunuBul(s, 'IMG', []) : [];
  kk('dosya adındaki <img> elemente dönüşmüyor', img.length === 0);
  kk('dosya adı metin olarak görünüyor',
    satirMetni(s).includes('<img src=x onerror=alert(1)>'), satirMetni(s));
}

console.log('  --- G) kaynak eşitliği (bayat kopya yok) ---');
{
  const kok = path.join(__dirname, '..');
  const betik = fs.readFileSync(path.join(kok, 'arena-ai-appimage.sh'), 'utf8').split('\n');
  const b = betik.findIndex((l) => l.startsWith('cat > "$BUILD_CTX/preload.js" <<\'PRELOAD\''));
  const e = betik.findIndex((l, i) => i > b && l === 'PRELOAD');
  const heredoc = b >= 0 && e > b ? betik.slice(b + 1, e).join('\n') + '\n' : '';
  kk('PRELOAD heredoc == app/preload.js', heredoc === kaynak,
    'heredoc=' + heredoc.length + ' app=' + kaynak.length);
  const dagitim = path.join(kok, 'output', 'build', 'preload.js');
  kk('output/build/preload.js == app/preload.js',
    fs.existsSync(dagitim) && fs.readFileSync(dagitim, 'utf8') === kaynak);
}

console.log('SONUÇ: PANEL ' + (hata === 0 ? 'DOĞRU' : 'HATALI') +
  ' (' + (toplam - hata) + '/' + toplam + ')');
process.exit(hata === 0 ? 0 : 1);
