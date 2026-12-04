#!/usr/bin/env node
// =============================================================================
//  PAKETLEME TESTİ (v3.51) — kullanıcı makinesinde ÇIKAN GERÇEK HATA
//
//  Kullanıcı bildirimi:
//    /app/src/paketle.sh: line 261: APP_URL: unbound variable
//    3. adımda (AppRun) paketleme düştü.
//
//  Kök neden: AppRun'a site adresi yazan python bloğu YANLIŞLIKLA
//  `paketle.sh` heredoc'unun İÇİNE düşmüştü. Orada `set -u` var ve APP_URL
//  konteynerde tanımlı değildi.
//
//  Bu test iki şeyi ölçer:
//    1) paketle.sh gövdesinde heredoc/`set -u` SIRASI doğru mu,
//    2) GERÇEK KOŞU: paketle.sh'ın AppRun bölümü APP_URL TANIMSIZKEN geçiyor mu.
// =============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const KOK = path.join(__dirname, '..');
const b = fs.readFileSync(path.join(KOK, 'arena-ai-appimage.sh'), 'utf8');

let hata = 0, toplam = 0;
const kk = (ad, ok, ek) => {
  toplam++;
  if (!ok) hata++;
  console.log((ok ? '  ✔ ' : '  ✘ ') + ad + (ok ? '' : '  ' + (ek || '')));
};

function govde(bas, son) {
  const i = b.indexOf("<<'" + bas + "'\n");
  if (i < 0) return '';
  const s = i + ("<<'" + bas + "'\n").length;
  const e = b.indexOf('\n' + son + '\n', s);
  return e > s ? b.slice(s, e) : '';
}

const paketle = govde('PAKETLE', 'PAKETLE');
const apprun = govde('APPRUN', 'APPRUN');

console.log('  --- 1) heredoc sınırları ---');
kk('paketle.sh gövdesi çıkarıldı', paketle.length > 5000, '(' + paketle.length + ')');
kk('AppRun gövdesi çıkarıldı', apprun.length > 1000, '(' + apprun.length + ')');

// 2) python yer tutucu degisimi paketle.sh ICINDE olmali (konteynerde calisir)
kk('AppRun yer tutucu değişimi paketle.sh İÇİNDE',
  paketle.includes('__ARENA_URL__'));
kk('ve APP_URL\'ın VARSAYILANI var (set -u patlamasın)',
  /APP_URL="\$\{APP_URL:-https?:\/\/[^}]+\}"/.test(paketle));

// v3.51 — SIRA: önce AppRun heredoc'u YAZILMALI, sonra yer tutucu değişmeli.
// Bu atlanınca "AppRun yok" ya da "yer tutucu yok" hatası çıkıyordu
// (ikisi de gerçekten yaşandı: biri kullanıcıda, biri burada).
const iHero = paketle.indexOf("cat > \"$APPDIR/AppRun\" <<'APPRUN'");
const iHeroSon = paketle.indexOf('\nAPPRUN\n', iHero);
const iSetU = paketle.indexOf('set -euo pipefail');
// DİKKAT: `paketle.indexOf('__ARENA_URL__')` YANLIŞ ölçüm — AppRun heredoc'unun
// İÇİNDE de yer tutucu geçiyor (doğal olarak). Gerçek python bloğunu arıyoruz.
const iPy = paketle.indexOf("node -e '");
kk('AppRun heredoc\'u paketle.sh içinde bulundu', iHero >= 0 && iHeroSon > iHero,
  '(baş: ' + iHero + ', son: ' + iHeroSon + ')');
kk('python yer tutucu bloğu bulundu', iPy > 0, '(konum: ' + iPy + ')');
kk('yer tutucu değişimi AppRun YAZILDIKTAN SONRA',
  iPy > iHeroSon, '(python: ' + iPy + ', heredoc sonu: ' + iHeroSon + ')');
kk('yer tutucu değişimi AppRun yazılmadan ÖNCE DEĞİL (eski hata)',
  !(iPy > 0 && iPy < iHero), '(python: ' + iPy + ', heredoc başı: ' + iHero + ')');
kk('yer tutucu değişimi set -u\'dan SONRA (APP_URL varsayılanı tanımlı)',
  iPy > iSetU, '(python: ' + iPy + ', set -u: ' + iSetU + ')');

// 3) heredoc DIŞINDA kalmış olmalı (ana betik gövdesinde değil)
const anaBetik = b.slice(0, b.indexOf("<<'PAKETLE'\n"));
kk('yer tutucu değişimi ANA BETİKTE değil (heredoc\'a düşmüş olmasın)',
  !anaBetik.includes('__ARENA_URL__'),
  'ana betikte de var — yine heredoc içine düşebilir');

// v3.52 — KONTEYNERDE python3 YOK (kullanıcı: "python3: command not found").
// ÖLÇÜT: paketleme ADIMLARI (1-4) python3'e bağımlı OLMAMALI. Test sunucusunun
// `elif command -v python3` yedeği ölü koddur (imajda python3 yok) — zararsız.
const iSunucu = paketle.indexOf('TEST SUNUCUSU');
const paketlemeAdimlari = iSunucu > 0 ? paketle.slice(0, iSunucu) : paketle;
kk('paketleme adımları python3 KULLANMIYOR (imajda kurulu değil)',
  !/^\s*python3\s/m.test(paketlemeAdimlari) && !/PYURL/.test(paketlemeAdimlari),
  'paketleme adımları hâlâ python3 çağırıyor');
kk('test sunucusu python3 yedeği ölü kod (zararsız, node birincil)',
  /node .*sunucu\.js/.test(paketle), 'node sunucusu bulunamadı');
kk('yer tutucu değişimi node ile yapılıyor',
  /node -e '/.test(paketle) && /__ARENA_URL__/.test(paketle));
kk('node yoksa AÇIK hata veriyor',
  /command -v node[\s\S]{0,200}exit 1/.test(paketle));

// 4) docker run APP_URL'ı geçiriyor
kk('docker run APP_URL\'ı -e ile geçiriyor', /-e "APP_URL=\$APP_URL"/.test(b));

// 5) AppRun içinde yer tutucu var (değiştirilecek bir şey olmalı)
kk('AppRun içinde __ARENA_URL__ yer tutucusu var', apprun.includes('__ARENA_URL__'));

// =============================================================================
//  GERÇEK KOŞU — APP_URL TANIMSIZ iken AppRun bölümü geçiyor mu?
// =============================================================================
console.log('  --- 2) GERÇEK KOŞU: APP_URL tanımsız ---');
{
  const gecici = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-paketle-'));
  const appdir = path.join(gecici, 'appdir');
  fs.mkdirSync(appdir, { recursive: true });
  fs.writeFileSync(path.join(appdir, 'AppRun'), apprun);

  // paketle.sh'ın ilk bölümünü al: python bloğu + set -u
  // AppRun heredoc'u + yer tutucu değişimi birlikte koşulmalı (gerçek sıra).
  const iPyBas = paketle.indexOf("node -e '");
  const sonSatir = paketle.indexOf('\n', paketle.indexOf('"$APPDIR/AppRun" "$APP_URL"', iPyBas));
  const iPySon = sonSatir + 1;
  // YALNIZ "== 3) AppRun" bölümünü al: 1-2. adımlar /app/src ister (burada yok).
  const iBolum = paketle.indexOf('echo "== 3) AppRun"');
  kk('"3) AppRun" bölümü bulundu', iBolum > 0 && iPySon > iBolum,
    '(bölüm: ' + iBolum + ', python sonu: ' + iPySon + ')');
  // set -u'yu başa koy: kullanıcının ortamındaki gibi davransın
  const dilim = 'set -euo pipefail\nAPPDIR=' + appdir + '\n' + paketle.slice(iBolum, iPySon)
    .replace(/APPDIR=\/app\/appdir/g, 'APPDIR=' + appdir);

  const kos = (appUrl) => {
    const dosya = path.join(gecici, 'deneme-' + (appUrl === null ? 'yok' : 'var') + '.sh');
    // AppRun'u her koşuda tazele
    fs.writeFileSync(path.join(appdir, 'AppRun'), apprun);
    // main.js beyanlarindan selftest sayilari (TEK KAYNAK)
    const hkod = (dilim.match(/SELFTEST_KODDAKI_KONTROL = (\d+)/) || [])[1];
    const hesik = (dilim.match(/SELFTEST_EN_AZ_KONTROL = (\d+)/) || [])[1];
    // /app yollarını geçici dizine çevir — aksi hâlde `mkdir /app` patlar
    // (ilk hâlde gerçek koşu bu yüzden yanlış kırmızı veriyordu).
    const dilimYerel = dilim
      .replace(/APPDIR=\/app\/appdir/g, 'APPDIR=' + appdir)
      .replace(/\/app\/logs/g, path.join(gecici, 'logs'))
      .replace(/\/app\/appdir/g, appdir);
    fs.writeFileSync(dosya, dilimYerel + '\necho TAMAM\n');
    const env = Object.assign({}, process.env);
    if (appUrl === null) delete env.APP_URL; else env.APP_URL = appUrl;
    // v3.60 — AppRun'daki selftest sayilari yer tutucu ile doldurulur;
    // doldurulmazsa `set -u` altinda "unbound variable" ile patlar.
    // Konteynerde bunlar docker run -e ile gelir; test duzenegi de vermeli,
    // yoksa kendi eksigini urun hatasi sanar.
    env.SELFTEST_KOD_SYN = (hkod || '161');
    env.SELFTEST_ESIK_SYN = (hesik || '152');
    // v3.99 — SURUM ve ELECTRON_VERSION de docker run -e ile gelir (betikte
    // 6562-6563). Düzenek vermezse kendi eksiğini ÜRÜN hatası sanar; v3.60'ta
    // SELFTEST_* için tam olarak bu olmuştu. Sürümler KAYNAKTAN okunur, sabit
    // yazılmaz — yoksa her sürüm çekilişinde test yeniden kayar.
    env.SURUM = (b.match(/^BETIK_SURUM="([^"]+)"/m) || [])[1] || '0.0.0';
    env.ELECTRON_VERSION = (b.match(/^ELECTRON_SURUM="\$\{ELECTRON_SURUM:-([^}]+)\}"/m) || [])[1] || '0.0.0';
    const r = spawnSync('bash', [dosya], { encoding: 'utf8', env });
    const icerik = fs.readFileSync(path.join(appdir, 'AppRun'), 'utf8');
    return { kod: r.status, cikti: (r.stdout || '') + (r.stderr || ''), icerik };
  };

  // v3.52 — GERÇEK KOŞU: python3 PATH'te YOKKEN (konteynerdeki durum).
  // Dizin hazırla, yalnız gereken araçları bağla, python3/python DIŞARIDA kalsın.
  const nopy = path.join(gecici, 'nopy');
  fs.mkdirSync(nopy, { recursive: true });
  const araclar = ['bash', 'sh', 'node', 'env', 'grep', 'sed', 'awk', 'cat', 'cp',
    'rm', 'mkdir', 'tail', 'head', 'tr', 'cut', 'md5sum', 'chmod', 'ls', 'stat',
    'date', 'id', 'ln', 'sort', 'uniq', 'wc', 'find', 'basename', 'dirname', 'printf'];
  for (const a of araclar) {
    const yol = spawnSync('sh', ['-c', 'command -v ' + a], { encoding: 'utf8' }).stdout.trim();
    if (!yol) continue;
    try { fs.symlinkSync(yol, path.join(nopy, a)); } catch { }
  }
  const pythonsuzVar = spawnSync('sh', ['-c', 'command -v python3 || command -v python'],
    { encoding: 'utf8', env: Object.assign({}, process.env, { PATH: nopy }) });
  kk('TEST ORTAMI: python3 gerçekten PATH dışında', pythonsuzVar.status !== 0,
    '(python3 hâlâ görünüyor: ' + pythonsuzVar.stdout.trim() + ')');

  const kosPy = (dilimMetni, appUrl) => {
    const dosya = path.join(gecici, 'nopy-deneme.sh');
    fs.writeFileSync(path.join(appdir, 'AppRun'), apprun);
    fs.writeFileSync(dosya, dilimMetni + '\necho TAMAM\n');
    const env = Object.assign({}, process.env, { PATH: nopy });
    if (appUrl === undefined) delete env.APP_URL; else env.APP_URL = appUrl;
    // v3.60 — selftest sayilari (docker run -e ile gelir; düzenek de vermeli)
    const hk = (dilimMetni.match(/SELFTEST_KODDAKI_KONTROL = (\d+)/) ||
                apprun.match(/SELFTEST_KODDAKI_KONTROL = (\d+)/) || [])[1];
    const he = (dilimMetni.match(/SELFTEST_EN_AZ_KONTROL = (\d+)/) ||
                apprun.match(/SELFTEST_EN_AZ_KONTROL = (\d+)/) || [])[1];
    env.SELFTEST_KOD_SYN = hk || '161';
    env.SELFTEST_ESIK_SYN = he || '152';
    env.SURUM = (b.match(/^BETIK_SURUM="([^"]+)"/m) || [])[1] || '0.0.0';
    env.ELECTRON_VERSION = (b.match(/^ELECTRON_SURUM="\$\{ELECTRON_SURUM:-([^}]+)\}"/m) || [])[1] || '0.0.0';
    const r = spawnSync('bash', [dosya], { encoding: 'utf8', env });
    return { kod: r.status, cikti: (r.stdout || '') + (r.stderr || '') };
  };

  const yok = kos(null);
  kk('APP_URL TANIMSIZ iken paketleme GEÇİYOR (kullanıcının hatası)',
    yok.kod === 0, '(çıkış ' + yok.kod + ': ' + yok.cikti.trim().split('\n').slice(-2).join(' | ') + ')');
  kk('APP_URL tanımsızken varsayılan yazıldı',
    yok.icerik.includes('ARENA_URL:-https://arena.ai') && !yok.icerik.includes('__ARENA_URL__'),
    '(içerik: ' + (yok.icerik.match(/export ARENA_URL=.*/) || ['yok'])[0] + ')');

  const var_ = kos('https://web.lmarena.ai');
  kk('APP_URL TANIMLI iken seçilen adres yazıldı',
    var_.kod === 0 && var_.icerik.includes('ARENA_URL:-https://web.lmarena.ai'),
    '(içerik: ' + (var_.icerik.match(/export ARENA_URL=.*/) || ['yok'])[0] + ')');

  // 6) yazılan AppRun sözdizimi geçerli mi
  const sh = spawnSync('sh', ['-n', path.join(appdir, 'AppRun')], { encoding: 'utf8' });
  kk('yer tutucu değiştikten sonra AppRun SÖZDİZİMİ geçerli', sh.status === 0,
    (sh.stderr || '').trim());

  // v3.52 — aynı bölüm python3 YOKKEN de geçmeli
  {
    fs.writeFileSync(path.join(appdir, 'AppRun'), apprun);
    const iPyBas2 = paketle.indexOf("node -e '");
    const iBolum2 = paketle.indexOf('echo "== 3) AppRun"');
    const sonrakiSatir = paketle.indexOf('\n', paketle.indexOf('"$APPDIR/AppRun" "$APP_URL"', iPyBas2));
    const dilim2 = 'set -euo pipefail\nAPPDIR=' + appdir + '\n' + paketle.slice(iBolum2, sonrakiSatir);
    const r2 = kosPy(dilim2, undefined);
    const icerik2 = fs.readFileSync(path.join(appdir, 'AppRun'), 'utf8');
    kk('GERÇEK: python3 YOKKEN paketleme GEÇİYOR (kullanıcının 2. hatası)',
      r2.kod === 0, '(çıkış ' + r2.kod + ': ' + r2.cikti.trim().split('\n').slice(-2).join(' | ') + ')');
    kk('GERÇEK: python3 yokken varsayılan yazıldı',
      icerik2.includes('ARENA_URL:-https://arena.ai') && !icerik2.includes('__ARENA_URL__'),
      (icerik2.match(/export ARENA_URL=.*/) || ['yok'])[0]);
  }

  // 7) NEGATİF KONTROL: eski hatalı sıra gerçekten patlıyor mu?
  const hatali = 'set -euo pipefail\nAPPDIR=' + appdir + '\npython3 "$APPDIR/AppRun" "$APP_URL" <<\'X\'\nimport sys\nX\n';
  fs.writeFileSync(path.join(gecici, 'hatali.sh'), hatali);
  const h = spawnSync('bash', [path.join(gecici, 'hatali.sh')], {
    encoding: 'utf8', env: (() => { const e = Object.assign({}, process.env); delete e.APP_URL; return e; })(),
  });
  kk('NEGATİF KONTROL: eski hatalı sıra GERÇEKTEN patlıyor (unbound variable)',
    // v3.99 — bash iletisi YERELE bağlı: Türkçe sistemde "bağlanmamış değişken"
    // yazıyor, İngilizce dizede arayan bu kontrol hiç eşleşmiyordu. İki biçim
    // de kabul edilir; asıl ölçüt sıfırdan farklı çıkış.
    h.status !== 0 && /unbound variable|bağlanmamış/i.test((h.stderr || '')),
    '(çıkış ' + h.status + ')');

  fs.rmSync(gecici, { recursive: true, force: true });
}


// v3.111 — GitHub UYGULAMA kanali KALDIRILDI (kullanici: "ARENA_GITHUB_REPO
// diye bir sey yok, sadece electron resmi release var"). Kontroller artik
// KALDIRMANIN GERÇEKLEŞTİĞİNİ ölçer: eski ağaçta (kanal varken) bunlar KIRILIR.
kk('ARENA_GITHUB_REPO kabuk degiskeni kaldirildi',
  !/ARENA_GITHUB_REPO="\$\{ARENA_GITHUB_REPO/.test(b));
kk('docker run github env gecirmiyor (kanal yok)',
  !b.includes('-e "ARENA_GITHUB_REPO'));
kk('GitHub yer tutucusu betikte hic gecmiyor',
  !b.includes('__ARENA_GITHUB_REPO__'));
kk('Electron kanali yer tutucusu DURUYOR (tek uzak kanal)',
  b.includes('m = m.split("__ARENA_ELECTRON_REPO__").join('));

// v3.100 — TEK TIRNAK TUZAĞI: yer tutucu bloklari `node -e '...'` icinde yasar.
// Kesme isareti yazilirsa kabuk dizesi erken kapanir, paketleme cokar
// (olculdu: "ENOENT ... open 'konteynere'"). Electron blogu tırnaksız kalmali.
const ebBlok = (() => {
  const i = b.indexOf('const electronRepoHam');
  if (i < 0) return '';
  const j = b.indexOf('// Sessiz karisiklik yasak', i);
  return j > i ? b.slice(i, j) : '';
})();
kk('Electron yer tutucu bloğu tek tırnak içermez (node -e bozulmaz)',
  ebBlok.length > 0 && ebBlok.indexOf("'") < 0);
// v3.111 — YAPIM DAMGASI (destek): derleme kaynağı ikilinin İÇİNDE görünmeli.
// Ölçüldü: damga yalnız summary.txt'de kalırsa kullanıcı "bozuk" dediğinde
// hangi derlemenin konuşulduğu bilinmiyor.
{
  const apprun = (() => {
    const i = b.indexOf("cat > \"$APPDIR/AppRun\" <<'APPRUN'");
    if (i < 0) return '';
    const j = b.indexOf('\nAPPRUN\n', i);
    return j > i ? b.slice(i, j) : '';
  })();
  kk('AppRun yapım damgası yer tutucusu taşır', /__ARENA_KAYNAK_ID__/.test(apprun));
  kk('AppRun damgayı ARENA_KAYNAK_ID olarak dışa verir',
    /export ARENA_KAYNAK_ID="\$\{ARENA_KAYNAK_ID:-__ARENA_KAYNAK_ID__\}"/.test(apprun));
  kk('AppRun --appimage-info damgayı gösterir',
    /echo "  kaynak     : __ARENA_KAYNAK_ID__"/.test(apprun));
  kk('main.js günlükte damgayı yazar',
    /kaynak ' \+ \(process\.env\.ARENA_KAYNAK_ID \|\| 'bilinmiyor'\)/.test(b));
  kk('main.js --tani damgayı gösterir', /ekle\('Yapım kaynağı'/.test(b));
  kk('docker build-arg KAYNAK_ID geçiriliyor', /--build-arg "KAYNAK_ID=\$KAYNAK_ID"/.test(b));
  kk('Dockerfile KAYNAK_ID argümanını ENV yapar',
    /ARG KAYNAK_ID=/.test(b) && /ENV KAYNAK_ID=\$KAYNAK_ID/.test(b));
}

console.log('');
console.log(hata === 0 ? 'SONUÇ: PAKETLEME SAĞLAM (' + (toplam - hata) + '/' + toplam + ')'
  : 'SONUÇ: ' + hata + ' HATA (' + (toplam - hata) + '/' + toplam + ')');
process.exit(hata === 0 ? 0 : 1);
