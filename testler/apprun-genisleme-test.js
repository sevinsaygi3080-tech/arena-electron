// v3.60 — AppRun'ın ÜRETİLEN halini ölçer.
//
// ÖLÇÜLEN HATA (kullanıcı günlüğü, v3.59):
//   "selftest   : kodda  kontrol; calisma aninda en az  kosmali"
// AppRun `<<'APPRUN'` (TIRNAKLI heredoc) ile yazıldığı için ${DEGISKEN}
// genişlemez. Eski kod AppRun içine $SELFTEST_KOD_SYN yazıyordu; o değişken
// AppRun çalışırken tanımlı olmadığı için metin BOŞ basılıyordu.
const fs = require('node:fs');
const path = require('node:path');

const BETIK = path.join(__dirname, '..', 'arena-ai-appimage.sh');
const src = fs.readFileSync(BETIK, 'utf8');
let gecen = 0, kalan = 0;
const ok = (ad, kosul, ayrinti) => {
  if (kosul) { gecen++; console.log('  ✔ ' + ad); }
  else { kalan++; console.log('  ✘ ' + ad + (ayrinti ? ' — ' + ayrinti : '')); }
};

// AppRun heredoc'unu betikten ÇIKAR (üretilen dosyanın birebir kopyası)
const basla = src.indexOf("cat > \"$APPDIR/AppRun\" <<'APPRUN'");
if (basla < 0) { console.log('  ✘ AppRun heredoc bulunamadı'); process.exit(1); }
const govdeBas = src.indexOf('\n', basla) + 1;
const govdeSon = src.indexOf('\nAPPRUN\n', govdeBas);
const apprun = src.slice(govdeBas, govdeSon);

// AppRun ÇALIŞIRKEN tanımlı olan değişkenler (kendi atadıkları)
const tanimli = new Set();
for (const m of apprun.matchAll(/^\s*([A-Z_][A-Z0-9_]*)=/gm)) tanimli.add(m[1]);
for (const m of apprun.matchAll(/for\s+([A-Z_][A-Z0-9_]*)\s+in/g)) tanimli.add(m[1]);

// Dışarıdan (ortamdan) gelen meşru değişkenler
const ORTAM = new Set([
  'ARENA_URL', 'ARENA_SANDBOX', 'ARENA_SADE', 'ARENA_WAYLAND', 'ARENA_PARITE',
  'ARENA_CHROME_TAKLIDI', 'ARENA_KIMLIKSIZ', 'ARENA_TABAN_IMAJ',
  'DISPLAY', 'WAYLAND_DISPLAY', 'HOME', 'LD_LIBRARY_PATH', 'XDG_STATE_HOME',
  'XDG_DATA_HOME',
  'XDG_CURRENT_DESKTOP', 'XDG_SESSION_TYPE', 'PATH', 'TMPDIR', 'PWD',
  'APPIMAGE', 'ARGV0', 'OWD', 'APPDIR',
  // v3.111 — yapım damgası: AppRun kendi `export ARENA_KAYNAK_ID=` satırıyla
  // varsayılan atar (${VAR:-…} deseni), kullanıcı ortamdan ezebilir.
  'ARENA_KAYNAK_ID',
]);

console.log('1) AppRun içinde TANIMSIZ kabuk değişkeni kullanılmıyor');
{
  // v3.61 — YORUMLARI SÜZ: kendi yorumumuzdaki "$DEGISKEN" ornegi sahte
  // kirmizi uretiyordu. Yalniz calisan satirlar olculur.
  const calisanSatirlar = apprun.split('\n')
    .filter((l) => !/^\s*#/.test(l))
    .join('\n');
  const kullanilan = new Set();
  for (const m of calisanSatirlar.matchAll(/\$\{?([A-Z_][A-Z0-9_]*)\}?/g)) kullanilan.add(m[1]);
  const supheli = [...kullanilan].filter(d => !tanimli.has(d) && !ORTAM.has(d));
  ok('şüpheli değişken yok', supheli.length === 0,
     'tanımsız: ' + supheli.join(', ') +
     ' (tırnaklı heredoc içinde genişlemez → metin boş kalır)');
  // Bilinen hata özel olarak da kontrol edilsin
  ok('SELFTEST_KOD_SYN AppRun içinde KULLANILMIYOR', !/\$\{?SELFTEST_KOD_SYN\}?/.test(apprun));
  ok('SELFTEST_ESIK_SYN AppRun içinde KULLANILMIYOR', !/\$\{?SELFTEST_ESIK_SYN\}?/.test(apprun));
}

console.log('2) Değerler yer tutucu ile taşınıyor');
{
  ok('__ARENA_URL__ yer tutucusu var', apprun.includes('__ARENA_URL__'));
  ok('__SELFTEST_KOD__ yer tutucusu var', apprun.includes('__SELFTEST_KOD__'));
  ok('__SELFTEST_ESIK__ yer tutucusu var', apprun.includes('__SELFTEST_ESIK__'));
  ok('__ARENA_GUNC_OZET__ yer tutucusu var (v3.61 güncelleme özeti)',
     apprun.includes('__ARENA_GUNC_OZET__'));
  ok('__ARENA_GUNC_OZET__ dolduruluyor', /split\("__ARENA_GUNC_OZET__"\)\.join/.test(src));
  // v3.111 — yapım damgası: yer tutucu VAR ve dolduruluyor (yoksa ikilide
  // 'bilinmiyor' kalır — sessiz boşluk).
  ok('__ARENA_KAYNAK_ID__ yer tutucusu var', apprun.includes('__ARENA_KAYNAK_ID__'));
  ok('__ARENA_KAYNAK_ID__ dolduruluyor', /split\("__ARENA_KAYNAK_ID__"\)\.join/.test(src));
  ok('selftest satırı yer tutucuları kullanıyor',
     /selftest\s+: kodda __SELFTEST_KOD__ kontrol; calisma aninda en az __SELFTEST_ESIK__/.test(apprun));
}

console.log('3) Doldurma kodu eksiksiz (sessiz boşluk yok)');
{
  ok('üç yer tutucu da değiştiriliyor',
     /__ARENA_URL__"\)\)|split\("__ARENA_URL__"\)/.test(src));
  ok('__SELFTEST_KOD__ değiştiriliyor', /split\("__SELFTEST_KOD__"\)\.join/.test(src));
  ok('__SELFTEST_ESIK__ değiştiriliyor', /split\("__SELFTEST_ESIK__"\)\.join/.test(src));
  ok('eksik yer tutucu → HATA (sessiz geçmez)',
     /if \(!s\.includes\("__SELFTEST_KOD__"\)/.test(src));
  ok('node çağrısına sayılar ARGÜMAN olarak geçiyor',
     /"\$SELFTEST_KOD_SYN"\s+"\$SELFTEST_ESIK_SYN"/.test(src));
}

console.log('4) Sayılar AppRun YAZILMADAN ÖNCE okunuyor (sıra)');
{
  const iAppRun = src.indexOf("cat > \"$APPDIR/AppRun\"");
  const iKod = src.indexOf("SELFTEST_KOD_SYN=$(grep");
  const iEsik = src.indexOf("SELFTEST_ESIK_SYN=$(grep");
  ok('SELFTEST_KOD_SYN ataması AppRun yazımından ÖNCE', iKod > 0 && iKod < iAppRun,
     'AppRun@' + iAppRun + ' atama@' + iKod);
  ok('SELFTEST_ESIK_SYN ataması AppRun yazımından ÖNCE', iEsik > 0 && iEsik < iAppRun,
     'AppRun@' + iAppRun + ' atama@' + iEsik);
  ok('main.js kopyası AppRun yazımından ÖNCE (kaynak hazır)',
     src.indexOf('cp /app/src/package.json /app/src/main.js') < iAppRun);
  ok('eski (geç) atama KALDIRILDI',
     (src.match(/SELFTEST_KOD_SYN=\$\(grep/g) || []).length === 1,
     'atama sayısı: ' + (src.match(/SELFTEST_KOD_SYN=\$\(grep/g) || []).length);
}

console.log('5) Uçtan uca: yer tutucular doldurulunca GERÇEK sayı çıkıyor');
{
  const kod = (src.match(/SELFTEST_KODDAKI_KONTROL = (\d+)/) || [])[1];
  const esik = (src.match(/SELFTEST_EN_AZ_KONTROL = (\d+)/) || [])[1];
  const appSurum = (src.match(/SURUM="\$\{SURUM:-([^}\"]+)\}/m) || [, '3.97.0'])[1];
  const electronSurum = (src.match(/ELECTRON_SURUM="\$\{ELECTRON_SURUM:-([^}\"]+)\}/m) || [, '45.4.1'])[1];
  ok('main.js kaynağında iki sayı da tanımlı', !!kod && !!esik, kod + ' / ' + esik);
  if (kod && esik) {
    const dolu = apprun
      .split('__ARENA_URL__').join('https://arena.ai')
      .split('__SELFTEST_KOD__').join(kod)
      .split('__SELFTEST_ESIK__').join(esik)
      // v3.61 — güncelleme özeti yer tutucusu (ayna bilgisi)
      .split('__ARENA_GUNC_OZET__').join('yerel klasor: ~/.local/share/arena-ai/guncelleme')
      .split('__ARENA_APP_SURUM__').join(appSurum)
      .split('__ARENA_ELECTRON_SURUM__').join(electronSurum)
      // v3.106 — Electron kanalı deposu
      .split('__ARENA_ELECTRON_REPO__').join('electron/electron')
      // v3.111 — yapım damgası (destek: bu ikili hangi kaynaktan)
      .split('__ARENA_KAYNAK_ID__').join('abc1234+0123456789ab');
    const satir = (dolu.match(/.*selftest\s+:.*/) || [''])[0].trim();
    ok('üretilen satırda BOŞ sayı yok', !/kodda\s{2,}kontrol/.test(satir), satir);
    ok('üretilen satırda GERÇEK sayılar var',
       satir.includes('kodda ' + kod + ' kontrol') && satir.includes('en az ' + esik + ' kosmali'),
       satir);
    ok('yer tutucu kalmadı', !/__[A-Z_]+__/.test(dolu));
    console.log('    → ' + satir);
  }
}

console.log('');
console.log(gecen + '/' + (gecen + kalan) + ' geçti');
if (kalan > 0) { console.log('SONUÇ: ' + kalan + ' HATA'); process.exit(1); }
console.log('SONUÇ: AppRun ÜRETİMİ DOĞRU (boş değer yok)');
