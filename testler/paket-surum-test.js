// =============================================================================
//  PAKETLEME: sürüm + anahtar yer tutucuları GERÇEKTEN değişiyor mu?
//
//  Docker gerekmez. arena-ai-appimage.sh İÇİNDEKİ paketle.sh heredoc'u
//  çıkarılır, yer tutucu değişimini yapan node bloğu İZOLE edilip GERÇEK
//  dosyalar üzerinde koşturulur. Sonuç: package.json ve main.js gerçekten
//  güncelleniyor mu, yer tutucu kalıyor mu, geçersiz anahtar durduruyor mu.
// =============================================================================
const fs = require('node:fs');
const os = require('node:os');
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

console.log('=== PAKETLEME: SÜRÜM + ANAHTAR YER TUTUCULARI ===');

// --- 1) yer tutucular kaynakta var mı ---
kk('package.json içinde __ARENA_SURUM__ var', icerik.includes('"version": "__ARENA_SURUM__"'));
kk('main.js içinde __ARENA_PUBKEY__ var', icerik.includes("const ARENA_GENEL_ANAHTAR = '__ARENA_PUBKEY__'"));
kk('AppRun içinde __ARENA_URL__ var', icerik.includes('__ARENA_URL__'));

// --- 2) yer tutucu değiştirme kodunu çıkar ---
const satirlar = icerik.split('\n');
let blokBas = -1, blokSon = -1;
for (let i = 0; i < satirlar.length; i++) {
  if (satirlar[i].includes('const [paketYolu, mainYolu, surum, anahtar] = process.argv.slice(1);')) {
    // node -e ' ile başlayan satıra kadar geri git
    for (let j = i; j >= 0; j--) {
      if (/^\s*node -e '$/.test(satirlar[j])) { blokBas = j; break; }
    }
    for (let j = i; j < satirlar.length; j++) {
      if (/^' "\$APPDIR\/usr\/lib\/arena-ai\/resources\/app\/package\.json" \\$/.test(satirlar[j])) {
        blokSon = j;
        break;
      }
    }
    break;
  }
}
kk('yer tutucu değiştirme bloğu bulundu', blokBas >= 0 && blokSon > blokBas,
  'bas=' + blokBas + ' son=' + blokSon);

if (blokBas < 0 || blokSon < 0) {
  console.log('\nSONUÇ: ' + hata + ' HATA — blok bulunamadı, devam edilemez');
  process.exit(1);
}

// node -e ' ... ' arasındaki JS gövdesi
const jsGovde = satirlar.slice(blokBas + 1, blokSon).join('\n');

// --- 3) GERÇEK dosyalarla koştur ---
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-paket-'));
let basarili = 0;
try {
  const appDizini = path.join(T, 'app');
  fs.mkdirSync(appDizini, { recursive: true });

  // gerçek package.json + main.js şablonlarını betikten çıkar
  const pB = satirlar.findIndex((l) => l.startsWith('cat > "$BUILD_CTX/package.json" <<'));
  const pE = satirlar.findIndex((l, i) => i > pB && l.trim() === 'PAKET');
  fs.writeFileSync(path.join(appDizini, 'package.json'), satirlar.slice(pB + 1, pE).join('\n'));

  const mB = satirlar.findIndex((l) => l.startsWith('cat > "$BUILD_CTX/main.js" <<'));
  const mE = satirlar.findIndex((l, i) => i > mB && l === 'MAINJS');
  fs.writeFileSync(path.join(appDizini, 'main.js'), satirlar.slice(mB + 1, mE).join('\n'));

  const pub = fs.readFileSync(path.join(KOK, 'anahtarlar', 'arena-ai.pub'), 'utf8').split('\n')[1].trim();

  const kosYerTutucu = (surum, anahtar) => {
    // dosyaları her koşuda sıfırla
    fs.writeFileSync(path.join(appDizini, 'package.json'), satirlar.slice(pB + 1, pE).join('\n'));
    fs.writeFileSync(path.join(appDizini, 'main.js'), satirlar.slice(mB + 1, mE).join('\n'));
    try {
      execFileSync('node', ['-e', jsGovde,
        path.join(appDizini, 'package.json'),
        path.join(appDizini, 'main.js'),
        surum, anahtar,
      ], { stdio: 'pipe', timeout: 60000 });
      return { kod: 0 };
    } catch (e) {
      return { kod: e.status === undefined ? -1 : e.status, cikti: String(e.stdout || '') + String(e.stderr || '') };
    }
  };

  console.log('  --- GERÇEK koşu: geçerli sürüm + anahtar ---');
  const r1 = kosYerTutucu('1.2.3', pub);
  kk('yer tutucu değişimi başarılı oldu', r1.kod === 0, r1.cikti);

  if (r1.kod === 0) {
    const pj = JSON.parse(fs.readFileSync(path.join(appDizini, 'package.json'), 'utf8'));
    kk('package.json sürümü GERÇEKTEN 1.2.3', pj.version === '1.2.3', 'bulunan: ' + pj.version);
    kk('package.json hâlâ GEÇERLİ JSON', typeof pj.name === 'string' && pj.main === 'main.js');

    const mj = fs.readFileSync(path.join(appDizini, 'main.js'), 'utf8');
    kk('main.js içine anahtar GÖMÜLDÜ', mj.includes(pub));
    kk('main.js içinde yer tutucu KALMADI', !mj.includes('__ARENA_PUBKEY__'));
    kk('main.js sözdizimi GEÇERLİ (node --check)', (() => {
      try { execFileSync('node', ['--check', path.join(appDizini, 'main.js')], { stdio: 'pipe' }); return true; }
      catch { return false; }
    })());
    kk('anahtar kripto olarak KULLANILABİLİR (42 bayt, Ed25519 DER)',
      (() => {
        try {
          const b = Buffer.from(pub, 'base64');
          if (b.length !== 42) return false;
          const der = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), b.slice(10)]);
          require('node:crypto').createPublicKey({ key: der, format: 'der', type: 'spki' });
          return true;
        } catch { return false; }
      })());
  } else {
    for (const a of ['package.json sürümü GERÇEKTEN 1.2.3', 'package.json hâlâ GEÇERLİ JSON',
      'main.js içine anahtar GÖMÜLDÜ', 'main.js içinde yer tutucu KALMADI',
      'main.js sözdizimi GEÇERLİ (node --check)', 'anahtar kripto olarak KULLANILABİLİR (42 bayt, Ed25519 DER)']) {
      kk(a, false, 'yer tutucu değişimi başarısız');
    }
  }

  console.log('  --- NEGATİF: geçersiz anahtar DURDURMALI ---');
  for (const kotu of ['', 'SAHTE', 'RWQ', pub.slice(0, 20), pub.replace(/^RWS/, 'XXX')]) {
    const r = kosYerTutucu('1.2.3', kotu);
    kk('geçersiz anahtar REDDEDİLDİ: ' + JSON.stringify(kotu.slice(0, 14)),
      r.kod !== 0, 'kod=' + r.kod);
  }

  console.log('  --- NEGATİF: yer tutucu yoksa DURDURMALI ---');
  // package.json'dan yer tutucuyu sil
  fs.writeFileSync(path.join(appDizini, 'package.json'), '{"name":"x","version":"1.0.0"}');
  fs.writeFileSync(path.join(appDizini, 'main.js'), satirlar.slice(mB + 1, mE).join('\n'));
  const r3 = (() => {
    try {
      execFileSync('node', ['-e', jsGovde,
        path.join(appDizini, 'package.json'), path.join(appDizini, 'main.js'), '1.2.3', pub], { stdio: 'pipe' });
      return { kod: 0 };
    } catch (e) { return { kod: e.status, cikti: String(e.stderr || '') }; }
  })();
  kk('package.json yer tutucusu yoksa paketleme DURUR', r3.kod !== 0, 'kod=' + r3.kod);

  // main.js'den yer tutucuyu sil
  fs.writeFileSync(path.join(appDizini, 'package.json'), satirlar.slice(pB + 1, pE).join('\n'));
  fs.writeFileSync(path.join(appDizini, 'main.js'), '// bos\n');
  const r4 = (() => {
    try {
      execFileSync('node', ['-e', jsGovde,
        path.join(appDizini, 'package.json'), path.join(appDizini, 'main.js'), '1.2.3', pub], { stdio: 'pipe' });
      return { kod: 0 };
    } catch (e) { return { kod: e.status, cikti: String(e.stderr || '') }; }
  })();
  kk('main.js yer tutucusu yoksa paketleme DURUR', r4.kod !== 0, 'kod=' + r4.kod);

} finally {
  try { fs.rmSync(T, { recursive: true, force: true }); } catch { }
}


// ============================================================================
// v3.57 — KULLANICI GÜNLÜĞÜNDE ÖLÇÜLEN İKİ BAYATLIK (kör nokta kapatma)
// ============================================================================

// (1) BANNER: "gömülü main.js: N bayt" GERÇEK dosyayla aynı olmalı.
// Kullanıcının günlüğünde banner 203743 diyordu, konteynere giren dosya 203782.
{
  const { execFileSync } = require('node:child_process');
  let banner = '';
  try {
    const r = execFileSync('bash', [BETIK], { encoding: 'utf8', stdio: 'pipe', timeout: 20000 });
    banner = String(r.stdout || '');
  } catch (e) {
    // Docker yok → betik banner'dan SONRA durur; stdout yine elimizde
    banner = String((e && e.stdout) || '');
  }
  banner = banner.replace(/\x1b\[[0-9;]*m/g, '');
  const m = /gömülü main\.js:\s*(\d+) bayt/.exec(banner);
  const bannerSayi = m ? Number(m[1]) : null;
  kk('banner gömülü main.js boyutunu söylüyor', bannerSayi !== null, banner.slice(0, 120));

  // Gerçek boyut: ham heredoc + yer tutucu doldurulmuş hâli
  const satirlar = icerik.split('\n');
  const b2 = satirlar.findIndex((l) => l.includes('cat > "$BUILD_CTX/main.js" <<'));
  const e2 = satirlar.findIndex((l, i) => i > b2 && l === 'MAINJS');
  const ham = satirlar.slice(b2 + 1, e2).join('\n');
  const anahtar = (icerik.match(/^GUNCELLEME_GENEL_ANAHTAR="\$\{GUNCELLEME_GENEL_ANAHTAR:-([^}"]+)\}/m) || [, ''])[1];
  const gercek = Buffer.byteLength(ham.split('__ARENA_PUBKEY__').join(anahtar), 'utf8');
  kk('banner sayısı = gerçek paketlenen main.js boyutu', bannerSayi === gercek,
    'banner=' + bannerSayi + ' gerçek=' + gercek);
  // ve depodaki app/main.js ile de aynı olmalı (artifact senkronu)
  const artefakt = fs.statSync(path.join(KOK, 'app', 'main.js')).size;
  kk('gerçek boyut = app/main.js boyutu', gercek === artefakt,
    'gerçek=' + gercek + ' artefakt=' + artefakt);
}

// (2) `--appimage-info` ÇIKTISI: selftest sayıları sabit yazılmamalı, gerçek
// değerleri göstermeli. Kullanıcı günlüğünde "135 kontrol / 127" yazıyordu
// ama gerçek değerler 161/152'ydi.
{
  kk('--appimage-info selftest sayıları SABİT YAZILMAMIŞ',
    !/kodda 135 kontrol/.test(icerik) && !/en az 127 kosmali/.test(icerik),
    'bayat "135 kontrol / 127" metni hâlâ betikte');
  kk('--appimage-info selftest sayıları main.js beyanlarından OKUNUYOR',
    /SELFTEST_KOD_SYN=/.test(icerik) && /SELFTEST_ESIK_SYN=/.test(icerik));
}


// ============================================================================
// v3.57 — `--appimage-info` İDDİALARININ DOĞRULUĞU
// Kullanıcı bu çıktıyı "belge" olarak okuyor. Bayat/yanlış bilgi veremez.
// ============================================================================
{
  // AppRun heredoc'unu çıkar
  const sat = icerik.split('\n');
  const ab = sat.findIndex((l) => l.includes("cat > \"$APPDIR/AppRun\" <<'APPRUN'"));
  const ae = sat.findIndex((l, i) => i > ab && l === 'APPRUN');
  const apprun = sat.slice(ab + 1, ae).join('\n');
  const infoBas = apprun.indexOf('--appimage-info)');
  const infoSon = apprun.indexOf('--selftest)', infoBas);
  // YALNIZ `echo` satırları ölçülür. Açıklama YORUMLARI ("burada 135 yazıyordu")
  // da metinde geçebilir; onları ölçmek yanlış kırmızı üretir (ölçüldü).
  const info = apprun.slice(infoBas, infoSon)
    .split('\n').filter((l) => /^\s*echo\s/.test(l)).join('\n');

  kk('--appimage-info bloğu bulundu', infoBas > 0 && infoSon > infoBas);

  // (a) site satırı SABİT yazılmamalı
  kk('--appimage-info: site satırı SABİT değil (ARENA_URL kullanıyor)',
    /site\s*:\s*\$\{ARENA_URL/.test(info),
    'sabit "https://arena.ai" yazıyor olabilir');

  // (b) metinde geçen sayılar gerçekten var olmalı (bayat "135/127" dersi)
  kk('--appimage-info: bayat "135 kontrol" metni yok', !/135 kontrol/.test(info));
  kk('--appimage-info: bayat "en az 127" metni yok', !/en az 127/.test(info));

  // (c) indirme yolu: Türkçe özel klasör adı iddiası YANLIŞ olabilir.
  //     v3.97 — indirme dizini tespiti app/indirme-yonetici.js modülünde
  //     (indirmeDiziniBul), app.getPath('downloads') fallback olarak kullanır.
  const appJs = fs.readFileSync(path.join(KOK, 'app', 'main.js'), 'utf8');
  const indirmeModulJs = fs.readFileSync(path.join(KOK, 'app', 'indirme-yonetici.js'), 'utf8');
  const xdgKullaniyor =
    /app\.getPath\('downloads'\)/.test(appJs) ||
    /app\.getPath\('downloads'\)/.test(indirmeModulJs) ||
    /indirmeDiziniBul/.test(indirmeModulJs);
  kk('main.js veya indirme modülü XDG downloads kullanıyor', xdgKullaniyor);
  kk('--appimage-info indirme satırı XDG diyor (sabit ~/Indirilenler DEMİYOR)',
    !/Indirilenler/i.test(info),
    xdgKullaniyor ? 'main.js XDG kullanıyor ama info ~/Indirilenler diyor' : '');

  // (d) çekmece menü öğeleri: info'da sayılanlar gerçekten kodda olmalı
  const cekmeceBas = appJs.indexOf("label: 'Göster'");
  const cekmeceSon = appJs.indexOf('Çıkış', cekmeceBas);
  const cekmece = appJs.slice(cekmeceBas, cekmeceSon > 0 ? cekmeceSon + 40 : cekmeceBas + 3000);
  for (const ad of ['Göster', 'Gizle', 'Hepsi Seç', 'Kes', 'Kopyala', 'Yapıştır', 'Çıkış']) {
    const infoDiyor = new RegExp(ad.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(info);
    const koddaVar = cekmece.includes(ad) || appJs.includes("label: '" + ad + "'");
    kk('çekmece öğesi "' + ad + '": info ile kod uyuşuyor',
      !infoDiyor || koddaVar, 'info sayıyor ama kodda yok');
  }
}

console.log('');
console.log(hata === 0 ? 'SONUÇ: SÜRÜM/ANAHTAR YER TUTUCULARI DOĞRU (' + (toplam - hata) + '/' + toplam + ')'
  : 'SONUÇ: ' + hata + ' HATA (' + (toplam - hata) + '/' + toplam + ')');
process.exit(hata === 0 ? 0 : 1);
