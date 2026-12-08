#!/usr/bin/env node
// =============================================================================
//  e2e-guncelleme.js — GÜNCELLEME AKIŞININ UÇTAN UCA SINAVI (ağ YOK, Docker YOK)
//
//  NEDEN VAR:
//    Birim testleri (test-cekirdek / test-guncelleme) saf fonksiyonları ölçüyor.
//    "Kullanıcı gerçekten güncellenebilir mi" sorusu hiç ölçülmedi: paket
//    diske iniyor mu, imza geçiyor mu, .part temizleniyor mu, eski dosya
//    .bak olarak korunuyor mu, bozulmuş paket MEVCUT kurulumu zedeleyebiliyor mu?
//    Ayrıca bugün yaşanan olay: üretilen AppImage, yamalı kaynak yerine
//    yamalanmamış kaynakla derlenmişti (çift yama uygulaması → .rej).
//    Bu test YAYILAN İKİLİYİ de denetler.
//
//  BU TEST KODU TAKLİT ETMEZ:
//    Akış fonksiyonları app/main.js'ten (yani sürülen dosyadan) AYIKLANIR ve
//    GERÇEK dosya sistemi üzerinde KOŞTURULUR. Doğrulayıcı da, yerleştirme de
//    üretime giden baytların kendisidir.
//
//  ÜÇ BÖLÜM:
//    A) mutlu yol + 8 saldırı senaryosu (test anahtarıyla)
//    B) ÜRETİM ANAHTARI: depodaki gizli anahtar, ikiliye gömülü anahtarı
//       kabul ettiriyor mu? (madde 1'in ölçümü — etki kanıtı)
//    C) ÜRETİLEN İKİLİ: squashfs-root varsa, paketlenmiş main.js denetlenir
//       (yamalar ikiliye ulaşmış mı, gömülü anahtar depodakiyle aynı mı)
//
//  KULLANIM: node guncelleme/testler/e2e-guncelleme.js
//           (testler/hepsi.sh, ARENA_E2E=1 ile çağırır)
// =============================================================================
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const kripto = require('node:crypto');

const KOK = path.resolve(__dirname, '..', '..');
let gecen = 0, kalan = 0, atlanan = 0;
const sunucu = [];
function kontrol(ad, kosul, ek) {
  if (kosul) { gecen++; console.log('  ✔ ' + ad); }
  else { kalan++; console.log('  ✘ ' + ad + (ek ? ' — ' + ek : '')); }
}
function not(ad) { atlanan++; console.log('  ○ ' + ad); }

// ---------------------------------------------------------------------------
// 0) app/main.js'ten ÜRETİM KODUNU AYIKLA
// ---------------------------------------------------------------------------
const mainYolu = path.join(KOK, 'app', 'main.js');
if (!fs.existsSync(mainYolu)) {
  console.log('  ✘ app/main.js yok — önce `node testler/kaynak-esitle.js`');
  console.log('SONUÇ: 0/1');
  process.exit(1);
}
const main = fs.readFileSync(mainYolu, 'utf8');

// Testin kendisinin dışarı yazmadığını kanıtlamak için ev dizinindeki
// .bashrc / .ssh imzası ÖLÇÜLÜR (traversal vakası referans noktası).
const KORUNAN = [path.join(os.homedir(), '.bashrc'), path.join(os.homedir(), '.profile')]
  .map((p) => { try { const s = fs.statSync(p); return { p, boy: s.size, mt: s.mtimeMs }; } catch { return { p, yok: true }; } });

// v3.113 — MODÜLERLEŞME: akış işlevlerinin bir kısmı artık app/main.js'te
// değil app/<modül>.js içinde (surum/blake2b/guncelleme-cekirdek/guncelleme-io).
// AYIKLAMA TEK DOSYAYA BAKMAZ; AppImage'e giren TÜM JS kaynaklarına bakar.
// Bu dosyalar da paketlenen baytların kendisidir — ölçüm gevşemedi.
const kaynakYardimci = require(path.join(KOK, 'testler', 'kaynak-yardimci.js'));
const kaynaklar = kaynakYardimci.kaynaklar();
kontrol('paketlenen kaynak sayısı >= 5 (modüller dahil)', kaynaklar.length >= 5,
  'bulunan: ' + kaynaklar.map((k) => k.ad).join(','));

function islev(ad) {
  // Kısa/çakışabilir adlar (G, sikistir, ekleG) YALNIZ blake2b.js'te aranır.
  const blakeAdlari = ['ekleG', 'G', 'sikistir', 'yerlesikDene', 'blake2b512_saf'];
  return kaynakYardimci.islev(ad, blakeAdlari.includes(ad) ? BLAKE : undefined);
}
const BLAKE = 'app/blake2b.js';
function sabit(ad) {
  // blake2b.js'te bazı durum değişkenleri `let` ile tanımlı (yerlesikDenendi…)
  return kaynakYardimci.sabit(ad, ad === 'v' || ad === 'mlo' || ad === 'mhi' ? BLAKE : undefined) ||
    (() => {
      for (const k of kaynaklar) {
        const b = k.src.indexOf('let ' + ad + ' = ');
        if (b < 0) continue;
        const nokta = k.src.indexOf(';', b);
        if (nokta > b) return k.src.slice(b, nokta + 1);
      }
      return null;
    })();
}

// v3.107 — BLAKE2b 32-bit lo/hi uygulaması: yardımcı işlevler ve çalışma
// alanları da ayıklanır (isimler değişti: IV → IVLO/IVHI, M64/dondur/cikti YOK).
// v3.111 — on_karsilastir: ön sürüm sıralaması (beta.2 < beta.10) ayrı
// işlev; ayıklanmazsa surum_karsilastir çalışma anında ReferenceError verir.
const ISLEVLERR = ['blake2b512_saf', 'minisign_dogrula', 'surum_coz',
  'on_karsilastir', 'surum_karsilastir', 'manifest_dogrula', 'guncelleme_karari',
  'guncelleme_kaynagi_oku', 'guncelleme_paketi_hazirla', 'guncelleme_atomik_yerlestir'];
// v3.113 — ADLAR GERÇEKLE EŞLEŞTİ: v3.107'de blake2b yeniden yazıldı
// (blakeDurum/blakeMlo/blakeMhi → v/mlo/mhi; blakeEkle/blakeG/blakeSikistir →
// ekleG/G/sikistir; "dondur" artık gömülü). Eski adlar yüzünden test yalnız
// ARENA_E2E=1 ile koştuğu için sessizce bayatlamıştı — ölçüm kaynağı gerçek.
const SABITLER = ['IVLO', 'IVHI', 'SIGMA', 'v', 'mlo', 'mhi', 'yerlesikDenendi', 'yerlesikVar'];
const ISLEV_EK = ['ekleG', 'G', 'sikistir', 'yerlesikDene'];

const parcalar = [];
for (const a of SABITLER) {
  const s = sabit(a);
  kontrol('kaynakta sabit var: ' + a, !!s);
  if (s) parcalar.push(s);
}
for (const a of ISLEVLERR.concat(ISLEV_EK)) {
  const s = islev(a);
  kontrol('kaynakta fonksiyon var: ' + a, !!s);
  if (s) parcalar.push(s);
}

// İkiliye gömülü genel anahtar (kaynak-esitle __ARENA_PUBKEY__'yi doldurur)
const gomme = /const ARENA_GENEL_ANAHTAR = '([^']+)';/.exec(main);
kontrol('gömülü genel anahtar app/main.js içinde', !!(gomme && /^RWS/.test(gomme[1])));
const GOMLU = gomme ? gomme[1] : '__YOK__';

// genel_anahtar_ayarla: guncelleme-io.js'in varsayılan anahtarı. Modül gerçek
// main.js'te olduğu gibi burada da açıkça ayarlanır (çağrı biçimleri aynı kalır).
const akis = new Function('fs', 'path', 'crypto', 'ARENA_GENEL_ANAHTAR',
  'let VARSAYILAN_ANAHTAR = "";\nfunction genel_anahtar_ayarla(a) { VARSAYILAN_ANAHTAR = String(a || ""); }\n' +
  'function genel_anahtar() { return VARSAYILAN_ANAHTAR; }\n' +
  parcalar.join('\n') +
  '\ngenel_anahtar_ayarla(ARENA_GENEL_ANAHTAR);' +
  '\nreturn { guncelleme_kaynagi_oku, guncelleme_paketi_hazirla, guncelleme_atomik_yerlestir,' +
  ' minisign_dogrula, manifest_dogrula, guncelleme_karari, blake2b512_saf, surum_coz };');

// ---------------------------------------------------------------------------
// minisign imzalama (ED şeması) — Node crypto ile, harici araç GEREKMEZ
// ---------------------------------------------------------------------------
function anahtarUret() {
  const cift = kripto.generateKeyPairSync('ed25519');
  const der = cift.publicKey.export({ format: 'der', type: 'spki' });
  const pk = der.subarray(der.length - 32);
  const keyid = kripto.randomBytes(8);
  const blob = Buffer.concat([Buffer.from('Ed'), keyid, pk]);
  return { privateKey: cift.privateKey, genelB64: blob.toString('base64') };
}
function imzala(icerik, anahtar, yorum) {
  const ozet = blake2bGecici(icerik);
  const imza = kripto.sign(null, ozet, anahtar.privateKey);
  const blob = Buffer.from(anahtar.genelB64, 'base64');
  const satir = Buffer.concat([Buffer.from('ED'), blob.subarray(2, 10), imza]).toString('base64');
  const genel = kripto.sign(null, Buffer.concat([imza, Buffer.from(yorum, 'utf8')]), anahtar.privateKey);
  return ['untrusted comment: arena e2e', satir, 'trusted comment: ' + yorum,
    genel.toString('base64'), ''].join('\n');
}
// blake2b-512: üretim kodunun kendi uygulaması (main.js'ten ayıklandı)
let _mod = null;
function mod() {
  if (!_mod) _mod = akis(fs, path, kripto, GOMLU);
  return _mod;
}
function blake2bGecici(icerik) { return mod().blake2b512_saf(icerik); }

// ---------------------------------------------------------------------------
// Senaryo kurulumu: "kurulu AppImage" + "yayın klasörü"
// ---------------------------------------------------------------------------
const gecici = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-e2e-'));
function temizle() { try { fs.rmSync(gecici, { recursive: true, force: true }); } catch { } }

function paketKur(opts) {
  // opts: { eski, yeni, surum, anahtar, manifestAnahtar, paketAdi, sha256,
  //         imzaliSurum, paketBoz, manifestBoz, imzaYaz }
  const kok = fs.mkdtempSync(path.join(gecici, 'vaka-'));
  const kurulu = path.join(kok, 'kurulu');
  const kaynak = path.join(kok, 'kaynak');
  fs.mkdirSync(kurulu, { mode: 0o700 });
  fs.mkdirSync(kaynak, { mode: 0o700 });
  const hedef = path.join(kurulu, 'ArenaAI-x86_64.AppImage');
  fs.writeFileSync(hedef, opts.eski, { mode: 0o755 });

  const dosyaAdi = opts.paketAdi || 'ArenaAI-x86_64.AppImage';
  // Manifest GÖSTERDİĞİ ad ile diskteki ad ayrılabilir: traversal vakasında
  // diskte güvenli bir ad tutulur, manifest'te tehlikeli ad yazar. Testin
  // kendisi asla geçici klasörün dışına yazmaz.
  const diskAdi = /[/\\]|\.\./.test(dosyaAdi) ? 'pakettenen.bin' : dosyaAdi;
  let govde = Buffer.from(opts.yeni);
  if (opts.paketBoz) govde[govde.length - 1] ^= 0xff;
  fs.writeFileSync(path.join(kaynak, diskAdi), govde);
  opts._diskAdi = diskAdi;

  const sha = opts.sha256 || kripto.createHash('sha256').update(opts.yeni).digest('hex');
  let manifest = { surum: opts.surum, dosya: dosyaAdi, sha256: sha };
  if (opts.manifestEk) Object.assign(manifest, opts.manifestEk);
  let metin = JSON.stringify(manifest, null, 2) + '\n';
  fs.writeFileSync(path.join(kaynak, 'guncelleme.json'), metin);

  if (opts.imzaYaz !== false) {
    const yorum = 'surum:' + (opts.imzaliSurum || opts.surum);
    fs.writeFileSync(path.join(kaynak, diskAdi + '.minisig'),
      imzala(govde, opts.anahtar, opts.paketYorum || yorum));
    fs.writeFileSync(path.join(kaynak, 'guncelleme.json.minisig'),
      imzala(Buffer.from(metin, 'utf8'), opts.manifestAnahtar || opts.anahtar,
        opts.manifestYorum || ('surum:' + opts.surum)));
  }
  if (opts.manifestBoz) {
    const bozuk = JSON.parse(metin);
    bozuk.surum = opts.manifestBoz;
    fs.writeFileSync(path.join(kaynak, 'guncelleme.json'), JSON.stringify(bozuk, null, 2) + '\n');
  }
  return { kok, kurulu, kaynak, hedef };
}

function kuruluOku(hedef) {
  try { return fs.readFileSync(hedef); } catch { return null; }
}
function partVar(kurulu) {
  return fs.readdirSync(kurulu).some((f) => f.endsWith('.part'));
}

// ===========================================================================
// A) TEST ANAHTARIYLA AKIŞ
// ===========================================================================
const a = anahtarUret();
const testMod = akis(fs, path, kripto, a.genelB64);
const ESKI = Buffer.from('ARENA-3.99.0-ESKI-'.repeat(400));
const YENI = Buffer.from('ARENA-3.100.0-YENI-'.repeat(400));

console.log('\n--- A1) Mutlu yol: imzalı paket kurulur, eski .bak olur ---');
{
  const s = paketKur({ eski: ESKI, yeni: YENI, surum: '3.100.0', anahtar: a });
  const r = testMod.guncelleme_kaynagi_oku(s.kaynak);
  kontrol('kaynak okundu (imzalı manifest)', r.durum === 'var', r.neden);
  const karar = testMod.guncelleme_karari('3.99.0', r.manifest);
  kontrol('3.99.0 → 3.100.0 = yeni', karar.durum === 'yeni', karar.durum);
  const h = testMod.guncelleme_paketi_hazirla(s.kaynak, r.manifest, s.kurulu);
  kontrol('paket doğrulandı (sha256 + minisign + imzalı sürüm)', h.basarili === true, h.neden);
  kontrol('.part üretildi ve hedef klasörde', !!h.gecici && h.gecici.endsWith('.part') &&
    fs.existsSync(h.gecici) && path.dirname(h.gecici) === s.kurulu);
  const y = testMod.guncelleme_atomik_yerlestir(h.gecici, s.hedef);
  kontrol('atomik yerleştirme başarılı', y.basarili === true, y.neden);
  kontrol('hedef artık YENİ baytlar', kuruluOku(s.hedef).equals(Buffer.from(YENI)));
  kontrol('eski sürüm .bak olarak korundu',
    fs.existsSync(s.hedef + '.bak') && kuruluOku(s.hedef + '.bak').equals(Buffer.from(ESKI)));
  kontrol('yerleştirmeden sonra .part kalmadı', !partVar(s.kurulu));
  kontrol('yerleştirilen dosya ÇALIŞTIRILABİLİR (0o755)',
    (fs.statSync(s.hedef).mode & 0o777) === 0o755,
    (fs.statSync(s.hedef).mode & 0o777).toString(8));
  kontrol('kaynak klasör bozulmadı (salt-okunur yayın gibi)',
    fs.readdirSync(s.kaynak).sort().join(',') ===
    'ArenaAI-x86_64.AppImage,ArenaAI-x86_64.AppImage.minisig,guncelleme.json,guncelleme.json.minisig');
}

console.log('\n--- A2) Saldırılar: hiçbiri mevcut kurulumu zedelememeli ---');
const saldirilar = [
  {
    ad: 'pakette 1 bayt bozuldu → sha256 reddeder',
    v: { paketBoz: true },
    beklenen: (m) => /sha256/.test(m.neden),
  },
  {
    ad: 'paket yabancı anahtarla imzalandı → minisign reddeder',
    v: { anahtarOverride: 'yabanci' },
    beklenen: (m) => /imza/.test(m.neden),
  },
  {
    ad: 'manifest imzasız → kaynak okunmaz',
    v: { imzaYaz: false },
    beklenen: (r) => r.durum !== 'var' && /imza/.test(r.neden || ''),
  },
  {
    ad: 'manifestte sürüm oynandı (imza eski baytlarda) → reddedilir',
    v: { manifestBoz: '9.9.9' },
    beklenen: (r) => r.durum !== 'var' && /manifest imzası/.test(r.neden || ''),
  },
  {
    ad: 'imzalı sürüm ≠ manifest sürümü → reddedilir',
    v: { imzaliSurum: '3.90.0' },
    beklenen: (m) => /imzalı sürüm|imza/.test(m.neden),
  },
  {
    ad: 'manifest dosya adında yol var (path traversal) → reddedilir',
    v: { paketAdi: '../../.bashrc' },
    beklenen: (r) => r.durum !== 'var' && /traversal|geçersiz/.test(r.neden || ''),
  },
  {
    ad: 'paket imzası (.minisig) eksik → reddedilir',
    v: { sadeceManifestImza: true },
    beklenen: (m) => /imza/.test(m.neden),
  },
  {
    ad: 'sha256 yanlış (başa takılan paket) → reddedilir',
    v: { sha256Override: 'e'.repeat(64) },
    beklenen: (m) => /sha256/.test(m.neden),
  },
];

for (const sal of saldirilar) {
  const s = paketKur({
    eski: ESKI, yeni: YENI, surum: '3.100.0',
    anahtar: a,
    manifestAnahtar: a,
    paketAdi: sal.v.paketAdi,
    imzaYaz: sal.v.imzaYaz,
    manifestBoz: sal.v.manifestBoz,
    imzaliSurum: sal.v.imzaliSurum,
    paketBoz: sal.v.paketBoz,
    sha256: sal.v.sha256Override,
  });
  if (sal.v.anahtarOverride === 'yabanci') {
    // paket imzasını yabancı anahtarla yeniden yaz (manifest imzası doğru kalsın)
    const b = anahtarUret();
    fs.writeFileSync(path.join(s.kaynak, 'ArenaAI-x86_64.AppImage.minisig'),
      imzala(fs.readFileSync(path.join(s.kaynak, 'ArenaAI-x86_64.AppImage')), b, 'surum:3.100.0'));
  }
  if (sal.v.sadeceManifestImza) {
    fs.unlinkSync(path.join(s.kaynak, 'ArenaAI-x86_64.AppImage.minisig'));
  }
  const r = testMod.guncelleme_kaynagi_oku(s.kaynak);
  let redNedeni = null, reddedildi = false;
  if (r.durum !== 'var') {
    reddedildi = sal.beklenen(r);
    redNedeni = r.neden;
  } else {
    const m = testMod.guncelleme_paketi_hazirla(s.kaynak, r.manifest, s.kurulu);
    if (!m.basarili) { reddedildi = sal.beklenen(m); redNedeni = m.neden; }
    else {
      // doğrulamayı geçtiyse yerleştirme YAPILMAZ (test bunu başarısız sayar)
      reddedildi = false; redNedeni = 'beklenmedik kabul';
    }
  }
  kontrol(sal.ad, reddedildi, redNedeni);
  if (sal.v.paketAdi) {
    // Traversal vakası: manifest tehlikeli adı gösterir; testin kendisi o adı
    // HİÇBİR YERE yazmaz (ne vaka klasörü dışına, ne ev dizinine).
    const kacis = path.resolve(s.kaynak, sal.v.paketAdi);
    kontrol('  ↳ test traversal adını diske YAZMADI',
      !fs.existsSync(kacis) && !kacis.startsWith(s.kok), kacis);
  }
  kontrol('  ↳ ' + sal.ad + ' : kurulum DOKUNULMAMIŞ', kuruluOku(s.hedef).equals(Buffer.from(ESKI)));
  kontrol('  ↳ ' + sal.ad + ' : .part bırakmadı', !partVar(s.kurulu));
}

console.log('\n--- A3) Sürüm kararları ---');
{
  const m = (surum) => ({ surum, dosya: 'x', sha256: 'a'.repeat(64) });
  kontrol('geriye düşürme reddedilir (eski)', testMod.guncelleme_karari('3.100.0', m('3.99.0')).durum === 'eski');
  kontrol('aynı sürüm kurulum istemez', testMod.guncelleme_karari('3.100.0', m('3.100.0')).durum === 'ayni');
  kontrol('ön sürüm → sürüm yükseltmesi görünür',
    testMod.guncelleme_karari('3.100.0-beta.1', m('3.100.0')).durum === 'yeni');
}

console.log('\n--- A4) Kaza durumları ---');
{
  // Çökmeden kalan .part: yeniden denemede üzerine yazılır, doğrulama ATLANMAZ
  const s = paketKur({ eski: ESKI, yeni: YENI, surum: '3.100.0', anahtar: a });
  const kirik = path.join(s.kurulu, 'ArenaAI-x86_64.AppImage.part');
  fs.writeFileSync(kirik, Buffer.from('YARIM KALMIŞ İNDİRME'));
  const r = testMod.guncelleme_kaynagi_oku(s.kaynak);
  const h = testMod.guncelleme_paketi_hazirla(s.kaynak, r.manifest, s.kurulu);
  kontrol('bayat .part overwrite edilir ve doğrulanır', h.basarili === true, h.neden);
  kontrol('bayat .part içeriği pakettir (kaza kalıntısı değil)',
    fs.readFileSync(kirik).equals(Buffer.from(YENI)));
  const y = testMod.guncelleme_atomik_yerlestir(h.gecici, s.hedef);
  kontrol('bayat .part sonrası yerleştirme temiz', y.basarili === true && !partVar(s.kurulu));

  // Hedef dizin yazılamıyorsa: orijinal korunmalı, .part çöpü kalmamalı
  const s2 = paketKur({ eski: ESKI, yeni: YENI, surum: '3.100.0', anahtar: a });
  fs.chmodSync(s2.kurulu, 0o500);
  const r2 = testMod.guncelleme_kaynagi_oku(s2.kaynak);
  const h2 = testMod.guncelleme_paketi_hazirla(s2.kaynak, r2.manifest, s2.kurulu);
  kontrol('yazılamayan hedefte hazırlama düşer (sessiz değil)', h2.basarili === false,
    h2.basarili ? 'kabul etti!' : h2.neden);
  fs.chmodSync(s2.kurulu, 0o700);
  kontrol('red sonrası kurulum dosyası aynen duruyor', kuruluOku(s2.hedef).equals(Buffer.from(ESKI)));

  // Yerleştirme hedefi yoksa (ilk kurulum) .bak üretmez, dosyayı koyar
  const s3 = paketKur({ eski: ESKI, yeni: YENI, surum: '3.100.0', anahtar: a });
  fs.unlinkSync(s3.hedef);
  const r3 = testMod.guncelleme_kaynagi_oku(s3.kaynak);
  const h3 = testMod.guncelleme_paketi_hazirla(s3.kaynak, r3.manifest, s3.kurulu);
  const y3 = testMod.guncelleme_atomik_yerlestir(h3.gecici, s3.hedef);
  kontrol('hedef yoksa da yerleşir', y3.basarili === true && kuruluOku(s3.hedef).equals(Buffer.from(YENI)));
  kontrol('hedef yokken sahte .bak üretmedi', !fs.existsSync(s3.hedef + '.bak'));
}

// ===========================================================================
// B) ÜRETİM ANAHTARI — depodaki gizli anahtar ikiliyi güncelleyebiliyor mu?
// ===========================================================================
console.log('\n--- B) Üretim anahtarı (offline / anahtarlar/) ---');
const pubYol = path.join(KOK, 'anahtarlar', 'arena-ai.pub');
// Gizli anahtar OFFLINE konumda (v3.111 sonrası); repo yolu yalnız legacy:
// sıra: GIZLI_ANAHTAR → XDG offline → anahtarlar/ (bulunursa WARN notu).
const gizYol = process.env.GIZLI_ANAHTAR
  ? fs.existsSync(process.env.GIZLI_ANAHTAR) ? process.env.GIZLI_ANAHTAR : null
  : [path.join(os.homedir(), '.local', 'share', 'arena-ai', 'anahtar', 'arena-ai.key'),
     path.join(KOK, 'anahtarlar', 'arena-ai.key')].find((p) => fs.existsSync(p)) || null;
if (gizYol && gizYol.includes(path.join(KOK, 'anahtarlar')))
  not('UYARI: gizli anahtar REPO İÇİNDE (' + gizYol + ') — offline konuma taşıyın.');
if (fs.existsSync(pubYol) && gizYol && fs.existsSync(gizYol)) {
  const pubBlob = Buffer.from(fs.readFileSync(pubYol, 'utf8').trim().split('\n')[1].trim(), 'base64');
  const pubPk = pubBlob.subarray(10);
  const gizBlob = Buffer.from(fs.readFileSync(gizYol, 'utf8').trim().split('\n')[1].trim(), 'base64');
  // minisign gizli anahtarı: "Ed" + imza(60?) ... seed konumu TÜRETİLEREK bulunur
  let seedOfset = -1;
  for (let i = 0; i + 32 <= gizBlob.length; i++) {
    try {
      const der = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'),
        gizBlob.subarray(i, i + 32)]);
      const k = kripto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
      const d = kripto.createPublicKey(k).export({ format: 'der', type: 'spki' });
      if (d.subarray(d.length - 32).equals(pubPk)) { seedOfset = i; break; }
    } catch { }
  }
  kontrol('gizli anahtar çözümlendi (sifresiz) ve pub ile AYNI çift', seedOfset >= 0,
    seedOfset < 0 ? 'seed bulunamadı — anahtar parolalı olabilir' : 'seed offset ' + seedOfset);
  kontrol('gömülü anahtar == depodaki genel anahtar', GOMLU === pubBlob.toString('base64'));

  if (seedOfset >= 0) {
    const der = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'),
      gizBlob.subarray(seedOfset, seedOfset + 32)]);
    const uretim = {
      privateKey: kripto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' }),
      genelB64: pubBlob.toString('base64'),
    };
    const s = paketKur({ eski: ESKI, yeni: YENI, surum: '3.100.0', anahtar: uretim });
    // DOĞRULAYICI: ikiliye gömülü anahtarı kullanan ÜRETİM kodu
    const uretimMod = akis(fs, path, kripto, GOMLU);
    const r = uretimMod.guncelleme_kaynagi_oku(s.kaynak);
    const h = r.durum === 'var'
      ? uretimMod.guncelleme_paketi_hazirla(s.kaynak, r.manifest, s.kurulu)
      : { basarili: false, neden: r.neden };
    kontrol('⚠ depodaki gizli anahtarla imzalanan paket İKİLİ TARAFINDAN KABUL EDİLİYOR',
      h.basarili === true, h.neden);
    not('Bu kabul, madde 1 (anahtar hijyeni) için ÖLÇÜLMÜŞ kanıttır: repoya erişimi ' +
      'olan herkes tüm kurulumlara güncelleme imzalayabilir. Test bunu kasıtlı olarak ölçer.');
  }
} else {
  not('anahtarlar/ yok — üretim anahtarı bölümü atlandı');
}

// ===========================================================================
// C) ÜRETİLEN İKİLİ — iki ayrı nesne, iki ayrı anlam
//   C1 STAGING (output/build/main.js): yer tutucu BİLEREK DURUYOR; anahtar
//      paketleme sırasında (Docker içinde) doldurulur. Burada ölçülecek şey
//      staging kopyasının kaynakla ANLAŞMASI, yoksa bayat klasörden paket çıkar.
//   C2 PAKET (squashfs-root içindeki main.js): gerçek ikilinin içeriği —
//      anahtar DOLMUŞ olmalı ve yamalar ikiliye ULAŞMIŞ olmalı.
//      Yoksa: çıkar (--appimage-extract) ya da atlandı de (sahte yeşil yok).
// ===========================================================================
console.log('\n--- C1) Staging kopyası (output/build/main.js) ---');
const staging = path.join(KOK, 'output', 'build', 'main.js');
if (fs.existsSync(staging)) {
  const st = fs.readFileSync(staging, 'utf8');
  kontrol('staging main.js okunabildi', st.length > 1000);
  kontrol('staging YER TUTUCUYU TAŞIYOR (doldurma paketlemede — tasarım)',
    st.includes('__ARENA_PUBKEY__'));
  // Kaynakla anlaşması: anahtar satırı normalize edilip karşılaştırılır.
  const norm = main.replace(/const ARENA_GENEL_ANAHTAR = '[^']+';/,
    "const ARENA_GENEL_ANAHTAR = '__ARENA_PUBKEY__';");
  // Ölçüldü: staging kopyası heredoc'tan türediği için sonda BİR BOŞ SATIR
  // fazladan taşıyor (251931 vs 251930). Bu masumdur; masum olmayan sondan
  // önceki her bayt farkıdır — o yüzden kıyas "tek fark sonda boşluk"a izin verir.
  const kes = (x) => x.replace(/\s+$/, '');
  kontrol('staging == app/main.js (anahtar satırı + sonda boşluk hariç)',
    kes(norm) === kes(st),
    norm.length + ' vs ' + st.length + ' bayt; içerik farkı: ' +
    (kes(norm) === kes(st) ? 'YOK (yalnız sonda boşluk)' : 'VAR — BAYAT STAGING'));
} else {
  not('output/build/main.js yok — C1 atlandı (derleme yapılıp yeniden koşulabilir)');
}

console.log('\n--- C2) Gerçek paket içeriği ---');
const PAKET_YOL = path.join('output', 'work', 'squashfs-root', 'usr', 'lib', 'arena-ai',
  'resources', 'app', 'main.js');
let pak = null, kaynakEtiket = null, pakDizin = null;
if (fs.existsSync(path.join(KOK, PAKET_YOL))) {
  pak = fs.readFileSync(path.join(KOK, PAKET_YOL), 'utf8');
  pakDizin = path.dirname(path.join(KOK, PAKET_YOL));
  kaynakEtiket = PAKET_YOL;
} else if (process.env.ARENA_E2E_AYIKLA === '1') {
  // AppImage'ı FUSE olmadan çıkar: --appimage-extract (267 MB, ~1 dk)
  const ai = path.join(KOK, 'output', 'ArenaAI-x86_64.AppImage');
  if (fs.existsSync(ai)) {
    const cp = require('node:child_process');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-ayikla-'));
    const r = cp.spawnSync('bash', ['-c', 'cd ' + JSON.stringify(tmp) + ' && ' +
      JSON.stringify(ai) + ' --appimage-extract >/dev/null 2>&1'], { shell: false });
    const yol = path.join(tmp, 'squashfs-root', 'usr', 'lib', 'arena-ai', 'resources', 'app', 'main.js');
    if (fs.existsSync(yol)) { pak = fs.readFileSync(yol, 'utf8'); pakDizin = path.dirname(yol); kaynakEtiket = 'AppImage (canlı çıkarım)'; }
    else { not('AppImage çıkarılamadı (çıkış ' + r.status + ') — C2 atlandı'); }
    process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { } });
  } else not('AppImage yok — C2 atlandı');
} else {
  not('Paketlenmiş main.js ortada değil (' + PAKET_YOL + ' yok) — C2 atlandı. ' +
    "AppImage'ı çıkarıp koş: ARENA_E2E_AYIKLA=1");
}
if (pak) {
  const pubB64 = fs.existsSync(pubYol)
    ? Buffer.from(fs.readFileSync(pubYol, 'utf8').trim().split('\n')[1].trim(), 'base64').toString('base64')
    : null;
  const pakGomme = /const ARENA_GENEL_ANAHTAR = '([^']+)';/.exec(pak);
  console.log('  kaynak: ' + kaynakEtiket);
  kontrol('paketlenmiş ikilide yer tutucu KALMAMIŞ', !!pakGomme && !pak.includes('__ARENA_PUBKEY__'));
  kontrol('paketlenmiş ikilinin anahtarı depodaki ile AYNI',
    !!pakGomme && !!pubB64 && pakGomme[1] === pubB64);
  // Bugünkü asıl olay: derleme, yamalı kaynağı taşımıyordu.
  // v3.111 — v3.102 (GitHub sürüm kararı) kontrolü KALDIRILDI: GitHub UYGULAMA
  // kanalı silindi (yama 32); artık kaldırma kanıtı aranıyor (diskriminatif:
  // eski ağaçta fonksiyonlar VAR → bu kontroller KIRILIR).
  kontrol('paketlenmiş ikilide v3.111 (GitHub kanalı kaldırma) var', /v3\.111/.test(pak));
  kontrol('paketlenmiş ikilide GitHub UYGULAMA kanalı YOK (fonksiyonlar silindi)',
    !/function guncelleme_github_denetle\(|function github_acik_mi\(/.test(pak));
  kontrol('paketlenmiş ikilide Electron çalışma zamanı kanalı DURUYOR (ARENA_ELECTRON_REPO)',
    pak.includes('ARENA_ELECTRON_REPO'));
  kontrol('paketlenmiş ikilide v3.103 (yeniden başlatma) var', /v3\.103/.test(pak));
  kontrol('paketlenmiş ikilide guncelleme_yeniden_baslat tanımlı',
    /function guncelleme_yeniden_baslat\(/.test(pak));
  kontrol('paketlenmiş ikilide $APPIMAGE yolu kullanılıyor', /process\.env\.APPIMAGE/.test(pak));
  // v3.118 — ÖLÇÜLEN SÜRÜKLENME: akış işlevleri v3.105'te app/guncelleme-io.js'e
  // TAŞINDI; bu blok hâlâ main.js'te `function guncelleme_kaynagi_oku(` arıyordu
  // → C2 yalnız ARENA_E2E_AYIKLA=1 ile koştuğu için aylarca bayat kaldı.
  // Artık paket içindeki TÜM uygulama JS'leri okunur (tek dosyaya bakılmaz).
  //
  // AYRICA ÖLÇÜLEN GERÇEK ÜRÜN HATASI: paketlenen indirme-yonetici.js, depodaki
  // app/indirme-yonetici.js'ten ESKİYDİ (12142 vs 12600 bayt; "menüden seçilen
  // indirme klasörü" bloğu pakette YOKTU). Bu yüzden iddia artık "kesit" değil,
  // PAKETLENEN DOSYALARIN KAYNAKLA BİREBİR AYNILIĞI.
  // pakDizin: iki okuma yolundan (work dizini / canlı çıkarım) birinde kurulur.
  const MODULLER = ['preload.js', 'indirme-yonetici.js', 'blake2b.js',
    'guncelleme-cekirdek.js', 'guncelleme-io.js', 'surum.js'];
  let pakTumu = pak;
  for (const f of MODULLER) {
    const yol = path.join(pakDizin, f);
    if (fs.existsSync(yol)) pakTumu += '\n' + fs.readFileSync(yol, 'utf8');
  }
  for (const f of ['guncelleme_kaynagi_oku', 'guncelleme_paketi_hazirla', 'guncelleme_atomik_yerlestir']) {
    kontrol('paketlenmiş ikilide ' + f + ' var (tüm JS dosyalarında)', pakTumu.includes('function ' + f + '('));
  }
  // v3.118 ÖLÇÜMÜ: ilk iddia bayt-eşitliğiydi ve YANLIŞ KIRMIZI verdi
  // ('12599 vs 12600 bayt', tek fark DOSYA SONU satır sonu): heredoc'tan üretilen
  // app/ kopyası satır sonuyla biter, paketleyici `cp` ettiği için paket sonu
  // yoktur. İçerik aynıdır. Doğru iddia: sondaki satır sonu dışında AYNI.
  const norm = (t) => t.replace(/[\r\n]+$/, '');
  for (const f of MODULLER) {
    const kaynakYol = path.join(KOK, 'app', f);
    const pakYol2 = path.join(pakDizin, f);
    const a = fs.existsSync(kaynakYol) ? fs.readFileSync(kaynakYol, 'utf8') : null;
    const b = fs.existsSync(pakYol2) ? fs.readFileSync(pakYol2, 'utf8') : null;
    kontrol('paketlenen ' + f + ' kaynakla AYNI (satır sonu hariç)', !!a && !!b && norm(a) === norm(b),
      !a ? 'kaynak yok' : (!b ? 'pakette yok' : (a.length + ' vs ' + b.length + ' bayt')));
  }
  // main.js: derleme yer tutucuları GERÇEK değerlerle değiştirir → iddia,
  // "yer tutucular doldurulmuş kaynak == paket" (sondaki boş satır normalize).
  const alan = (re) => { const m = re.exec(pak); return m ? m[1] : null; };
  const anahtarId = alan(/const ARENA_AYNA_MANIFEST_ID = '([^']*)';/);
  const imzaId = alan(/const ARENA_AYNA_MANIFEST_IMZA_ID = '([^']*)';/);
  const eRepo = alan(/const ARENA_ELECTRON_REPO = process\.env\.ARENA_ELECTRON_REPO \|\| '([^']*)';/);
  let beklenen = main;
  if (anahtarId !== null) beklenen = beklenen.split('__ARENA_AYNA_MANIFEST_ID__').join(anahtarId);
  if (imzaId !== null) beklenen = beklenen.split('__ARENA_AYNA_MANIFEST_IMZA_ID__').join(imzaId);
  if (eRepo !== null) beklenen = beklenen.split('__ARENA_ELECTRON_REPO__').join(eRepo);
  const kirp = (t) => t.replace(/\s+$/, '');
  kontrol('app/main.js ile paketlenmiş main.js BİREBİR AYNI (yer tutucular doldurulmuş)',
    kirp(beklenen) === kirp(pak),
    kirp(beklenen).length + ' vs ' + kirp(pak).length + ' bayt');}

temizle();
// Dışa yazım denetimi: test süresince ~/.bashrc DEĞİŞMEMELİ (traversal hedefi).
{
  const bashrc = path.join(os.homedir(), '.bashrc');
  const once = KORUNAN.find((k) => k.p === bashrc) || { yok: true };
  let simdi = null;
  try { const s = fs.statSync(bashrc); simdi = { boy: s.size, mt: s.mtimeMs }; } catch { }
  const ayni = (once.yok && !simdi) ||
    (!once.yok && simdi && simdi.boy === once.boy && simdi.mt === once.mt);
  kontrol('test ev dizinine dokunmadı (~/.bashrc)', ayni, bashrc);
}
console.log('\nSONUÇ: ' + gecen + '/' + (gecen + kalan) +
  (atlanan ? ' (' + atlanan + ' not/atlandı)' : ''));
process.exit(kalan === 0 ? 0 : 1);
