// BAĞLANTI POLİTİKASI testi (v3.31)
// Kullanıcının üç şikâyetini tek tek ölçer:
//  - her dış link sessizce engellenmesin
//  - github gibi sıradan linkler "giriş" sayılmasın
//  - girişe tıklanınca Google giriş penceresine gitsin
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

let kaynak = 'const GIRIS_IZINLI = ' +
  k.slice(k.indexOf("const GIRIS_IZINLI = ['accounts.google.com'") + "const GIRIS_IZINLI = ".length).split('];')[0] + '];\n';
for (const f of ['giris_adresi_mi', 'arena_adresi_mi', 'google_red_mi', 'kullanici_girise_tikladi', 'baglanti_politikasi']) {
  const g = al(f);
  if (g) kaynak += g + '\n';
}
const SADE = false;
let GIRIS_TIKLAMA_PENCERESI = 5000, son_giris_tiklamasi = 0;
eval(kaynak);

let hata = 0;
const kk = (a, b) => {
  const r = baglanti_politikasi(a);
  const ok = r === b;
  if (!ok) hata++;
  console.log((ok ? '  ✔ ' : '  ✘ ') + String(a).slice(0, 44).padEnd(46) + r);
};

kk('https://arena.ai/leaderboard', 'uygulama');
kk('https://accounts.google.com/signin/v2', 'yeni-pencere');
kk('https://auth.arena.ai/auth/v1/callback', 'uygulama');
kk('https://discord.gg/arena', 'yeni-pencere');
kk('https://github.com/isunion99/github', 'yeni-pencere');
kk('mailto:a@b.c', 'birak');
kk('', 'birak');

console.log('  --- girişe tıklandıktan sonra ---');
son_giris_tiklamasi = Date.now();
kk('https://accounts.google.com/signin/v2', 'giris');
kk('https://arena.ai/leaderboard', 'uygulama');

console.log('');
console.log(hata === 0 ? 'SONUÇ: BAĞLANTI POLİTİKASI DOĞRU (9/9)' : 'SONUÇ: ' + hata + ' HATA');
process.exit(hata === 0 ? 0 : 1);
