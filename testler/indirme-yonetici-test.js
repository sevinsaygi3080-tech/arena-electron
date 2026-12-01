#!/usr/bin/env node
// =============================================================================
//  İNDİRME YÖNETİCİSİ DAVRANIŞ TESTİ
//
//  Gerçek modülü (app/indirme-yonetici.js) sahte Electron nesneleriyle YÜKLER
//  ve davranışını ölçer. Kaynak metin regex'i DEĞİLDİR.
//
//  Özellikle eski koddaki iki hatayı kilitler:
//    1. INDIREMLER.set(id, kayit) — `kayit` tanımsızdı (ReferenceError).
//    2. main.js, INDIREMLER'i import etmeden doğrudan kullanıyordu.
// =============================================================================
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const EventEmitter = require('node:events');
const Module = require('node:module');

const INDIRME_DIZINI = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-indirme-'));
process.env.XDG_DOWNLOAD_DIR = INDIRME_DIZINI;

const olaylar = [];
const acilan = [];
const secim = { canceled: false, filePath: null };
const pencereler = [{
  isDestroyed: () => false,
  webContents: { send: (kanal, veri) => olaylar.push({ kanal, veri }) },
}];

const electronSahte = {
  app: {
    getPath: (ad) => (ad === 'downloads' ? INDIRME_DIZINI : os.homedir()),
  },
  dialog: {
    showSaveDialogSync: () => (secim.canceled
      ? { canceled: true }
      : { canceled: false, filePath: secim.filePath || path.join(INDIRME_DIZINI, 'secilen.pdf') }),
  },
  shell: {
    showItemInFolder: (yol) => { acilan.push({ yontem: 'klasor', yol }); },
    openPath: (yol) => { acilan.push({ yontem: 'ac', yol }); return Promise.resolve(''); },
  },
  BrowserWindow: {
    getAllWindows: () => pencereler,
    getFocusedWindow: () => pencereler[0],
  },
};

const gercekYukle = Module._load;
Module._load = function (istek) {
  if (istek === 'electron') return electronSahte;
  return gercekYukle.apply(this, arguments);
};
let yonetici;
try {
  yonetici = require('../app/indirme-yonetici.js');
} finally {
  Module._load = gercekYukle;
}

class SahteOge extends EventEmitter {
  constructor(ad, url) {
    super();
    this.ad = ad;
    this.url = url || 'https://arena.ai/dosya';
    this.alinan = 0;
    this.toplam = 100;
    this.durak = false;
    this.kaydedilenYol = '';
    this.iptalEdildi = false;
  }
  getFilename() { return this.ad; }
  getURL() { return this.url; }
  getReceivedBytes() { return this.alinan; }
  getTotalBytes() { return this.toplam; }
  isPaused() { return this.durak; }
  setSavePath(yol) { this.kaydedilenYol = yol; }
  getSavePath() { return this.kaydedilenYol; }
  cancel() { this.iptalEdildi = true; }
}

let hata = 0;
let toplam = 0;
function kk(ad, fn) {
  toplam += 1;
  try {
    fn();
    console.log('  ✔ ' + ad);
  } catch (e) {
    hata += 1;
    console.log('  ✘ ' + ad + '  ' + ((e && e.message) || e));
  }
}

function olayBul(kanal) {
  return olaylar.filter((o) => o.kanal === kanal);
}

console.log('  --- indirme yöneticisi: dosya adı ve yol güvenliği ---');

kk('yol ayırıcıları ve .. etkisizleştiriliyor', () => {
  const temiz = yonetici.dosyaAdiTemizle('../../etc/passwd');
  assert.ok(!temiz.includes('/'));
  assert.ok(!temiz.includes('\\'));
  assert.ok(!temiz.includes('..'));
});

kk('HTML özel karakterleri kaldırılıyor (preload innerHTML)', () => {
  const temiz = yonetici.dosyaAdiTemizle('<img src=x onerror=alert(1)> & "q".pdf');
  assert.ok(!/[<>&"'`]/.test(temiz));
});

kk('boş/uzun dosya adı makul sonuç veriyor', () => {
  assert.equal(yonetici.dosyaAdiTemizle(''), 'indirilen-dosya');
  assert.ok(yonetici.dosyaAdiTemizle('a'.repeat(400)).length <= 180);
  assert.ok(yonetici.dosyaAdiTemizle('rapor.pdf').endsWith('.pdf'));
});

kk('çakışan dosya adına (1) eki geliyor, eski korunuyor', () => {
  fs.writeFileSync(path.join(INDIRME_DIZINI, 'rapor.pdf'), 'eski');
  const yol = yonetici.benzersizYol(INDIRME_DIZINI, 'rapor.pdf');
  assert.match(path.basename(yol), /^rapor \(1\)\.pdf$/);
  assert.equal(fs.readFileSync(path.join(INDIRME_DIZINI, 'rapor.pdf'), 'utf8'), 'eski');
});

console.log('  --- indirme yöneticisi: kayıt ve olay akışı ---');

let id1;
let oge1;

kk('indirmeKur kaydı oluşturuyor (eski ReferenceError yok)', () => {
  oge1 = new SahteOge('rapor.pdf');
  id1 = yonetici.indirmeKur({}, oge1, pencereler[0].webContents);
  const k = yonetici.INDIREMLER.get(id1);
  assert.ok(k, 'kayıt map\'e eklenmedi');
  assert.equal(k.id, id1);
  assert.equal(k.dosyaAdi, 'rapor.pdf');
  assert.equal(k.oge, oge1);
  assert.equal(k.durum, 'hazirlaniyor');
  assert.equal(typeof k.mevcut, 'number');
  assert.equal(typeof k.toplam, 'number');
  assert.ok(k.onerilenYol.endsWith('rapor (1).pdf'));
  assert.equal(oge1.kaydedilenYol, k.onerilenYol);
});

kk('arena:indirme-basladi doğru alanlarla yayınlanıyor', () => {
  const olaylar2 = olayBul('arena:indirme-basladi');
  assert.equal(olaylar2.length, 1);
  assert.equal(olaylar2[0].veri.id, id1);
  assert.equal(olaylar2[0].veri.dosyaAdi, 'rapor.pdf');
  assert.ok(olaylar2[0].veri.onerilenYol.includes('rapor (1).pdf'));
  assert.equal(olaylar2[0].veri.url, oge1.url);
});

kk('ilerleme olayı yüzdeyi doğru hesaplıyor', () => {
  oge1.alinan = 50;
  oge1.emit('updated');
  const g = olayBul('arena:indirme-guncelle');
  assert.ok(g.length >= 1);
  assert.equal(g[g.length - 1].veri.id, id1);
  assert.equal(g[g.length - 1].veri.yuzde, 50);
  assert.equal(g[g.length - 1].veri.durum, 'indiriliyor');
});

kk('aynı yüzde tekrar tekrar IPC yağmuru yapmıyor', () => {
  const once = olayBul('arena:indirme-guncelle').length;
  oge1.emit('updated');
  oge1.emit('updated');
  assert.equal(olayBul('arena:indirme-guncelle').length, once);
  oge1.alinan = 75;
  oge1.emit('updated');
  assert.equal(olayBul('arena:indirme-guncelle').length, once + 1);
});

kk('duraklatma durumu bildiriliyor', () => {
  oge1.durak = true;
  oge1.emit('paused');
  const g = olayBul('arena:indirme-guncelle');
  assert.equal(g[g.length - 1].veri.durum, 'durduruldu');
  oge1.durak = false;
});

kk('bitiş olayı ve kayıt durumu tamamlandi', () => {
  const sonYol = path.join(INDIRME_DIZINI, 'rapor (1).pdf');
  fs.writeFileSync(sonYol, 'yeni');
  oge1.kaydedilenYol = sonYol;
  oge1.emit('done', {}, 'completed');
  const b = olayBul('arena:indirme-bitti');
  assert.equal(b.length, 1);
  assert.equal(b[0].veri.id, id1);
  assert.equal(b[0].veri.durum, 'tamamlandi');
  assert.equal(b[0].veri.yol, sonYol);
  assert.equal(yonetici.INDIREMLER.get(id1).durum, 'tamamlandi');
  yonetici.kaldir(id1);
  assert.equal(yonetici.INDIREMLER.has(id1), false);
});

console.log('  --- indirme yöneticisi: IPC istekleri ---');

kk('iptal yalnızca kayıtlı id için çalışıyor', () => {
  assert.equal(yonetici.iptal(99999), false);
  const oge2 = new SahteOge('iptal.pdf');
  const id2 = yonetici.indirmeKur({}, oge2, pencereler[0].webContents);
  assert.equal(yonetici.iptal(id2), true);
  assert.equal(oge2.iptalEdildi, true);
  assert.equal(yonetici.INDIREMLER.get(id2).durum, 'iptal');
  oge2.emit('done', {}, 'canceled');
  yonetici.kaldir(id2);
});

kk('konum seçimi bilinmeyen id için reddediliyor', () => {
  const r = yonetici.konumuSec(99999);
  assert.equal(r.basarili, false);
});

kk('konum seçimi dosya adını temizleyip olay gönderiyor', () => {
  const oge3 = new SahteOge('konum.pdf');
  const id3 = yonetici.indirmeKur({}, oge3, pencereler[0].webContents);
  secim.canceled = false;
  secim.filePath = path.join(INDIRME_DIZINI, '<script>.pdf');
  const r = yonetici.konumuSec(id3);
  assert.equal(r.basarili, true);
  assert.ok(!/[<>]/.test(path.basename(r.yol)));
  assert.equal(yonetici.INDIREMLER.get(id3).secilenYol, r.yol);
  const k = olayBul('arena:indirme-konum-secildi');
  assert.equal(k[k.length - 1].veri.yol, r.yol);
  oge3.emit('done', {}, 'completed');
  yonetici.kaldir(id3);
});

kk('dosyayı açma dizin dışı yolu reddediyor', () => {
  const oge4 = new SahteOge('guvenli.pdf');
  const id4 = yonetici.indirmeKur({}, oge4, pencereler[0].webContents);
  const k = yonetici.INDIREMLER.get(id4);
  const once = acilan.length;
  k.yol = '/etc/passwd';
  assert.equal(yonetici.dosyayiAc(id4), false);
  assert.equal(acilan.length, once);
  k.yol = path.join(INDIRME_DIZINI, 'guvenli.pdf');
  fs.writeFileSync(k.yol, 'icerik');
  oge4.emit('done', {}, 'completed');
  yonetici.kaldir(id4);
});

kk('liste IPC payload\'ı preload alanlarıyla uyumlu', () => {
  const oge5 = new SahteOge('liste.pdf');
  const id5 = yonetici.indirmeKur({}, oge5, pencereler[0].webContents);
  const liste = yonetici.listele();
  const kayit = liste.find((x) => x.id === id5);
  assert.ok(kayit);
  for (const alan of ['dosyaAdi', 'onerilenYol', 'secilenYol', 'mevcut', 'toplam', 'durum', 'yuzde', 'yol']) {
    assert.ok(Object.prototype.hasOwnProperty.call(kayit, alan), 'eksik alan: ' + alan);
  }
  oge5.emit('done', {}, 'completed');
  yonetici.kaldir(id5);
});

kk('main.js INDIREMLER\'i modülden alıyor (import kilitli)', () => {
  const k = fs.readFileSync(path.join(__dirname, '..', 'arena-ai-appimage.sh'), 'utf8');
  assert.match(k, /const \{ INDIREMLER \} = indirmeYonetici/);
  assert.equal(typeof yonetici.INDIREMLER.get, 'function');
});

fs.rmSync(INDIRME_DIZINI, { recursive: true, force: true });

console.log('\nSONUÇ: İNDİRME YÖNETİCİSİ ' + (hata === 0
  ? 'DOĞRU (' + toplam + '/' + toplam + ')'
  : 'HATALI (' + (toplam - hata) + '/' + toplam + ')'));
process.exitCode = hata === 0 ? 0 : 1;
