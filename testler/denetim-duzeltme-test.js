// v3.59 — DIŞ İNCELEME RAPORUNDAKİ 6 İDDİANIN DÜZELTME TESTİ
// Her test, düzeltme GERİ ALINIRSA kırmızıya döner (negatif kontrol ayrıca koşuldu).
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const BETIK = path.join(__dirname, '..', 'arena-ai-appimage.sh');
const src = fs.readFileSync(BETIK, 'utf8');
let gecen = 0, kalan = 0;
const ok = (ad, kosul, ayrinti) => {
  if (kosul) { gecen++; console.log('  ✔ ' + ad); }
  else { kalan++; console.log('  ✘ ' + ad + (ayrinti ? ' — ' + ayrinti : '')); }
};

// Fonksiyon gövdesini betikten çıkar ve çalıştırılabilir hale getir
function govde(ad) {
  const bas = src.indexOf('function ' + ad);
  if (bas < 0) return '';
  let i = src.indexOf('{', bas), d = 0, son = -1;
  for (; i < src.length; i++) {
    if (src[i] === '{') d++;
    else if (src[i] === '}') { d--; if (d === 0) { son = i + 1; break; } }
  }
  return src.slice(bas, son);
}

console.log('1) certificate-error: geri çağrı ile REDDETMELİ (preventDefault YOK)');
{
  const blok = src.slice(src.indexOf("app.on('certificate-error'"), src.indexOf("app.on('certificate-error'") + 900);
  ok('callback(false) ile reddediliyor', /geriCagri\(false\)/.test(blok));
  ok('preventDefault ÇAĞRILMIYOR', !/olay\.preventDefault\(\)\s*;/.test(blok),
     'preventDefault() ölçüldü: sayfayı sonsuza dek askıda bırakıyor');
  ok('geri çağrı fonksiyon mu diye denetleniyor', /typeof geriCagri === 'function'/.test(blok));
}

console.log('2) findInPage: sayaç found-in-page olayından gelmeli');
{
  ok('findInPage dönüşü .matches/.activeMatchOrdinal OKUNMUYOR',
     !/findInPage\([^)]*\)\s*;?\s*[^\n]*r\.(matches|activeMatchOrdinal)/.test(src) &&
     !/const r = wc\.findInPage/.test(src));
  ok("'found-in-page' dinleyicisi bağlı", /wc\.on\('found-in-page'/.test(src));
  ok('sayaç olaydan gönderiliyor', /sonuc\.activeMatchOrdinal/.test(src) && /sonuc\.matches/.test(src));
}

console.log('3) manifest: tek okuma (TOCTOU)');
{
  const blok = src.slice(src.indexOf('const ham = manifest'), src.indexOf('minisign_dogrula'));
  ok('manifest tamponu bir kez okunuyor', /const manifestTamponu = fs\.readFileSync\(manifestYolu\)/.test(src));
  ok('imza aynı tampon üzerinden', /minisign_dogrula\(manifestTamponu,/.test(src));
  // Yalnız manifest_denetle() içindeki okuma sayılır. Betiğin sonundaki
  // --tani/-selftest koşu kolları kendi geçici manifestlerini kurar; onlar
  // üretim yolu değildir.
  const basI = src.indexOf('function ' + 'guncelleme_kaynagi_oku');
  let d = 0, i = src.indexOf('{', basI), sonI = src.length;
  for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}') { d--; if (!d) { sonI = i; break; } } }
  const uretim = src.slice(basI, sonI);
  const okumaSayisi = (uretim.match(/readFileSync\(manifestYolu/g) || []).length;
  ok('guncelleme_kaynagi_oku() manifestYolu yalnız 1 kez okuyor', okumaSayisi === 1, 'bulunan: ' + okumaSayisi);
}

console.log('4) çerez kopyası süpürmesi Chromium tarayıcılarını da kapsamalı');
{
  const g = govde('eski_cerez_kopyalarini_supur');
  ok('Chrome taranıyor', /google-chrome/.test(g));
  ok('Chromium taranıyor', /'chromium'/.test(g));
  ok('Edge taranıyor', /microsoft-edge/.test(g));
  ok('Chromium kopya adı (Cookies.arena-kopya) biliniyor', /Cookies\.arena-kopya/.test(g));
  ok('Firefox hâlâ taranıyor', /cookies\.sqlite\.arena-kopya/.test(g));
}

console.log('5) arena-disar-ac: yalnız KULLANICI TIKLAMASI ile');
{
  // İKİ işleyici var: yardım penceresi (tıklama ile açılır, s.2509) ve
  // ANA pencere (s.2801 — açık olan buydu). Ana pencere işleyicisi ölçülür.
  const hepsi = [...src.matchAll(/if \(hedef\.startsWith\('arena-disar-ac:'\)\)/g)].map(m => m.index);
  ok('iki arena-disar-ac işleyicisi de bulundu', hepsi.length === 2, 'bulunan: ' + hepsi.length);
  const i = hepsi[hepsi.length - 1];
  const blok = src.slice(i, i + 1400);
  ok('tıklama denetimi var', /kullanici_girise_tikladi\(\)/.test(blok));
  ok('denetim harici_ac ÇAĞRILMADAN ÖNCE', blok.indexOf('kullanici_girise_tikladi') < blok.indexOf('harici_ac('));
  ok('tıklamasız durumda engellendi sayacı artıyor', /hariciEngellendi\+\+/.test(blok));
  ok('güvenli_adres_mi denetimi korunuyor', /guvenli_adres_mi\(cozulen\)/.test(blok));
}

console.log('6) google_red_mi: tam alan adı + yol öneki (alt dize DEĞİL)');
{
  const g = govde('google_red_mi');
  const f = new Function(g + '; return google_red_mi;')();
  ok('gerçek red sayfası RED', f('https://accounts.google.com/signin/rejected') === true);
  ok('baska alan adi RED SAYILMIYOR', f('https://saldirgan.net/accounts.google.com/rejected') === false);
  ok('path içinde rejected (yanlış pozitif) RED SAYILMIYOR',
     f('https://accounts.google.com/v3/signin/challenge/rejected') === false);
  ok('?continue=.../rejected RED SAYILMIYOR',
     f('https://accounts.google.com/signin/v2/identifier?continue=https%3A%2F%2Farena.ai%2Frejected') === false);
  ok('normal giriş sayfası RED SAYILMIYOR', f('https://accounts.google.com/signin/v2/identifier') === false);
  ok('bozuk adres çökertmiyor', f('%%%') === false && f(null) === false);
}

console.log('');
console.log(gecen + '/' + (gecen + kalan) + ' geçti');
if (kalan > 0) { console.log('SONUÇ: ' + kalan + ' HATA'); process.exit(1); }
console.log('SONUÇ: TÜM DENETİM DÜZELTMELERİ DOĞRU');
