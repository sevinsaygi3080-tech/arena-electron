// =============================================================================
//  SURUM mekanizması testi (v3.53)
//
//  Ölçülen: betik SURUM doğrulaması + package.json yer tutucusu.
//  Negatif kontrol dahil: geçersiz sürüm GEÇMEMELİ.
// =============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const KOK = path.join(__dirname, '..');
const BETIK = path.join(KOK, 'arena-ai-appimage.sh');
const icerik = fs.readFileSync(BETIK, 'utf8');

let hata = 0, toplam = 0;
const kk = (ad, ok, ek) => {
  toplam++;
  if (!ok) hata++;
  console.log((ok ? '  ✔ ' : '  ✘ ') + ad + (ok ? '' : '  ' + (ek === undefined ? '' : ek)));
};

console.log('=== SÜRÜM MEKANİZMASI TESTİ ===');

console.log('  --- 1) kaynak ---');
kk('package.json sürümü SABİT DEĞİL (yer tutucu var)', icerik.includes('"version": "__ARENA_SURUM__"'));
kk('eski sabit "1.0.0" sürümü KALMADI',
  !/"version": "1\.0\.0"/.test(icerik));
// v3.99 — sürüm BEKLENTİSİ SABİT YAZILMAZ. Burada 3.97.0 yazıyordu; betik
// 3.98.0'a çıkınca test kırıldı ve kimse fark etmedi (eski koşucu TAMAM dedi).
const vs = (icerik.match(/^BETIK_SURUM="([^"]+)"/m) || [])[1] || '';
kk('SURUM değişkeni tanımlı (varsayılan ' + vs + ')',
  vs !== '' && (icerik.includes('SURUM=' + vs) || icerik.includes('SURUM="$SURUM_VARSAYILAN"')), '(beklenen ' + vs + ')');
kk('sürüm biçimi DOĞRULANIYOR', icerik.includes('GECERLI_SURUM'));
kk('geçersiz sürümde YÜKSEK SESLE hata', /hata "SURUM gecersiz/.test(icerik));
kk('v öneki kırpılıyor', icerik.includes('SURUM="${SURUM#v}"'));
kk('yer tutucu değişimi paketle.sh İÇİNDE (ana betikte değil)', (() => {
  const b = icerik.indexOf('cat > "$BUILD_CTX/package.json"');
  const p = icerik.indexOf('__ARENA_SURUM__", ');
  const yer = icerik.indexOf('p.split("__ARENA_SURUM__")');
  return b >= 0 && yer > b;
})());
kk('sürüm değişimi başarısızsa paketleme DURUR', /surum\/anahtar yer tutucu degisimi basarisiz/.test(icerik));

console.log('  --- 2) GERÇEK koşu: geçerli/geçersiz ---');
function kos(surum) {
  try {
    execFileSync('bash', [BETIK, '--yardim'], {
      env: { ...process.env, SURUM: surum },
      stdio: 'pipe',
      timeout: 20000,
    });
    return { kod: 0 };
  } catch (e) {
    return { kod: e.status === undefined ? -1 : e.status, cikti: String(e.stdout || '') + String(e.stderr || '') };
  }
}

for (const gecersiz of ['abc', '1.0', '1.0.0.0', 'x.y.z', '1.0.0; rm -rf /', '1.0.0-beta-', '..1']) {
  const r = kos(gecersiz);
  const yakalandi = r.kod !== 0 && /SURUM gecersiz/.test(r.cikti || '');
  kk(`geçersiz sürüm REDDEDİLDİ: ${JSON.stringify(gecersiz)}`, yakalandi,
    'kod=' + r.kod + ' ' + String(r.cikti || '').split('\n')[0]);
}

// BOŞ SURUM: ${SURUM:-varsayilan} semantiği gereği 1.0.0'a düşer (hata değil).
// Bu DAVRANIŞ bilinçli: "SURUM= ./betik" = "sürüm vermedim".
{
  const r = kos('');
  kk('boş SURUM varsayılana (1.0.0) düşer — hata DEĞİL', r.kod === 0,
    'kod=' + r.kod + ' ' + String(r.cikti || '').split('\n')[0]);
}

for (const gecerli of ['1.0.0', '1.2.3', '2.0.0-beta.1', 'v1.0.1']) {
  const r = kos(gecerli);
  // --yardim 0 ile çıkmalı (sürüm doğrulaması geçti)
  kk(`geçerli sürüm KABUL EDİLDİ: ${gecerli}`, r.kod === 0 && !/SURUM gecersiz/.test(r.cikti || ''),
    'kod=' + r.kod + ' ' + String(r.cikti || '').split('\n')[0]);
}

console.log('');
console.log(hata === 0 ? 'SONUÇ: SÜRÜM MEKANİZMASI DOĞRU (' + (toplam - hata) + '/' + toplam + ')'
  : 'SONUÇ: ' + hata + ' HATA (' + (toplam - hata) + '/' + toplam + ')');
process.exit(hata === 0 ? 0 : 1);
