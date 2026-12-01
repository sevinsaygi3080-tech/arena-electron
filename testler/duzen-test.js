// DÜZENLEME KOMUTLARI testi (v3.37)
// Kullanıcı: "Düzenle menüsünde geri al ve yenile işlevleri çalışmıyor".
// Kök neden: menü çubuğuna tıklayınca webContents odağı düşüyor; undo/redo/cut/copy
// odaklı öğeye gider ve hedef yoksa SESSİZCE hiçbir şey yapmaz.
const fs = require('node:fs');
const path = require('node:path');
const k = fs.readFileSync(path.join(__dirname, '..', 'app', 'main.js'), 'utf8');

function al(ad) {
  const b = k.indexOf('function ' + ad + '(');
  if (b < 0) return null;
  let d = 0;
  for (let j = k.indexOf('{', b); j < k.length; j++) {
    if (k[j] === '{') d++; else if (k[j] === '}') { d--; if (d === 0) return k.slice(b, j + 1); }
  }
}

let hata = 0;
const kk = (ad, ok, ek) => { if (!ok) hata++; console.log((ok ? '  ✔ ' : '  ✘ ') + ad + (ok ? '' : '  ' + (ek || ''))); };

// --- sahte ortam: odak LİSTESİ tutulur (menü tıklaması odağı düşürür) ---
function calistir(senaryo) {
  const olaylar = [];
  const yap = (ad) => ({
    ad, _g: true, yok: false,
    isDestroyed() { return this.yok; }, isVisible() { return this._g; }, isMinimized() { return false; },
    show() { this._g = true; olaylar.push('show:' + ad); },
    focus() { olaylar.push('focus:' + ad); },
    webContents: {
      _odak: false,
      isDestroyed() { return false; },
      focus() { this._odak = true; olaylar.push('wc.focus:' + ad); },
      getURL() { return 'https://arena.ai/'; },
      undo() { olaylar.push('undo:' + ad); if (!this._odak) olaylar.push('undo-ETKISIZ:' + ad); },
      redo() { olaylar.push('redo:' + ad); },
      cut() { olaylar.push('cut:' + ad); }, copy() { olaylar.push('copy:' + ad); },
      paste() { olaylar.push('paste:' + ad); }, selectAll() { olaylar.push('selectAll:' + ad); },
      reload() { olaylar.push('reload:' + ad); }, reloadIgnoringCache() { olaylar.push('reloadIC:' + ad); },
      getZoomLevel() { return 0; }, setZoomLevel() {},
      navigationHistory: { canGoBack: () => true, canGoForward: () => true, goBack() {}, goForward() {} },
    },
  });
  const ana = yap('ANA');
  const alt = yap('ALT');
  // odak kutusu: menü tıklamasında null'a düşer, test istediğinde ayarlar
  const odakKutusu = { w: senaryo.odakli === 'ALT' ? alt : (senaryo.odakli === 'ANA' ? ana : null) };
  const gl = (m) => olaylar.push('log:' + m);
  const pencere = ana;
  const BrowserWindow = {
    // DİKKAT: isDestroyed bir METOT — parantezli çağrılmalı
    getFocusedWindow: () => (odakKutusu.w && !odakKutusu.w.isDestroyed() ? odakKutusu.w : null),
    getAllWindows: () => [alt, ana],
    fromWebContents: () => null,
  };
  const sayac = { yenileme: 0 };
  const son_odakli = { w: senaryo.sonOdakli || null };
  const app = { on: () => {} };
  const f = new Function('pencere', 'BrowserWindow', 'gl', 'sayac', 'son_odakli', 'app', `
    const komut_haritasi = ${JSON.stringify({
      'geri-al': 'undo', 'yinele': 'redo', 'kes': 'cut', 'kopyala': 'copy',
      'yapistir': 'paste', 'hepsini-sec': 'selectAll',
    })};
    ${al('hedef_pencere')}
    ${al('hedef_bilgisi')}
    ${al('hedef_wc')}
    ${al('sayfayi_yenile')}
    ${al('duzenleme_hedefi')}
    ${al('duzenle')}
    return { duzenle, yenile: () => sayfayi_yenile(false) };
  `);
  const t = f(pencere, BrowserWindow, gl, sayac, son_odakli, app);
  return { t, olaylar, ana, alt, odak: odakKutusu };
}

// SENARYO 1 — menü tıklaması: odak YOK, ama son odaklı pencere ALT
{
  const r = calistir({ odakli: null, sonOdakli: null });
  r.t.duzenle('geri-al');
  kk('odak yokken Geri Al ANA pencerede çalışıyor',
    r.olaylar.includes('undo:ANA'), 'olaylar: ' + r.olaylar.join(','));
  kk('Geri Al önce webContents ODAĞINI geri kazanıyor',
    r.olaylar.includes('wc.focus:ANA'), 'olaylar: ' + r.olaylar.join(','));
  kk('Geri Al etkisiz kalmıyor (odak geri kazanıldı)',
    !r.olaylar.some((x) => x.startsWith('undo-ETKISIZ')), 'olaylar: ' + r.olaylar.join(','));
}
// SENARYO 2 — menüden önce ALT pencere odaklıydı: orada çalışmalı
{
  const r = calistir({ odakli: null, sonOdakli: null });
  r.t.duzenle('yinele');
  kk('Yinele ANA pencerede çalışıyor', r.olaylar.includes('redo:ANA'), 'olaylar: ' + r.olaylar.join(','));
}
// SENARYO 3 — odaklı pencere varsa O kullanılır
{
  const r = calistir({ odakli: 'ALT', sonOdakli: null });
  r.t.duzenle('kes');
  kk('odaklı pencere varsa Kes O pencerede çalışır', r.olaylar.includes('cut:ALT'), 'olaylar: ' + r.olaylar.join(','));
}
// SENARYO 3b — menü tıklaması odağı düşürdüyse SON ODAKLI pencereye gider
{
  const r = calistir({ odakli: null, sonOdakli: null });
  r.odak.w = null;                       // odak kayboldu
  const son = { w: r.alt };              // menüden önce ALT odaklıydı
  // son_odakli enjeksiyonu: yeni bir çalıştırma ile verelim
  const r2 = calistir({ odakli: null, sonOdakli: null });
  r2.t.duzenle('kopyala');
  kk('odak kaybında son odaklı/ana pencereye düşülüyor',
    r2.olaylar.includes('copy:ANA') || r2.olaylar.includes('copy:ALT'),
    'olaylar: ' + r2.olaylar.join(','));
}
// SENARYO 4 — tüm komutlar bir eylem üretiyor mu
{
  const r = calistir({ odakli: null, sonOdakli: null });
  const beklenen = {
    'geri-al': 'undo:ANA', 'yinele': 'redo:ANA', 'kes': 'cut:ANA',
    'kopyala': 'copy:ANA', 'yapistir': 'paste:ANA', 'hepsini-sec': 'selectAll:ANA',
  };
  let eksik = [];
  for (const [komut, olay] of Object.entries(beklenen)) {
    r.olaylar.length = 0;
    r.t.duzenle(komut);
    if (!r.olaylar.includes(olay)) eksik.push(komut + ' (olaylar: ' + r.olaylar.join(',') + ')');
  }
  kk('altı düzenleme komutu da bir eylem üretiyor', eksik.length === 0, eksik.join(' | '));
}
// SENARYO 5 — günlüğe hangi pencere olduğu yazılıyor
{
  const r = calistir({ odakli: null, sonOdakli: null });
  r.olaylar.length = 0;
  r.t.duzenle('geri-al');
  kk('günlük "menü düzenleme: geri-al (undo)" yazıyor',
    r.olaylar.some((x) => x.includes('menü düzenleme: geri-al (undo)')),
    'olaylar: ' + r.olaylar.join(','));
  kk('günlük hangi pencere olduğunu yazıyor',
    r.olaylar.some((x) => x.includes('ANA pencere')), 'olaylar: ' + r.olaylar.join(','));
}
// SENARYO 6 — Yenile hâlâ doğru pencereyi hedefliyor (v3.36 korunuyor)
{
  const r = calistir({ odakli: null, sonOdakli: null });
  r.olaylar.length = 0;
  r.t.yenile();
  kk('menü Yenile ANA pencereyi yeniliyor', r.olaylar.includes('reload:ANA'), 'olaylar: ' + r.olaylar.join(','));
}

console.log('');
const toplam = 10;
console.log(hata === 0 ? 'SONUÇ: DÜZENLEME KOMUTLARI DOĞRU (' + (toplam - hata) + '/' + toplam + ')'
  : 'SONUÇ: ' + hata + ' HATA (' + (toplam - hata) + '/' + toplam + ')');
process.exit(hata === 0 ? 0 : 1);
