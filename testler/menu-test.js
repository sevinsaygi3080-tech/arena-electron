// Menü öğelerini SAHTE bir webContents üzerinde GERÇEKTEN çalıştırır.
// Amaç: "menüde tıklıyorum, hiçbir şey olmuyor" hatasını yakalamak.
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

const eylemler = [];
const sahteWc = {
  isDestroyed: () => false,
  reload: () => eylemler.push('reload'),
  reloadIgnoringCache: () => eylemler.push('reloadIgnoringCache'),
  undo: () => eylemler.push('undo'),
  redo: () => eylemler.push('redo'),
  cut: () => eylemler.push('cut'),
  copy: () => eylemler.push('copy'),
  paste: () => eylemler.push('paste'),
  selectAll: () => eylemler.push('selectAll'),
  toggleDevTools: () => eylemler.push('toggleDevTools'),
  send: () => eylemler.push('send'),
  getURL: () => 'https://arena.ai/',
  navigationHistory: {
    canGoBack: () => true, canGoForward: () => true,
    goBack: () => eylemler.push('goBack'), goForward: () => eylemler.push('goForward'),
  },
  getZoomLevel: () => 0,
  setZoomLevel: (z) => eylemler.push('zoom:' + z),
  focus: () => eylemler.push('wc.focus'),
};
const sahtePencere = {
  isDestroyed: () => false, isVisible: () => true, isMinimized: () => false, webContents: sahteWc,
  isFullScreen: () => false,
  setFullScreen: (v) => eylemler.push('fullscreen:' + v),
  show() {}, focus() {},
};
const pencere = sahtePencere;
const BrowserWindow = {
  getFocusedWindow: () => sahtePencere,
  getAllWindows: () => [sahtePencere],
  fromWebContents: () => sahtePencere,
};
const Menu = { buildFromTemplate: (t) => ({ items: t }) };
const gl = () => {};
const sayac = { yenileme: 0 };
const URL_HEDEF = 'https://arena.ai/';
const cikis = () => eylemler.push('cikis');
const yeni_pencere_ac = () => eylemler.push('yeniPencere');
const harici_ac = () => eylemler.push('harici');
const cerez_aktarma_baslat = () => {};
const son_odakli = { w: null };
// v3.99 — menü kodu app.getVersion() çağırıyor; sahtede yoktu ve test
// "app.getVersion is not a function" ile düşüyordu. Gerçek Electron'da bu
// yöntem her zaman var, eksik olan test düzeneğiydi.
const app = { on: () => {}, getVersion: () => '0.0.0-test' };
const komut_haritasi = {
  'geri-al': 'undo', 'yinele': 'redo', 'kes': 'cut', 'kopyala': 'copy',
  'yapistir': 'paste', 'hepsini-sec': 'selectAll',
};

// v3.113 — DİSK menü öğeleri: "tıklıyorum, hiçbir şey olmuyor" hatasını
// yakalamak için zinciri sahte bağımlılıklarla GERÇEKTEN koşturuyoruz.
const clipboard = { writeText: () => eylemler.push('pano') };
const disk_kullanim_raporu = () => ({ toplam: 0, kalemler: [], sinir: 1, metin: 'test' });
const mb = (b) => b + ' B';
const guncelleme_bayak_artik_temizle = () => eylemler.push('part-temizle');
const electron_eski_surumleri_temizle = () => eylemler.push('surum-temizle');
const onbellek_kotasini_uygula = () => { eylemler.push('onbellek-kota'); return { temizlendi: true }; };
const dialog_yerine_bildirim = (a, b) => eylemler.push('bildirim:' + a);

let hata = 0;
let kaynak = '';
for (const f of ['hedef_pencere', 'hedef_bilgisi', 'hedef_wc', 'duzenleme_hedefi', 'duzenle', 'sayfayi_yenile', 'geri_git', 'ileri_git', 'yakinlastir', 'uygulama_menusu',
  'disk_kullanimini_goster', 'disk_temizligi_calistir', 'disk_temizle_ve_bildir']) {
  const g = al(f);
  if (!g) { console.log('BULUNAMADI: ' + f); hata++; } else kaynak += g + '\n';
}
eval(kaynak);

const duz = [];
(function yur(oge, yol) {
  for (const x of oge) {
    if (x.submenu) yur(x.submenu.items || x.submenu, yol + ' > ' + x.label);
    else duz.push({ yol: yol + ' > ' + (x.label || x.type), oge: x });
  }
})(uygulama_menusu().items, '');

// v3.113 — SAYAÇ ARTIK GERÇEK: önceden özet satırı "23/23" sabit yazılıydı;
// öğe eklenince/çıkarılınca sayı yalan söylüyordu (ölçüm yoksa yeşil yok).
let toplam = 0;
const kk = (ad, ok, ek) => {
  toplam++;
  if (!ok) hata++;
  console.log((ok ? '  ✔ ' : '  ✘ ') + ad + (ok ? '' : '  ' + (ek || '')));
};

function dene(tamEtiket, beklenen) {
  const hedef = duz.find((x) => x.oge.label === tamEtiket);
  if (!hedef) { kk(tamEtiket + ' menüde VAR', false, '(bulunamadı)'); return; }
  eylemler.length = 0;
  try { hedef.oge.click(); } catch (e) { eylemler.push('HATA:' + e.message); }
  kk(tamEtiket + ' → ' + beklenen, eylemler.includes(beklenen), 'gerçekleşen: [' + eylemler.join(',') + ']');
}

dene('Bu sayfayı yenile (F5)', 'reload');
dene('Bu sayfayı önbelleği atlayarak yenile (Ctrl+Shift+R)', 'reloadIgnoringCache');
dene('Geri Al (yazı)', 'undo');
dene('Yinele (yazı)', 'redo');
dene('Kes', 'cut');
dene('Kopyala', 'copy');
dene('Yapıştır', 'paste');
dene('Hepsi Seç', 'selectAll');
dene('Yakınlaştırmayı sıfırla (Ctrl+0)', 'zoom:0');
dene('Yakınlaştır (Ctrl+=)', 'zoom:0.5');
dene('Uzaklaştır (Ctrl+-)', 'zoom:-0.5');
dene('Sayfada bul', 'send');
dene('Geliştirici Araçları (Ctrl+Shift+I)', 'toggleDevTools');
dene('Tam ekran (F11)', 'fullscreen:true');
dene('Çıkış', 'cikis');
dene('Disk kullanımı', 'pano');
dene('Diski şimdi temizle', 'bildirim:Disk temizliği');
dene('Önceki sayfaya git (Alt+←)', 'goBack');
dene('Sonraki sayfaya git (Alt+→)', 'goForward');

// ANLAM AYIRIMI (v3.38): "geri" sayfa geçmişi, "geri al" yazı — ayrı öğeler olmalı
{
  const geriSayfa = duz.find((x) => x.oge.label === 'Önceki sayfaya git (Alt+←)');
  const geriYazi = duz.find((x) => x.oge.label === 'Geri Al (yazı)');
  kk('sayfa "geri" ve yazı "geri al" AYRI öğeler', !!geriSayfa && !!geriYazi && geriSayfa !== geriYazi);
  const yenile = duz.find((x) => x.oge.label === 'Bu sayfayı yenile (F5)');
  kk('"Bu sayfayı yenile" adı NET (sayfa geçmişi değil)', !!yenile);
  // geri (sayfa) → goBack çağırmalı, undo DEĞİL
  eylemler.length = 0; geriSayfa.oge.click();
  kk('"Önceki sayfaya git" → goBack (undo değil)',
    eylemler.includes('goBack') && !eylemler.includes('undo'), 'olaylar: [' + eylemler.join(',') + ']');
  // geri al (yazı) → undo çağırmalı, goBack DEĞİL
  eylemler.length = 0; geriYazi.oge.click();
  kk('"Geri Al (yazı)" → undo (goBack değil)',
    eylemler.includes('undo') && !eylemler.includes('goBack'), 'olaylar: [' + eylemler.join(',') + ']');
}
kk('menüde role tabanlı öğe KALMADI', duz.every((x) => !x.oge.role),
  duz.filter((x) => x.oge.role).map((x) => x.oge.role).join(','));
const hiz = duz.filter((x) => x.oge.accelerator).map((x) => x.oge.accelerator);
kk('kısayol çakışması yok', hiz.length === new Set(hiz).size);

console.log('');
console.log(hata === 0
  ? 'SONUÇ: MENÜ İŞLEVLERİ ÇALIŞIYOR (' + (toplam - hata) + '/' + toplam + ')'
  : 'SONUÇ: MENÜ İŞLEVLERİ HATALI (' + (toplam - hata) + '/' + toplam + ')');
process.exit(hata === 0 ? 0 : 1);
