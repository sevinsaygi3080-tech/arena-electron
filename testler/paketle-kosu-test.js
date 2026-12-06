// =============================================================================
//  paketle.sh GERÇEK KOŞU TESTİ (v3.54)
//
//  NEDEN: v3.51'de "APP_URL: unbound variable", v3.53'te "SURUM: unbound
//  variable" kullanıcının makinesinde patladı. İkisinde de testlerim yeşildi
//  çünkü paketle.sh'yi HİÇ KOŞTURMUYORDUM — yalnız kaynağını okuyordum.
//
//  Bu test Docker GEREKTİRMEZ: paketle.sh'yi konteyner ortamını taklit eden
//  bir kukla düzenekle çalıştırır ve şu adımların GERÇEKTEN geçtiğini ölçer:
//     1) Uygulama dosyaları kopyalanıyor
//     2) .desktop
//     3) AppRun       ← v3.51 hatası buradaydı
//     4) sürüm/anahtar yer tutucuları  ← v3.53 hatası buradaydı
//  Ağır adımlar (electron indirme, appimagetool) kukla ile atlanır; ilk dört
//  adım gerçek kabuk kodudur, o yüzden değişken hataları burada PATLAR.
// =============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const KOK = path.join(__dirname, '..');
const BETIK = path.join(KOK, 'arena-ai-appimage.sh');
const icerik = fs.readFileSync(BETIK, 'utf8');
const satirlar = icerik.split('\n');

let hata = 0, toplam = 0;
const kk = (ad, ok, ek) => {
  toplam++;
  if (!ok) hata++;
  console.log((ok ? '  ✔ ' : '  ✘ ') + ad + (ok ? '' : '  ' + (ek === undefined ? '' : ek)));
};

console.log('=== paketle.sh GERÇEK KOŞU TESTİ (Docker gerekmez) ===');

// --- paketle.sh gövdesi ---
const pB = satirlar.findIndex((l) => l.includes('cat > "$BUILD_CTX/paketle.sh" <<'));
const pE = satirlar.findIndex((l, i) => i > pB && /^PAKETLE$/.test(l.trim()));
if (pB < 0 || pE < 0) { console.log('  ✘ paketle.sh bulunamadı'); process.exit(1); }
let paketle = satirlar.slice(pB + 1, pE).join('\n');

// --- AppRun heredoc'unu da gerçek olarak al (v3.51 hatasının yaşadığı yer) ---
// paketle.sh AppRun'u kendi içinde yazıyor; o heredoc zaten gövdede.

// --- ÇALIŞTIRMA DÜZENEĞİ -------------------------------------------------
// Konteynerde olmayan/atlanması gereken komutları kukla ile değiştir:
//   docker içinde /app, /app/out, /app/src vardır; bizde geçici dizin.
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-paket-kosu-'));
const APPDIR = path.join(T, 'appdir');
const SRC = path.join(T, 'src');
const OUT = path.join(T, 'out');
const LOG = path.join(T, 'log');
for (const d of [APPDIR, SRC, OUT, LOG]) fs.mkdirSync(d, { recursive: true });

// paketle.sh'nin beklediği yol adlarını gerçek dizinlerimize çevir
// ÇEVİRİM — kritik ayrıntı: "resources/app/" MEŞRU bir yoldur, "/app/" ise
// konteyner köküdür. Düz ".split('/app/')" ikisini de yakalar ve kukla kökün
// adını bozar (ölçüldü: "resources/tmp/…/kukla/"). "/app/" yalnızca YOL BAŞINDA
// (tırnak, boşluk, =, :, ( sonrası) eşleşmeli; "resources/app/" eşleşmemeli.
// Bu yüzden önce uzun önekler, sonra yol-başı kuralıyla genel çevirim.
const KUKLA = path.join(T, 'kukla');
fs.mkdirSync(KUKLA, { recursive: true });
paketle = paketle
  .split('/app/appdir').join(APPDIR)
  .split('/app/out').join(OUT)
  .split('/app/src').join(SRC)
  .split('/app/logs').join(LOG)
  .replace(/(^|[\s"'(=:])\/app\//gm, '$1' + KUKLA + '/')
  .replace(/(^|[\s"'(=:])\/app(?=["'\s]|$)/gm, '$1' + KUKLA);

// Gerçek dosyaları SRC'ye koy (betikten çıkar)
const pjB = satirlar.findIndex((l) => l.includes('cat > "$BUILD_CTX/package.json" <<'));
const pjE = satirlar.findIndex((l, i) => i > pjB && l.trim() === 'PAKET');
fs.writeFileSync(path.join(SRC, 'package.json'), satirlar.slice(pjB + 1, pjE).join('\n'));

// v3.54 — DÜZENEK GERÇEĞE UYDURULDU (ölçülmüş hata):
// Kullanıcının makinesinde /app/src'e giren dosya `$BUILD_CTX` = HAM heredoc'tur
// (ana betik `-v "$BUILD_CTX:/app/src:ro"` kullanıyor). Ham heredocta main.js
// içinde __ARENA_PUBKEY__ yer tutucusu VARDIR; 3. adım onu doldurur.
// Bu yüzden önce düzenek yanlışlıkla `app/main.js`'i (anahtar gömülü) koyuyordu
// ve 4. adımdaki "kopya == kaynak" karşılaştırması HİÇ patlamıyordu — yani test
// kullanıcının gördüğü hatayı üretemiyordu (kör test). Artık ham heredoc konuyor.
const gercekMain = path.join(KOK, 'app', 'main.js');
if (!fs.existsSync(gercekMain)) {
  console.log('  ✘ app/main.js yok — önce: node testler/kaynak-esitle.js');
  process.exit(1);
}
// /app/src/main.js = HAM heredoc (kullanıcının makinesindeki durum)
const mjB2 = satirlar.findIndex((l) => l.includes('cat > "$BUILD_CTX/main.js" <<'));
const mjE2 = satirlar.findIndex((l, i) => i > mjB2 && l === 'MAINJS');
if (mjB2 < 0 || mjE2 < 0) { console.log('  ✘ main.js heredoc bulunamadı'); process.exit(1); }
fs.writeFileSync(path.join(SRC, 'main.js'), satirlar.slice(mjB2 + 1, mjE2).join('\n'));

// preload.js
const plB = satirlar.findIndex((l) => l.includes('cat > "$BUILD_CTX/preload.js" <<'));
const plE = satirlar.findIndex((l, i) => i > plB && /^PRELOAD$/.test(l.trim()));
if (plB > 0 && plE > plB) fs.writeFileSync(path.join(SRC, 'preload.js'), satirlar.slice(plB + 1, plE).join('\n'));

// indirme-yonetici.js (paketle.sh adım 1'de bunu kopyalar; satır 5902)
const indirmeModulYolu = path.join(KOK, 'app', 'indirme-yonetici.js');
if (fs.existsSync(indirmeModulYolu)) {
  fs.copyFileSync(indirmeModulYolu, path.join(SRC, 'indirme-yonetici.js'));
} else {
  const iyB = satirlar.findIndex((l) => l.includes('cat > "$BUILD_CTX/indirme-yonetici.js" <<'));
  const iyE = satirlar.findIndex((l, i) => i > iyB && l === 'INDIRMEYONETICI');
  if (iyB >= 0 && iyE > iyB) {
    fs.writeFileSync(path.join(SRC, 'indirme-yonetici.js'), satirlar.slice(iyB + 1, iyE).join('\n'));
  }
}

// surum.js (paketle.sh adım 1'de bunu kopyalar; semver tek kaynağı)
const surumModulYolu = path.join(KOK, 'app', 'surum.js');
if (fs.existsSync(surumModulYolu)) {
  fs.copyFileSync(surumModulYolu, path.join(SRC, 'surum.js'));
} else {
  const suB = satirlar.findIndex((l) => l.includes("cat > \"$BUILD_CTX/surum.js\" <<'SURUMJS'"));
  const suE = satirlar.findIndex((l, i) => i > suB && l === 'SURUMJS');
  if (suB >= 0 && suE > suB) {
    fs.writeFileSync(path.join(SRC, 'surum.js'), satirlar.slice(suB + 1, suE).join('\n'));
  }
}

// blake2b.js / guncelleme-cekirdek.js / guncelleme-io.js (paketle.sh adım 1)
for (const _ad of ['blake2b.js', 'guncelleme-cekirdek.js', 'guncelleme-io.js']) {
  const _p = path.join(KOK, 'app', _ad);
  if (fs.existsSync(_p)) fs.copyFileSync(_p, path.join(SRC, _ad));
}

// simge (gerçek dosya varsa kopyala, yoksa 1x1 PNG)
const png = path.join(KOK, 'arena-ai.png');
if (fs.existsSync(png)) fs.copyFileSync(png, path.join(SRC, 'arena-ai.png'));
else fs.writeFileSync(path.join(SRC, 'arena-ai.png'), Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001' +
  '0d0a2db40000000049454e44ae426082', 'hex'));

// Electron ikilisi ve diğer ağır gereksinimler için kukla
const kuklaElectron = path.join(KUKLA, 'electron');
fs.writeFileSync(kuklaElectron, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
for (const ad of ['appimagetool', 'zsyncmake']) {
  fs.writeFileSync(path.join(KUKLA, ad), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
}
// paketle.sh'nin ilk adımları için gereken dizin (paketli electron ağacı)
fs.mkdirSync(path.join(APPDIR, 'usr', 'lib', 'arena-ai'), { recursive: true });
fs.writeFileSync(path.join(APPDIR, 'usr', 'lib', 'arena-ai', 'electron'),
  '#!/bin/sh\nexit 0\n', { mode: 0o755 });

// --- paketle.sh'yi KOŞTUR ---------------------------------------------------
// Ortam: konteynerde olduğu gibi YALNIZ docker run -e ile geçirilenler +
// temel değişkenler. Eksik bir -e varsa burada PATLAR.
const gecirilen = new Set();
// v3.111 — DÜZELTME (ölçüldü: bir yorum 'docker run' yazdığı için
// lastIndexOf kaydırması SURUM'u yakalayamadı ve test sahte düştü).
// Ölçüt: paketle.sh'yi GERÇEKTEN çalıştıran docker run bloğu
// ('docker run … bash /app/src/paketle.sh' aralığına kadar).
const dockerBolum = ((icerik.match(/docker run[\s\S]*?bash \/app\/src\/paketle\.sh/) || [''])[0]);
for (const m of dockerBolum.matchAll(/-e\s+"([A-Z_][A-Z0-9_]*)=/g)) gecirilen.add(m[1]);

const surum = (icerik.match(/^SURUM="\$\{SURUM:-([^}"]+)\}"/m) || [, '1.0.0'])[1];
const anahtar = (icerik.match(/^GUNCELLEME_GENEL_ANAHTAR="\$\{GUNCELLEME_GENEL_ANAHTAR:-([^}"]+)\}"/m) || [, ''])[1];

const env = {
  PATH: process.env.PATH,
  HOME: T,
  LANG: 'C.UTF-8',
  HOST_UID: String(process.getuid ? process.getuid() : 1000),
  HOST_GID: String(process.getgid ? process.getgid() : 1000),
  APP_URL: 'https://arena.ai',
  ELECTRON_VERSION: '45.4.1',
};
// docker run -e ile geçirilenleri EKLE (testin ölçtüğü şey bu)
if (gecirilen.has('SURUM')) env.SURUM = surum;
if (gecirilen.has('GUNCELLEME_GENEL_ANAHTAR')) env.GUNCELLEME_GENEL_ANAHTAR = anahtar;

// v3.60 — SELFTEST SAYILARI ARTIK DIŞARIDAN GELİYOR.
// paketle.sh selftest sayılarını main.js'ten okuyup AppRun'a yer tutucu ile
// yazıyor; yer tutucular doldurulmazsa `set -u` altında "unbound variable"
// ile patlar. Konteynerde bu değişkenler docker run -e ile geçirilir.
// Test düzeneği bunları geçirmezse test YANLIŞ yere bakmış olur (kendi
// kurulumunun eksiğini ürün hatası sanar). Gerçek değerleri main.js'ten al.
{
  const mjHam = satirlar.slice(
    satirlar.findIndex((l) => l.includes('cat > "$BUILD_CTX/main.js" <<')) + 1,
    satirlar.findIndex((l) => l === 'MAINJS')).join('\n');
  env.SELFTEST_KOD_SYN = (mjHam.match(/SELFTEST_KODDAKI_KONTROL = (\d+)/) || [, '161'])[1];
  env.SELFTEST_ESIK_SYN = (mjHam.match(/SELFTEST_EN_AZ_KONTROL = (\d+)/) || [, '152'])[1];
}

const paketleYolu = path.join(T, 'paketle.sh');
fs.writeFileSync(paketleYolu, paketle, { mode: 0o755 });

// İlk 4 adımı koştur: paketle.sh'yi "5) AppImage" bölümünde durdur.
// Bunu, appimagetool çağrısını kukla ile değiştirerek değil, betiği olduğu
// gibi koşup ağır adımların kukla ikililerle geçmesini sağlayarak yapıyoruz.
const r = spawnSync('bash', [paketleYolu], {
  env,
  cwd: T,
  encoding: 'utf8',
  timeout: 120000,
});
const cikti = String(r.stdout || '') + String(r.stderr || '');

// --- ÖLÇÜMLER ---
console.log('  --- koşu ---');
kk('paketle.sh çalıştırıldı (çıkış kodu ' + r.status + ')',
  !/unbound variable/.test(cikti),
  'UNBOUND VARIABLE: ' + (cikti.split('\n').find((l) => /unbound variable/.test(l)) || '').slice(0, 120));

kk('v3.51 hatası YOK: "APP_URL: unbound variable"',
  !/APP_URL: unbound variable/.test(cikti));
kk('v3.53 hatası YOK: "SURUM: unbound variable"',
  !/SURUM: unbound variable/.test(cikti));
kk('v3.53 hatası YOK: "GUNCELLEME_GENEL_ANAHTAR: unbound variable"',
  !/GUNCELLEME_GENEL_ANAHTAR: unbound variable/.test(cikti));

// Adımlar gerçekten koştu mu
kk('1) Uygulama dosyaları kopyalandı', /1\)\s*Uygulama dosyaları/.test(cikti),
  cikti.split('\n').slice(-6).join(' | ').slice(0, 200));
kk('2) .desktop adımı koştu', /2\)\s*\.desktop/.test(cikti));
kk('3) AppRun adımı koştu', /3\)\s*AppRun/.test(cikti));
kk('3) AppRun içinde ARENA_URL yazıldı', /AppRun: ARENA_URL varsayilani/.test(cikti));
kk('4) sürüm/anahtar yer tutucusu adımına ULAŞILDI', /surum = |__ARENA_SURUM__|yer tutucu/.test(cikti),
  cikti.split('\n').slice(-4).join(' | ').slice(0, 200));

// app/main.js (depodaki artifact) ILE ham heredoc YALNIZCA anahtar kadar farklı olmalı
{
  const ham = fs.readFileSync(path.join(SRC, 'main.js'), 'utf8');
  const art = fs.readFileSync(gercekMain, 'utf8');
  const beklenen = ham.split('__ARENA_PUBKEY__').join(anahtar);
  kk('app/main.js = ham heredoc + gömülü anahtar (artifact senkron)',
    beklenen === art,
    beklenen.length + ' vs ' + art.length + ' bayt');
}

// Adım 6 (xvfb + AppRun --selftest) ve sonrası bu ortamda KOŞULAMAZ:
// xvfb yok, gerçek Electron ikilisi yok. Ama o adıma KADAR her şey geçtiyse
// ölçmek istediğimiz şey (1-4. adımlar) kanıtlanmış olur. Bunu AÇIKÇA
// raporluyoruz — sessizce yutmak yok.
const adim6 = /6\)\s*DUMAN TESTI 2/.test(cikti);
const adim6gecildi = /arayuz testi BASARILI/.test(cikti);
console.log('  --- bilgi: 6. adım (xvfb+Electron) bu ortamda ' +
  (adim6gecildi ? 'GEÇTİ' : 'KOŞULAMAZ (xvfb/Electron yok) — kapsam dışı') + ' ---');
kk('1-5. adımlar HATASIZ geçti (6. adım kapsam dışı)',
  !/^HATA:/m.test(cikti.split('6) DUMAN TESTI 2')[0]),
  (cikti.split('6) DUMAN TESTI 2')[0].match(/^HATA:.*$/m) || [''])[0]);

kk('4) paket bütünlüğü adımı PATLAMADI', !/kopyalanan main\.js kaynakla ayni degil/.test(cikti),
  'v3.54 hatası: md5 karşılaştırması yer tutucu değişiminden SONRA yapılıyor');
// NOT: paketle.sh 3. adımda main.js'i (anahtar gömerek) DEĞİŞTİRİR; bu yüzden
// 4. adımda "kopya == ham kaynak" karşılaştırması YAPILAMAZ — v3.54'te bu
// yüzden her derleme düşüyordu. Burada ölçülen: 4. adım çalıştı, kopya bozulmadı
// ve sonuç geçerli JS.
kk('4) main.js 3. adımdan SONRA da geçerli (bozulmadı)', (() => {
  try { execFileSync('node', ['--check', path.join(APPDIR, 'usr/lib/arena-ai/resources/app/main.js')], { stdio: 'pipe' }); return true; }
  catch { return false; }
})(), 'anahtar gömüldükten sonra main.js bozuk');
// v3.54: yer tutucu değişimi main.js'i DEĞİŞTİRDİĞİ için, "kopya == kaynak"
// karşılaştırması ancak yer tutucu doldurulmadan ÖNCE anlamlıdır. Bu testte
// ölçtüğümüz şey: doldurulmuş dosya HÂLÂ geçerli ve anahtar gömülü.

// Yer tutucular GERÇEKTEN değişti mi
const pkgYolu = path.join(APPDIR, 'usr', 'lib', 'arena-ai', 'resources', 'app', 'package.json');
if (fs.existsSync(pkgYolu)) {
  const pkg = fs.readFileSync(pkgYolu, 'utf8');
  kk('package.json sürümü yer tutucudan KURTULDU', !pkg.includes('__ARENA_SURUM__'),
    pkg.slice(0, 120));
  kk('package.json sürümü = ' + surum, pkg.includes('"' + surum + '"'));
} else {
  kk('package.json yazıldı', false, 'yol yok: ' + pkgYolu);
}

const mainYolu = path.join(APPDIR, 'usr', 'lib', 'arena-ai', 'resources', 'app', 'main.js');
if (fs.existsSync(mainYolu)) {
  const mj = fs.readFileSync(mainYolu, 'utf8');
  kk('main.js anahtar yer tutucusundan KURTULDU', !mj.includes('__ARENA_PUBKEY__'));
  kk('main.js içine GERÇEK anahtar gömüldü', mj.includes(anahtar));
  try {
    execFileSync('node', ['--check', mainYolu], { stdio: 'pipe' });
    kk('gömülü main.js sözdizimi GEÇERLİ', true);
  } catch (e) {
    kk('gömülü main.js sözdizimi GEÇERLİ', false, String(e.message).slice(0, 100));
  }
} else {
  kk('main.js yazıldı', false, 'yol yok: ' + mainYolu);
}

// --- NEGATİF: SURUM geçirilmezse PATLAMALI (v3.53 hatasının reprodüksiyonu) ---
console.log('  --- NEGATİF: SURUM konteynere geçirilmezse ---');
{
  const env2 = { ...env };
  delete env2.SURUM;
  const r2 = spawnSync('bash', [paketleYolu], { env: env2, cwd: T, encoding: 'utf8', timeout: 120000 });
  const c2 = String(r2.stdout || '') + String(r2.stderr || '');
  kk('SURUM VERİLMEZSE gerçekten patlıyor (hatayı üretebiliyoruz)',
    /SURUM: unbound variable/.test(c2),
    'beklenen hata görülmedi; çıktı: ' + c2.split('\n').slice(-3).join(' | ').slice(0, 150));
}

try { if (!process.env.KEEP) fs.rmSync(T, { recursive: true, force: true }); else console.log('  (KEEP: ' + T + ')'); } catch { }

console.log('');
console.log(hata === 0 ? 'SONUÇ: PAKETLEME GERÇEKTEN KOŞUYOR (' + (toplam - hata) + '/' + toplam + ')'
  : 'SONUÇ: ' + hata + ' HATA (' + (toplam - hata) + '/' + toplam + ')');
process.exit(hata === 0 ? 0 : 1);
