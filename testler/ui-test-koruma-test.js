#!/usr/bin/env node
// =============================================================================
//  UI TEST KORUMA (v3.97) — ARENA_RUN_UI_TEST anahtarının konteynere
//  geçirildiğini ve xvfb-run'ın timeout ile çevrildiğini gerçekten ölçer.
//
//  Harici bağımlılık yok, Docker gerekmez. Dosya yoksa / içerik farklıysa
//  asla "TAMAM" demez.
// =============================================================================
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

const KOK = path.join(__dirname, '..');
const betikYolu = path.join(KOK, 'arena-ai-appimage.sh');
const paketleYolu = path.join(KOK, 'output/build/paketle.sh');
const betik = fs.existsSync(betikYolu) ? fs.readFileSync(betikYolu, 'utf8') : '';

let hata = 0;
let toplam = 0;
const kk = (ad, fn) => {
  toplam++;
  try { fn(); console.log('  ✔ ' + ad); }
  catch (e) { hata++; console.log('  ✘ ' + ad + '  ' + String(e.message || e)); }
};

function govde(bas, son) {
  const anahtar = "<<'" + bas + "'\n";
  const i = betik.indexOf(anahtar);
  if (i < 0) return '';
  const s = i + anahtar.length;
  const e = betik.indexOf('\n' + son + '\n', s);
  return e > s ? betik.slice(s, e) : '';
}

const heredoc = govde('PAKETLE', 'PAKETLE');
const paketle = fs.existsSync(paketleYolu) ? fs.readFileSync(paketleYolu, 'utf8') : '';
const d = betik.indexOf('komut_logla "$LOG_DIR/paketle.log" docker run --rm');
const dockerBlok = d < 0 ? '' : betik.slice(d, d + 1200);

kk('arena-ai-appimage.sh okunabildi', () => {
  assert.ok(betik.length > 100000, 'betik yok veya beklenenden kısa');
});

kk('docker run: ARENA_RUN_UI_TEST konteynere geçiriliyor', () => {
  assert.match(dockerBlok, /-e "ARENA_RUN_UI_TEST=\$\{ARENA_RUN_UI_TEST:-\}"/);
});

kk('docker run: ARENA_UI_TEST_TIMEOUT konteynere geçiriliyor', () => {
  assert.match(dockerBlok, /-e "ARENA_UI_TEST_TIMEOUT=\$\{ARENA_UI_TEST_TIMEOUT:-180\}"/);
});

kk('varsayılan atlama korundu (ARENA_RUN_UI_TEST != 1)', () => {
  assert.ok(heredoc.includes('if [ "${ARENA_RUN_UI_TEST:-}" != "1" ]; then'),
    'atlamayı açan koşul değişmiş');
});

kk('xvfb-run timeout ile çevrildi', () => {
  assert.ok(heredoc.includes('timeout --kill-after=10 "$UI_TEST_SURE" \\\n    xvfb-run'),
    'timeout çağrısı yok');
});

kk('varsayılan timeout 180 sn', () => {
  assert.ok(heredoc.includes('UI_TEST_SURE="${ARENA_UI_TEST_TIMEOUT:-180}"'),
    'varsayılan süre 180 değil');
});

kk('timeout: ATLANDI, GEÇMEDİ ve derleme bloke olmuyor', () => {
  assert.ok(heredoc.includes('[ "$UITEST_RC" -eq 124 ] || [ "$UITEST_RC" -eq 137 ]'),
    'timeout sonucu ayrı ele alınmıyor');
  assert.ok(heredoc.includes('ATLANDI, GECmedi. AppImage uretimi devam ediyor.'),
    'timeout açıkça ATLANDI diye raporlanmıyor');
  assert.ok(heredoc.includes('UI_TEST: ZAMAN_ASIMI (gecti degil)'),
    'loga ZAMAN_ASIMI yazılmıyor');
  const t = heredoc.indexOf('if [ "$UITEST_RC" -eq 124 ]');
  const e = heredoc.indexOf('elif [ "$UITEST_RC" -ne 0 ]');
  assert.ok(t > 0 && e > t, 'timeout / gerçek hata dalları ayrılmadı');
  assert.ok(!heredoc.slice(t, e).includes('exit 1'), 'timeout dalı derlemeyi durduruyor');
});

// v3.113 — CI'DA DERLEME ÇIKTISI YOKTUR (output/ gitignored).
// ÖLÇÜLEN KIRILMA: bu test `output/build/paketle.sh` dosyasını bekliyordu;
// temiz bir CI checkout'unda o dosya HİÇ oluşmadığı için test kırılıyordu
// ("No such file or directory") ve 8/10 diye düşüyordu — oysa derleme
// çıktısının "bayat" olması bir hata değil, henüz derlenmemiş olmasıdır.
// DÜZELTME: dosya varsa birebir eşitlik (asıl ölçüm); yoksa ÜRETİCİ kaynak
// denetlenir: betik, heredoc'u tam olarak $BUILD_CTX/paketle.sh yoluna
// yazıyor mu + heredoc'un kendisi sözdizimi geçerli mi. Ölçüm kaybolmaz.
const paketleVar = fs.existsSync(paketleYolu);
kk('PAKETLE heredoc == output/build/paketle.sh', () => {
  assert.ok(heredoc.length > 10000, 'PAKETLE heredoc boş');
  if (paketleVar) {
    assert.equal(paketle, heredoc + '\n');
  } else {
    // Derleme çıktısı henüz yok: ÜRETİCİ kaynaktan ölç (dosya bayat değil,
    // henüz üretilmemiş). Sessiz "geçti" değil — hangi yolun ölçüldüğü yazılır.
    assert.ok(/cat > "\$BUILD_CTX\/paketle\.sh" <<'PAKETLE'/.test(betik),
      'paketle.sh heredocu build baglamina yazilmiyor');
    const r = spawnSync('bash', ['-n'], { input: heredoc, encoding: 'utf8' });
    assert.equal(r.status, 0, (r.stderr || '') + ' (heredoc sözdizimi)');
    console.log('    (not: output/build/paketle.sh henüz üretilmemiş — üretici kaynak ' +
      've heredoc sözdizimi denetlendi)');
  }
});

for (const [ad, yol] of [
  ['arena-ai-appimage.sh sözdizimi', betikYolu],
]) {
  kk(ad, () => {
    const r = spawnSync('bash', ['-n', yol], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr || 'bash -n başarısız');
  });
}

if (paketleVar) {
  kk('output/build/paketle.sh sözdizimi', () => {
    const r = spawnSync('bash', ['-n', paketleYolu], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr || 'bash -n başarısız');
  });
}

console.log('\nSONUÇ: UI TEST KORUMA ' + (hata === 0
  ? 'DOĞRU (' + toplam + '/' + toplam + ')'
  : 'HATALI (' + (toplam - hata) + '/' + toplam + ')'));
process.exitCode = hata === 0 ? 0 : 1;
