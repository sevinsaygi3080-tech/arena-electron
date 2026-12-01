// =============================================================================
//  KONTEYNER ORTAM DEĞİŞKENLERİ TESTİ (v3.54)
//
//  NEDEN: Aynı hata sınıfı İKİ KEZ tekrarlandı:
//    v3.51 → "APP_URL: unbound variable"
//    v3.53 → "SURUM: unbound variable"   (satır 303)
//  Sebep her seferinde aynı: `paketle.sh` içinde `$DEGISKEN` kullanıldı ama
//  `docker run -e` ile konteynere GEÇİRİLMEDİ. `set -u` yüzünden patlıyor.
//
//  Bu test statik olarak ölçer: paketle.sh'nin kullandığı HER ortam değişkeni
//  ya (a) paketle.sh içinde tanımlı, ya (b) docker run -e ile geçirilmiş,
//  ya da (c) bilinen/dışarıdan gelen bir değişken olmalı.
// =============================================================================
const fs = require('node:fs');
const path = require('node:path');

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

console.log('=== KONTEYNER ORTAM DEĞİŞKENLERİ TESTİ ===');

// --- paketle.sh gövdesini çıkar ---
const pB = satirlar.findIndex((l) => l.includes('cat > "$BUILD_CTX/paketle.sh" <<'));
const pE = satirlar.findIndex((l, i) => i > pB && /^PAKETLE$/.test(l.trim()));
if (pB < 0 || pE < 0) {
  console.log('  ✘ paketle.sh heredoc bulunamadı');
  process.exit(1);
}
const paketle = satirlar.slice(pB + 1, pE);
const paketleMetin = paketle.join('\n');

// --- docker run -e ile geçirilenler ---
// v3.111 — DÜZELTME (ölçüldü: yorumdaki 'docker run' geçmesi lastIndexOf'u
// kaydırdı). Ölçüt: paketle.sh'yi çalıştıran docker run bloğu.
const dockerBolum = ((icerik.match(/docker run[\s\S]*?bash \/app\/src\/paketle\.sh/) || [''])[0]);
const gecirilen = new Set();
for (const m of dockerBolum.matchAll(/-e\s+"([A-Z_][A-Z0-9_]*)=/g)) gecirilen.add(m[1]);
// HOST_UID/HOST_GID ayrı desende (tek satırda iki -e)
for (const m of icerik.matchAll(/-e\s+"([A-Z_][A-Z0-9_]*)=\$\(id -[ug]\)"/g)) gecirilen.add(m[1]);

// --- paketle.sh içinde TANIMLANANLAR ---
const tanimli = new Set();
for (const l of paketle) {
  for (const m of l.matchAll(/^\s*(?:export\s+|local\s+|readonly\s+)?([A-Z_][A-Z0-9_]*)=/g)) tanimli.add(m[1]);
  // for dongusu degiskenleri
  for (const m of l.matchAll(/^\s*for\s+([A-Z_][A-Z0-9_]*)\s+in\s/g)) tanimli.add(m[1]);
}

// --- DIŞARIDAN GELEN / BİLİNEN değişkenler ---
// Bunlar konteynerin kendisi sağlar (bash, coreutils, PWD vb.) ya da
// paketle.sh'nin kendi içinde kurduğu geçicilerdir.
const BILINEN = new Set([
  'HOME', 'PATH', 'PWD', 'OLDPWD', 'SHELL', 'USER', 'LOGNAME', 'HOSTNAME', 'TERM',
  'LANG', 'LC_ALL', 'TMPDIR', 'SHLVL', '_', 'IFS', 'BASH_SOURCE', 'BASH_VERSION',
  'RANDOM', 'SECONDS', 'LINENO', 'FUNCNAME', 'PIPESTATUS', 'UID', 'EUID', 'PPID',
  'HOST_UID', 'HOST_GID', 'ARENA_DEBUG',
  'DEBIAN_FRONTEND', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME',
  'DISPLAY', 'XDG_SESSION_TYPE', 'XDG_CURRENT_DESKTOP', 'WAYLAND_DISPLAY',
  'APPIMAGE', 'APPDIR', 'ARGV0', 'OWD', 'LD_LIBRARY_PATH', 'ARENA_URL',
  'ARENA_GUNCELLEME_KLASORU', 'ARENA_WAYLAND', 'NO_AT_BRIDGE', 'ELECTRON_RUN_AS_NODE',
  'ARENA_PENCERE_SINIRI', 'ARENA_OTURUM', 'ARENA_TANI', 'SOURCE_DATE_EPOCH', 'ARENA_KAYNAK_ID',
]);

  // --- paketle.sh'de KULLANILAN $DEGISKENLERİ topla ---
  // ${VAR}, ${VAR:-default}, ${VAR- default}, $VAR hepsini yakalar.
  const kullanilan = new Set();
  for (const l of paketle) {
    // yorumlari at
    if (/^\s*#/.test(l)) continue;
    for (const m of l.matchAll(/\$\{([A-Z_][A-Z0-9_]*)[^}]*\}|\$([A-Z_][A-Z0-9_]*)\b/g)) {
      kullanilan.add(m[1] || m[2]);
    }
  }

  // ${VAR:-varsayilan} ve ${VAR:=...} ve ${VAR:-} biçimleri set -u'ya TAKILMAZ
  const varsayilanli = new Set();
  for (const l of paketle) {
    for (const m of l.matchAll(/\$\{([A-Z_][A-Z0-9_]*)[:-]/g)) varsayilanli.add(m[1]);
  }

const eksik = [];
for (const v of kullanilan) {
  if (tanimli.has(v)) continue;
  if (gecirilen.has(v)) continue;
  if (BILINEN.has(v)) continue;
  if (varsayilanli.has(v)) continue;
  eksik.push(v);
}

console.log('  --- ölçüm ---');
kk('paketle.sh gövdesi çıkarıldı', paketle.length > 100, paketle.length + ' satır');
kk('docker run -e ile geçirilen değişkenler bulundu', gecirilen.size > 0,
  [...gecirilen].join(', '));
console.log('      geçirilen: ' + [...gecirilen].join(', '));
console.log('      paketle.sh\'de kullanılan: ' + kullanilan.size + ' değişken');

// --- ASIL KONTROL ---
kk('paketle.sh\'nin kullandığı HER değişken tanımlı ya da geçirilmiş',
  eksik.length === 0,
  'EKSİK (set -u ile patlar): ' + eksik.join(', '));

// --- v3.51 / v3.53 hatalarının ÖZEL kontrolü (regresyon) ---
kk('REGRESYON: APP_URL docker run -e ile geçiriliyor (v3.51 hatası)', gecirilen.has('APP_URL'));
kk('REGRESYON: SURUM docker run -e ile geçiriliyor (v3.53 hatası — kullanıcının makinesinde patladı)',
  gecirilen.has('SURUM'));
kk('REGRESYON: GUNCELLEME_GENEL_ANAHTAR docker run -e ile geçiriliyor (v3.53)',
  gecirilen.has('GUNCELLEME_GENEL_ANAHTAR'));

// --- Geçirilen değişkenler gerçekten kullanılıyor mu (ölü -e yok) ---
// v3.61 — KAPSAM GENİŞLETİLDİ: bazı değişkenler kabukta değil, paketle.sh
// içindeki `node -e` bloğunda `process.env.X` olarak kullanılıyor
// (AYNA_MANIFEST_ID / AYNA_MANIFEST_IMZA_ID). Bunları "kullanılmıyor" saymak
// yanlış kırmızı üretiyordu.
const nodeIci = new Set();
for (const m of paketleMetin.matchAll(/process\.env\.([A-Z_][A-Z0-9_]*)/g)) nodeIci.add(m[1]);
for (const v of gecirilen) {
  if (v === 'HOST_UID' || v === 'HOST_GID' || v === 'APP_URL') continue;   // bilinen
  kk('geçirilen ' + v + ' paketle.sh içinde GERÇEKTEN kullanılıyor',
     kullanilan.has(v) || nodeIci.has(v),
     'kabukta yok, node bloğunda da yok');
}

// --- set -u var mı (hata sınıfının kaynağı) ---
kk('paketle.sh set -u kullanıyor (bu yüzden eksik değişken patlar)',
  /set -[a-z]*u/.test(paketleMetin));

console.log('');
console.log(hata === 0 ? 'SONUÇ: KONTEYNER ORTAMI TUTARLI (' + (toplam - hata) + '/' + toplam + ')'
  : 'SONUÇ: ' + hata + ' HATA (' + (toplam - hata) + '/' + toplam + ')');
process.exit(hata === 0 ? 0 : 1);
