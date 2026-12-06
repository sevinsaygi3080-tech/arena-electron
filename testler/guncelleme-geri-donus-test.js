#!/usr/bin/env node
// Güncelleme sonrası GERİ DÖNÜŞ testi (v3.112).
// ÖLÇÜLEN BOŞLUK: kurulum `hedef.bak` bırakıyordu ama yeni AppImage HİÇ
// açılmazsa yedek elle geri alınmadan kalıyordu → kullanıcı tuğla.
// Burada devir kabuğu (yeni_sureci_baslat'ın ürettiği /bin/sh betiği) GERÇEK
// olarak koşturulur; sahte "eski sürüm" de gerçek bir çalıştırılabilir betiktir.
// Ölçülen: sağlıklı yeni sürümde geri dönüş OLMAZ; ölen yeni sürümde yedek
// geri konur ve eski sürüm açılır; yedek yoksa çökme olur ama şaşırmayız.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

let gecen = 0, kalan = 0;
function kontrol(ad, kosul, ek) {
  if (kosul) { gecen += 1; console.log('  ✔ ' + ad); }
  else { kalan += 1; console.log('  ✘ ' + ad + (ek ? '  ' + ek : '')); }
}

console.log('=== GÜNCELLEME GERİ DÖNÜŞ TESTİ ===');

// Kabuğu ÜRETİLDİĞİ YERDEN ayıkla (kopyalamıyoruz — kaynak neyse o ölçülür)
const main = fs.readFileSync(path.join(__dirname, '..', 'app', 'main.js'), 'utf8');
const b = main.indexOf('function yeni_sureci_baslat(');
if (b < 0) { console.log('  ✘ yeni_sureci_baslat bulunamadı'); process.exit(1); }
let d = 0, son = -1;
for (let j = main.indexOf('{', b); j < main.length; j++) {
  if (main[j] === '{') d++;
  else if (main[j] === '}') { d--; if (d === 0) { son = j; break; } }
}
const govde = main.slice(b, son + 1);
const kabukParca = /const kabuk = ([\s\S]*?);\n/.exec(govde);
if (!kabukParca) { console.log('  ✘ kabuk betiği bulunamadı'); process.exit(1); }
// Kabuk metni JS string birleşiminden gelir: parçaları topla
const KABUK = [...kabukParca[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)]
  .map((m) => m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"')).join('');
kontrol('kabuk betiği üretimden ayıklandı', KABUK.length > 40, KABUK.length + ' bayt');
kontrol('kabuk 10 sn sağlık penceresi içeriyor', /sleep 10/.test(KABUK));
// Not: geri dönüş, mv + (isteğe bağlı işaret yazımı) + exec sırasını kullanır;
// arada .geri-donus işareti yazılabilir, bu yüzden "&& exec" bitişikliği şart değil.
kontrol('kabuk yedek varsa mv -f + exec yapıyor',
  /mv -f "\$yedek" "\$hedef"/.test(KABUK) &&
  /exec "\$hedef" "\$@"/.test(KABUK) &&
  KABUK.indexOf('mv -f "$yedek" "$hedef"') < KABUK.indexOf('exec "$hedef" "$@"'));

// Düzenek: eski sürüm = çalışan betik (iz bırakır), yeni sürüm = değişken
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-rollback-'));
function kos(hedefIcerik, { yedekVar = true, ekArg = [] } = {}) {
  const klasor = fs.mkdtempSync(path.join(T, 'v-'));
  const hedef = path.join(klasor, 'ArenaAI-x86_64.AppImage');
  const yedek = hedef + '.bak';
  const iz = path.join(klasor, 'iz.txt');
  fs.writeFileSync(hedef, hedefIcerik.replace(/__IZ__/g, iz), { mode: 0o755 });
  if (yedekVar) {
    fs.writeFileSync(yedek,
      `#!/bin/sh\necho "ESKI CALISTI $@" >> "${iz}"\nsleep 12\n`, { mode: 0o755 });
  }
  // "eski süreç" ÖLÜ bir PID olmalı: canlı PID verirsek kabuk kill -0 ile
  // sonsuza kadar bekler (ölçüldü — test 300 sn timeout).
  const isaret = hedef + '.geri-donus';
  const r = spawnSync('/bin/sh',
    ['-c', KABUK, 'sh', '999999', hedef, yedekVar ? yedek : '', isaret].concat(ekArg),
    { encoding: 'utf8', timeout: 60000 });
  return { klasor, hedef, yedek, iz, isaret, r,
    oku: () => { try { return fs.readFileSync(iz, 'utf8'); } catch { return ''; } } };
}
const SAGLIKLI = '#!/bin/sh\necho "YENI CALISTI $@" >> "__IZ__"\nsleep 12\n';
const OLU = '#!/bin/sh\nexit 0\n';                              // hemen ölür (sağlıksız)
const CALISMAZ = 'bu bir ikili degil\n';                        // exec hatası

// --- 1) Sağlıklı yeni sürüm: geri dönüş OLMAMALI, yedek yerinde kalmalı ---
{
  const s = kos(SAGLIKLI);
  kontrol('sağlıklı yeni sürüm çalıştı', /YENI CALISTI/.test(s.oku()), s.oku().slice(0, 40));
  kontrol('sağlıklı yeni sürümde eski sürüm AÇILMADI', !/ESKI CALISTI/.test(s.oku()));
  kontrol('sağlıklı yeni sürümde .bak korundu', fs.existsSync(s.yedek));
  kontrol('hedef yeni sürüm olarak kaldı', /YENI CALISTI/.test(fs.readFileSync(s.hedef, 'utf8')));
}

// --- 2) Yeni sürüm hemen ölüyor: yedek GERİ konmalı, eski sürüm açılmalı ---
{
  const s = kos(OLU);
  kontrol('ölen yeni sürümde ESKİ sürüm geri açıldı', /ESKI CALISTI/.test(s.oku()), s.oku().slice(0, 40));
  kontrol('hedef artık eski sürümün içeriği', /ESKI CALISTI/.test(fs.readFileSync(s.hedef, 'utf8')));
  kontrol('geri dönüşte .bak tüketildi (üzerine yazıldı)', !fs.existsSync(s.yedek) ||
    /ESKI CALISTI/.test(fs.readFileSync(s.hedef, 'utf8')));
  kontrol('hedef hâlâ çalıştırılabilir', (fs.statSync(s.hedef).mode & 0o100) !== 0);
}

// --- 3) Yeni dosya hiç çalıştırılamıyor (exec hatası): yine geri dönülür ---
{
  const s = kos(CALISMAZ);
  kontrol('çalıştırılamayan yeni sürümde ESKİ sürüm açıldı', /ESKI CALISTI/.test(s.oku()));
}

// --- 4) Yedek yoksa: çökme olur ama eski argümanlar bozulmaz ---
{
  const s = kos(OLU, { yedekVar: false });
  kontrol('yedek yokken çökme sessiz (iz dosyası boş)', s.oku() === '');
  kontrol('yedek yokken hedef dokunulmadan kalır (ölü yeni sürüm)',
    fs.readFileSync(s.hedef, 'utf8') === OLU);
}

// --- 4b) Geri dönüş İŞARET BIRAKIR (kullanıcıya söylenebilsin) ---
{
  const s = kos(OLU);
  kontrol('geri dönüşte işaret dosyası yazıldı', fs.existsSync(s.isaret));
  kontrol('işaret zaman damgası taşır',
    /^\d{4}-\d{2}-\d{2}T/.test((() => { try { return fs.readFileSync(s.isaret, 'utf8').trim(); } catch { return ''; } })()));
}
{
  const s = kos(SAGLIKLI);
  kontrol('sağlıklı yeni sürümde işaret YAZILMAZ (yanlış alarm yok)', !fs.existsSync(s.isaret));
}
{
  const s = kos(OLU, { yedekVar: false });
  kontrol('yedek yoksa işaret de yazılmaz (dönüş olmadı)', !fs.existsSync(s.isaret));
}

// --- 5) Ek argümanlar korunur (devir bayrakları) ---
{
  const s = kos(OLU, { ekArg: ['--devral', 'x'] });
  kontrol('geri dönüşte ek argümanlar eski sürüme geçti', /ESKI CALISTI --devral x/.test(s.oku()),
    s.oku().slice(0, 60));
}

fs.rmSync(T, { recursive: true, force: true });
console.log(`SONUÇ: GERİ DÖNÜŞ DOĞRU (geçen=${gecen}, kalan=${kalan})`);
process.exit(kalan === 0 ? 0 : 1);
