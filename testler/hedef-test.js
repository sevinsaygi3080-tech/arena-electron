// HEDEF PENCERE testi (v3.36)
// Kullanıcının bildirdiği hata: "çekmecedeki yenile çalışıyor, menüdeki işlevsiz".
// Sebep: menü tıklamasında odaklı pencere YOKTU ve kod RASTGELE bir görünür
// pencere seçiyordu (giriş/yardım/alt pencere) → yanlış pencere yenileniyordu.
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

// Sahte pencereler: ana + giriş + yardım
function P(ad, adres, gorunur) {
  return {
    ad, _url: adres, _gorunur: gorunur !== false, yok: false,
    isDestroyed() { return this.yok; },
    isVisible() { return this._gorunur; },
    isMinimized() { return false; },
    webContents: {
      isDestroyed() { return false; },
      getURL() { return adres; },
      reload() { global.__yenilenen = ad; },
      reloadIgnoringCache() { global.__yenilenen = ad; },
      getZoomLevel() { return 0; }, setZoomLevel() {},
      navigationHistory: { canGoBack: () => true, canGoForward: () => true, goBack() {}, goForward() {} },
    },
  };
}

function calistir(senaryo) {
  global.__yenilenen = null;
  const ana = P('ANA', 'https://arena.ai/', true);
  const giris = P('GİRİŞ', 'https://accounts.google.com/x', senaryo.girisGorunur);
  const yardim = P('YARDIM', 'data:text/html,yardim', senaryo.yardimGorunur);
  const hepsi = [yardim, giris, ana];   // DİKKAT: getAllWindows sırası ana pencereyi SONA koyuyor
  const govde = `
    const BrowserWindow = {
      getFocusedWindow: () => arguments[1],
      getAllWindows: () => arguments[2],
      fromWebContents: () => null,
    };
    const gl = () => {};
    let sayac = { yenileme: 0 };
    ${al('hedef_pencere')}
    ${al('hedef_bilgisi')}
    ${al('hedef_wc')}
    ${al('sayfayi_yenile')}
    return { yenile: () => sayfayi_yenile(false), bilgi: () => hedef_bilgisi(), sayac: () => sayac };
  `;
  // arguments yerine parametre kullan (okunabilirlik)
  const f = new Function('pencere', 'odakliPencere', 'tumPencereler',
    govde.replace(/arguments\[0\]/g, 'pencere').replace(/arguments\[1\]/g, 'odakliPencere').replace(/arguments\[2\]/g, 'tumPencereler'));
  const t = f(ana, senaryo.odakli || null, hepsi);
  t.yenile();
  return { yenilenen: global.__yenilenen, bilgi: t.bilgi() };
}

// SENARYO 1 — asıl hata: menü tıklaması, odak YOK, listede ana pencere SONDA
{
  const r = calistir({ odakli: null, girisGorunur: false, yardimGorunur: false });
  kk('odak yokken ANA pencere yenileniyor', r.yenilenen === 'ANA', '(yenilenen: ' + r.yenilenen + ')');
}
// SENARYO 2 — giriş penceresi görünür ve odak YOK: yine ANA yenilenmeli
{
  const r = calistir({ odakli: null, girisGorunur: true, yardimGorunur: false });
  kk('giriş penceresi açıkken ANA pencere yenileniyor', r.yenilenen === 'ANA', '(yenilenen: ' + r.yenilenen + ')');
}
// SENARYO 3 — odaklı pencere varsa O yenilenir (kullanıcı orada çalışıyor)
{
  const ana = P('ANA', 'https://arena.ai/', true);
  const alt = P('ALT', 'https://arena.ai/code', true);
  global.__yenilenen = null;
  const f = new Function('pencere', 'odakliPencere', 'tumPencereler', `
    const BrowserWindow = { getFocusedWindow: () => odakliPencere, getAllWindows: () => tumPencereler };
    const gl = () => {}; let sayac = { yenileme: 0 };
    ${al('hedef_pencere')}
    ${al('hedef_bilgisi')}
    ${al('hedef_wc')}
    ${al('sayfayi_yenile')}
    return { yenile: () => sayfayi_yenile(false) };
  `);
  const t = f(ana, alt, [ana, alt]);
  t.yenile();
  kk('odaklı pencere varsa O yenilenir', global.__yenilenen === 'ALT', '(yenilenen: ' + global.__yenilenen + ')');
}
// SENARYO 4 — boş sayfa gösteren pencere seçilirse ANA pencereye düşülür
{
  const r = calistir({ odakli: P('ALT', 'about:blank', true), girisGorunur: false, yardimGorunur: false });
  kk('boş sayfalı pencere seçilirse ANA pencereye düşülüyor', r.yenilenen === 'ANA', '(yenilenen: ' + r.yenilenen + ')');
}
// SENARYO 5 — günlük için pencere bilgisi üretiliyor
{
  const r = calistir({ odakli: null, girisGorunur: false, yardimGorunur: false });
  kk('günlük "ANA pencere" bilgisi yazıyor', /ANA pencere/.test(r.bilgi), '(bilgi: ' + r.bilgi + ')');
}
// KOD: rastgele seçim kalmadı mı?
kk('kodda rastgele "gorunur[0]" önceliği KALMADI',
  !/if \(gorunur\.length\) return gorunur\[0\];\s*\}\s*catch \{ \}\s*return pencere/.test(k));

console.log('');
const toplam = 6;
console.log(hata === 0 ? 'SONUÇ: HEDEF PENCERE DOĞRU (' + (toplam - hata) + '/' + toplam + ')'
  : 'SONUÇ: ' + hata + ' HATA (' + (toplam - hata) + '/' + toplam + ')');
process.exit(hata === 0 ? 0 : 1);
