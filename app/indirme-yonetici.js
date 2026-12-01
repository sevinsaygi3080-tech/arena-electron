// ============================================================================
//  Arena AI — Mini İndirme Yöneticisi (ana işlem)
//
//  Görevler:
//    * Electron 'will-download' olayını karşılar (main.js çağırır).
//    * Güvenli dosya adı ve çakışmayan kayıt yolu üretir.
//    * İlerleme / bitiş olaylarını TÜM pencerelere IPC ile yayınlar.
//    * renderer'dan gelen id tabanlı istekleri (konum/iptal/aç/liste) karşılar.
//
//  ÖNEMLİ: Bu dosya arena-ai-appimage.sh içindeki INDIRMEYONETICI heredoc'u ile
//  BİR AYNI tutulmalıdır. Davranış testi:
//    node testler/indirme-yonetici-test.js
// ============================================================================

'use strict';

const { app, dialog, shell, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Sabitler
const EN_FAZLA_KAYIT = 200;       // bellek sızıntısına karşı üst sınır
const TEMIZLEME_MS = 60_000;      // biten kaydın listeye kadar tutulma süresi
const ILERLEME_ARALIGI_MS = 120;  // IPC seçim yığınını önleyen asgari aralık
const MAX_DOSYA_ADI = 180;

const INDIREMLER = new Map();
let INDIRME_ID = 0;

function sonrakiId() {
  INDIRME_ID += 1;
  return INDIRME_ID;
}

function guvenliCagir(fn, varsayilan) {
  try {
    const sonuc = fn();
    return sonuc === undefined || sonuc === null ? varsayilan : sonuc;
  } catch {
    return varsayilan;
  }
}

// ---------------------------------------------------------------------------
// Dosya adı temizleme
//   * Yol ayırıcıları, kontrol karakterleri ve '..' etkisizleştirilir.
//   * HTML özel karakterleri de kaldırılır: preload paneli dosya adını
//     innerHTML içine yazıyor (latent XSS'i burada da kapatıyoruz).
//   * Uzantı korunarak uzunluk sınırlanır.
// ---------------------------------------------------------------------------
function dosyaAdiTemizle(ad) {
  let s = String(ad === undefined || ad === null ? '' : ad);

  s = s.replace(/[\\/\x00-\x1f\x7f<>|"'`$&]/g, '_');
  s = s.replace(/\.\./g, '_');
  s = s.replace(/^\.+/, '_').trim();

  if (!s || /^\.*$/.test(s)) s = 'indirilen-dosya';

  // Windows / taşınabilirlik açısından rezerve adlar
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(s)) s = '_' + s;

  if (s.length > MAX_DOSYA_ADI) {
    const nokta = s.lastIndexOf('.');
    const uzanti = nokta > 0 && s.length - nokta <= 12 ? s.slice(nokta) : '';
    s = s.slice(0, MAX_DOSYA_ADI - uzanti.length) + uzanti;
  }
  return s;
}

// ---------------------------------------------------------------------------
// İndirme klasörü: KULLANICI AYARI -> XDG -> user-dirs.dirs -> Electron -> yaygın adlar
//   KULLANICI AYARI: ~/.local/share/arena-ai/indirme-klasoru.json (menüden seçilir)
// ---------------------------------------------------------------------------
function indirmeDiziniBul() {
  const ev = os.homedir();
  const adaylar = [];

  // 1) Kullanıcı menüden belirlediği varsayılan indirme klasörü (öncelikli)
  try {
    const veri = process.env.XDG_DATA_HOME || path.join(ev, '.local', 'share');
    const ayarDosya = path.join(veri, 'arena-ai', 'indirme-klasoru.json');
    const icerik = fs.readFileSync(ayarDosya, 'utf8');
    const nesne = JSON.parse(icerik);
    if (nesne && nesne.dizin) {
      const mutlak = path.resolve(String(nesne.dizin));
      if (fs.statSync(mutlak).isDirectory()) return mutlak;
    }
  } catch { /* ayar dosyası yok veya bozuk -> sonraki aday */ }

  if (process.env.XDG_DOWNLOAD_DIR) {
    adaylar.push(String(process.env.XDG_DOWNLOAD_DIR).replace(/\$\{?HOME\}?/g, ev));
  }

  guvenliCagir(() => {
    const dosya = path.join(ev, '.config', 'user-dirs.dirs');
    if (fs.existsSync(dosya)) {
      const eslesme = /^XDG_DOWNLOAD_DIR\s*=\s*"([^"]+)"/m.exec(fs.readFileSync(dosya, 'utf8'));
      if (eslesme) adaylar.push(eslesme[1].replace(/\$\{?HOME\}?/g, ev));
    }
  }, undefined);

  adaylar.push(guvenliCagir(() => app.getPath('downloads'), '') || '');
  adaylar.push(path.join(ev, 'İndirilenler'));
  adaylar.push(path.join(ev, 'indirilenler'));
  adaylar.push(path.join(ev, 'Downloads'));
  adaylar.push(path.join(ev, 'downloads'));
  adaylar.push(ev);

  for (const aday of adaylar) {
    if (!aday) continue;
    try {
      const mutlak = path.resolve(String(aday));
      if (mutlak === path.parse(mutlak).root) continue;
      if (fs.statSync(mutlak).isDirectory()) return mutlak;
    } catch { /* sonraki aday */ }
  }
  return path.resolve(ev);
}

function yolDoluMu(yol) {
  // lstat: bozuk symlink'ler de "dolu" sayılır, üzerine yazılmaz.
  try { fs.lstatSync(yol); return true; } catch { return false; }
}

function benzersizYol(dizin, ad) {
  const temel = path.join(dizin, ad);
  if (!yolDoluMu(temel)) return temel;

  const uzanti = path.extname(ad);
  const govde = uzanti ? ad.slice(0, -uzanti.length) : ad;
  for (let i = 1; i <= 100; i += 1) {
    const aday = path.join(dizin, govde + ' (' + i + ')' + uzanti);
    if (!yolDoluMu(aday)) return aday;
  }
  return path.join(dizin, govde + ' (' + Date.now() + ')' + uzanti);
}

function yolKlasordeMi(yol, klasor) {
  try {
    const a = path.resolve(String(yol));
    const b = path.resolve(String(klasor));
    return a === b || a.startsWith(b + path.sep);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// IPC yayını: indirme olayları tüm pencerelere gider; böylece menüden panel
// başka bir pencerede açıldığında da liste güncel kalır.
// ---------------------------------------------------------------------------
function indirmeOlayiGonder(_wc, kanal, veri) {
  try {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w || typeof w.isDestroyed === 'function' && w.isDestroyed()) continue;
      guvenliCagir(() => { w.webContents.send(kanal, veri); }, undefined);
    }
  } catch { /* pencere yoksa sessiz geç */ }
}

function listele() {
  const liste = [];
  for (const [id, k] of INDIREMLER) {
    liste.push({
      id,
      dosyaAdi: k.dosyaAdi,
      onerilenYol: k.onerilenYol,
      secilenYol: k.secilenYol || null,
      mevcut: k.mevcut || 0,
      toplam: k.toplam || 0,
      durum: k.durum || 'hazirlaniyor',
      yuzde: k.toplam > 0 ? Math.min(100, Math.round((k.mevcut / k.toplam) * 100)) : 0,
      yol: k.yol || k.secilenYol || k.onerilenYol || '',
    });
  }
  return liste;
}

function kayitSinirla() {
  while (INDIREMLER.size >= EN_FAZLA_KAYIT) {
    const enEskiId = INDIREMLER.keys().next().value;
    if (enEskiId === undefined) break;
    kayitSil(enEskiId);
  }
}

function kayitSil(id) {
  const k = INDIREMLER.get(id);
  if (k && k.temizlemeZamanlayici) {
    try { clearTimeout(k.temizlemeZamanlayici); } catch { }
  }
  INDIREMLER.delete(id);
}

// ---------------------------------------------------------------------------
// Yeni indirme kaydı. (Eski sürümde burada `kayit` tanımlanmadan kullanılıyordu
// ve her indirmede ReferenceError fırlıyordu.)
// ---------------------------------------------------------------------------
function indirmeKur(_olay, oge, wc) {
  const id = sonrakiId();
  const ad = dosyaAdiTemizle(guvenliCagir(() => oge.getFilename(), '') || 'indirilen-dosya');
  const dizin = indirmeDiziniBul();
  const onerilenYol = benzersizYol(dizin, ad);
  const url = guvenliCagir(() => oge.getURL(), '') || '';

  const kayit = {
    id,
    oge,
    wc,
    dizin,
    dosyaAdi: ad,
    onerilenYol,
    secilenYol: null,
    secilenDizin: null,
    yol: onerilenYol,
    mevcut: 0,
    toplam: 0,
    yuzde: 0,
    durum: 'hazirlaniyor',
    sonYuzde: -1,
    sonDurum: '',
    sonGonderim: 0,
    bitirildi: false,
    temizlemeZamanlayici: null,
  };

  kayitSinirla();
  INDIREMLER.set(id, kayit);

  // Electron indirmeyi kendi yönetiyor; setSavePath yalnızca ipucu.
  guvenliCagir(() => { oge.setSavePath(onerilenYol); }, undefined);

  indirmeOlayiGonder(wc, 'arena:indirme-basladi', {
    id, dosyaAdi: ad, onerilenYol, url,
  });

  function ilerlemeyiYayinla(zorla) {
    const k = INDIREMLER.get(id);
    if (!k || k.bitirildi) return;

    k.mevcut = Math.max(0, guvenliCagir(() => Number(oge.getReceivedBytes()) || 0, 0));
    k.toplam = Math.max(0, guvenliCagir(() => Number(oge.getTotalBytes()) || 0, 0));
    const duraklatildi = guvenliCagir(() => !!oge.isPaused(), false);
    k.durum = duraklatildi ? 'durduruldu' : 'indiriliyor';
    k.yuzde = k.toplam > 0 ? Math.min(100, Math.round((k.mevcut / k.toplam) * 100)) : 0;

    const simdi = Date.now();
    const degisti = k.yuzde !== k.sonYuzde || k.durum !== k.sonDurum;
    if (!zorla && !degisti && simdi - k.sonGonderim < ILERLEME_ARALIGI_MS) return;

    k.sonGonderim = simdi;
    k.sonYuzde = k.yuzde;
    k.sonDurum = k.durum;
    indirmeOlayiGonder(k.wc, 'arena:indirme-guncelle', {
      id, mevcut: k.mevcut, toplam: k.toplam, durum: k.durum, yuzde: k.yuzde,
    });
  }

  guvenliCagir(() => { oge.on('updated', () => ilerlemeyiYayinla(false)); }, undefined);
  guvenliCagir(() => { oge.on('paused', () => ilerlemeyiYayinla(true)); }, undefined);
  guvenliCagir(() => { oge.on('resumed', () => ilerlemeyiYayinla(true)); }, undefined);

  guvenliCagir(() => {
    oge.once('done', (_e, durum) => {
      const k = INDIREMLER.get(id);
      if (!k || k.bitirildi) return;
      k.bitirildi = true;
      k.durum = durum === 'completed' ? 'tamamlandi'
        : durum === 'canceled' ? 'iptal' : 'hata';
      k.yuzde = k.durum === 'tamamlandi' ? 100 : (k.yuzde || 0);
      k.yol = guvenliCagir(() => oge.getSavePath(), '') || k.secilenYol || onerilenYol;

      indirmeOlayiGonder(k.wc, 'arena:indirme-bitti', {
        id, durum: k.durum, yol: k.yol, dosyaAdi: k.dosyaAdi,
      });
      k.temizlemeZamanlayici = setTimeout(() => kayitSil(id), TEMIZLEME_MS);
    });
  }, undefined);

  return id;
}

// ---------------------------------------------------------------------------
// "Konumu Seç": kullanıcı kayıt dialoguyla yol belirler. Yalnızca kayıtlı id
// kabul edilir; renderer ham yol gönderemez.
// ---------------------------------------------------------------------------
function konumuSec(id, _wc) {
  const k = INDIREMLER.get(Number(id));
  if (!k) return { basarili: false, neden: 'indirme bulunamadı' };

  const pencere = guvenliCagir(() => BrowserWindow.getFocusedWindow(), null) || null;
  const secim = guvenliCagir(() => dialog.showSaveDialogSync(pencere, {
    defaultPath: k.secilenYol || k.onerilenYol,
    title: k.dosyaAdi + ' — kaydet',
    buttonLabel: 'Kaydet',
  }), null);

  if (!secim || secim.canceled || !secim.filePath) {
    return { basarili: false, neden: 'iptal' };
  }

  const hamYol = String(secim.filePath);
  const klasor = path.dirname(hamYol);
  const temizAd = dosyaAdiTemizle(path.basename(hamYol));
  const guvenliYol = path.join(klasor, temizAd);

  k.secilenDizin = klasor;
  k.secilenYol = guvenliYol;
  k.yol = guvenliYol;
  guvenliCagir(() => { k.oge.setSavePath(guvenliYol); }, undefined);

  indirmeOlayiGonder(k.wc, 'arena:indirme-konum-secildi', { id: k.id, yol: guvenliYol });
  return { basarili: true, yol: guvenliYol };
}

function iptal(id) {
  const k = INDIREMLER.get(Number(id));
  if (!k || k.bitirildi) return false;
  const ok = guvenliCagir(() => { k.oge.cancel(); return true; }, false);
  if (!ok) return false;
  k.durum = 'iptal';
  k.yuzde = 0;
  indirmeOlayiGonder(k.wc, 'arena:indirme-guncelle', {
    id: k.id, mevcut: k.mevcut, toplam: k.toplam, durum: 'iptal', yuzde: 0,
  });
  return true;
}

// ---------------------------------------------------------------------------
// Dosya açma: renderer yalnızca id gönderir. Yol map'ten çözülür ve yalnızca
// kayıtlı indirme dizinleri altındaysa açılır.
// ---------------------------------------------------------------------------
function dosyayiAc(id) {
  const k = INDIREMLER.get(Number(id));
  if (!k) return false;

  const yol = k.yol || k.secilenYol || k.onerilenYol;
  if (!yol) return false;

  const izinliKlasorler = [k.dizin, k.secilenDizin].filter(Boolean);
  if (!izinliKlasorler.some((d) => yolKlasordeMi(yol, d))) return false;
  if (!yolDoluMu(yol)) return false;

  try { shell.showItemInFolder(yol); return true; } catch { /* sıradaki */ }
  try { shell.openPath(yol); return true; } catch { return false; }
}

module.exports = {
  indirmeKur,
  konumuSec,
  iptal,
  dosyayiAc,
  listele,
  kaldir: kayitSil,
  INDIREMLER,
  indirmeOlayiGonder,
  dosyaAdiTemizle,
  benzersizYol,
};
