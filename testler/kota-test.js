// PENCERE KOTASI testi (v3.35)
// DİKKAT: eval ile ayrılan 'let' bağları fonksiyonun gördüğü bağ değildir.
// Bu yüzden fonksiyonlar GERÇEK kapsamda new Function içinde çalıştırılır.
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
const kk = (a, ok, ek) => { if (!ok) hata++; console.log((ok ? '  ✔ ' : '  ✘ ') + a + (ok ? '' : '  ' + (ek || ''))); };

// SABİTLER ÜRETİM KODUNDAN OKUNUR — üretimde değişirse test de değişmeli.
const limit = Number((k.match(/const PENCERE_LIMIT = (\d+)/) || [])[1]);
const hizLimit = Number((k.match(/PENCERE_HIZ_LIMIT = (\d+)/) || [])[1]);
if (!limit || !hizLimit) { console.log('  ✘ sabitler okunamadı'); process.exit(1); }
console.log('  (üretimden okunan) PENCERE_LIMIT=' + limit + ' PENCERE_HIZ_LIMIT=' + hizLimit);

const govde = `
  const PENCERE_LIMIT = ${limit}, PENCERE_HIZ_LIMIT = ${hizLimit}, PENCERE_HIZ_MS = 10000;
  let pencere_acma_zamanlari = [];
  const alt_pencereler = new Set();
  const gl = () => {};
  let acilan = [];
  let yeniPencereSayisi = 0;
  class SahtePencere {
    constructor() { yeniPencereSayisi++; this.yok = false; this.gorunur = true; }
    isDestroyed() { return this.yok; }
    isVisible() { return this.gorunur; }
    show() { this.gorunur = true; } focus() {}
    loadURL(u) { acilan.push(u); }
  }
  const pencere = new SahtePencere();
  ${al('ayni_pencerede_ac')}
  ${al('pencere_kotasi_dolu')}
  return {
    kotuDolu: () => pencere_kotasi_dolu(),
    ayniAc: (u) => ayni_pencerede_ac(u),
    acilan: () => acilan,
    yeniSayisi: () => yeniPencereSayisi,
    altPencereEkle: (n) => { for (let i = 0; i < n; i++) alt_pencereler.add(new SahtePencere()); },
    altTemizle: () => alt_pencereler.clear(),
    zamanEkle: (n, kaydir) => { for (let i = 0; i < n; i++) pencere_acma_zamanlari.push(Date.now() - (kaydir || 0)); },
    zamanSayisi: () => pencere_acma_zamanlari.length,
    zamanTemizle: () => { pencere_acma_zamanlari = []; },
  };
`;
const t = new Function(govde)();

kk('pencere limiti akıl sınırında (2..12)', limit >= 2 && limit <= 12, '(limit=' + limit + ')');
kk('hız limiti akıl sınırında (1..10)', hizLimit >= 1 && hizLimit <= 10, '(hız=' + hizLimit + ')');
kk('boşken kota açık', t.kotuDolu() === false);
t.altPencereEkle(limit);
kk(limit + ' pencere varken kota DOLU', t.kotuDolu() === true);
t.altTemizle(); t.altPencereEkle(limit - 1);
kk((limit - 1) + ' pencere varken kota AÇIK', t.kotuDolu() === false);
t.altTemizle(); t.altPencereEkle(limit);
t.acilan().length = 0;
const oncekiSayi = t.yeniSayisi();
const h = t.ayniAc('https://ornek.example/yeni');
kk('kota doluyken AYNI pencerede açılıyor', !!h && t.acilan().includes('https://ornek.example/yeni'));
kk('kota doluyken YENİ pencere açılmıyor', t.yeniSayisi() === oncekiSayi);
t.altTemizle();
t.zamanEkle(hizLimit, 0);
kk('hız sınırı: 10 sn içinde ' + hizLimit + ' açılış → DOLU', t.kotuDolu() === true);
t.altTemizle(); t.zamanTemizle();
t.zamanEkle(hizLimit, 20000);
kk('20 sn önceki açılışlar sayılmıyor', t.kotuDolu() === false);
kk('eski zamanlar listeden temizlendi', t.zamanSayisi() === 0, '(kalan: ' + t.zamanSayisi() + ')');

const yp = al('yeni_pencere_ac');
kk('kotayı yeni_pencere_ac kontrol ediyor', /pencere_kotasi_dolu\(\)/.test(yp || ''));

// Yalnızca will-navigate işleyicisi (setWindowOpenHandler MEŞRU olarak pencere açar)
const wnBas = k.indexOf("y.webContents.on('will-navigate'");
const wnSon = k.indexOf("y.on('closed'");
const altPencereBolumu = k.slice(wnBas, wnSon);
kk('alt pencere will-navigate: YENİ PENCERE AÇMIYOR', !/yeni_pencere_ac\(/.test(altPencereBolumu),
  '(bulunan: ' + (altPencereBolumu.match(/yeni_pencere_ac\(/g) || []).length + ')');

console.log('');
const toplam = 12;
console.log(hata === 0 ? 'SONUÇ: PENCERE KOTASI DOĞRU (' + (toplam - hata) + '/' + toplam + ')'
  : 'SONUÇ: ' + hata + ' HATA (' + (toplam - hata) + '/' + toplam + ')');
process.exit(hata === 0 ? 0 : 1);
