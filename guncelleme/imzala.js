#!/usr/bin/env node
// =============================================================================
//  Arena AI — minisign uyumlu imzalayıcı (harici araç GEREKMEZ)
//
//  NEDEN VAR: guncelleme-imzala.sh minisign ikilisine bağımlıydı. Kullanıcının
//  makinesinde minisign kurulu değilse yerel güncelleme paketi HİÇ üretilemiyordu
//  ("uzak depo yok, yerel depo var" durumunda tek yol buydu). Uygulama imzayı
//  zaten Node crypto + saf JS BLAKE2b ile doğruluyor; imzalama da aynı yolu
//  kullanabilir. Bu dosya üretimle AYNI biçimi (minisign "Ed" imzası) yazar.
//
//  KULLANIM
//    node guncelleme/imzala.js <dosya> --yorum "surum:3.107.0"
//    node guncelleme/imzala.js <dosya> --yorum ... --cikti /yol/x.minisig
//    node guncelleme/imzala.js --dogrula <dosya> <imza> --genel anahtarlar/arena-ai.pub
//
//  Gizli anahtar: anahtarlar/arena-ai.key (minisign -G -W ile üretilmiş, şifresiz)
// =============================================================================
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const kripto = require('node:crypto');
const { blake2b512_saf } = require('./blake2b.js');

const BETIK_DIZINI = path.resolve(__dirname, '..');

function hata(mesaj) {
  process.stderr.write('[HATA] ' + mesaj + '\n');
  process.exit(1);
}

// minisign gizli anahtar dosyası: 2. satır base64 = "Ed" + keyid(8) + seed(+pk).
// Şifresiz (-W) anahtarda 32 baytlık seed, genel anahtarın son 32 baytıyla
// eşleşene kadar taranır (minisign biçiminde sabit bir ofset yok).
function anahtar_oku(gizliYol, genelYol) {
  if (!fs.existsSync(gizliYol)) hata('gizli anahtar yok: ' + gizliYol);
  const gizBlob = Buffer.from(fs.readFileSync(gizliYol, 'utf8').trim().split('\n')[1].trim(), 'base64');
  // minisign gizli anahtar dosyasında anahtar kimliği 2..10'da DEĞİL (o alan
  // sürüm/ayrılmış baytlar). Kimlik, genel anahtar dosyasının 2..10'undadır;
  // imza satırı da onu taşımak zorunda. ÖLÇÜLDÜ: giz[2..10]=0000423200000000,
  // pub[2..10]=bad61b9611764304 — eşleşmiyor.
  const genelYolEtkin = genelYol || path.join(BETIK_DIZINI, 'anahtarlar', 'arena-ai.pub');
  if (!fs.existsSync(genelYolEtkin)) hata('genel anahtar yok (anahtar kimliği için gerekli): ' + genelYolEtkin);
  const genelB64 = fs.readFileSync(genelYolEtkin, 'utf8').trim().split('\n')[1].trim();
  const pubBlob = Buffer.from(genelB64, 'base64');
  const pubPk = pubBlob.subarray(10);
  const anahtarKimligi = pubBlob.subarray(2, 10);
  for (let i = 0; i + 32 <= gizBlob.length; i++) {
    try {
      const der = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'),
        gizBlob.subarray(i, i + 32)]);
      const k = kripto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
      const d = kripto.createPublicKey(k).export({ format: 'der', type: 'spki' });
      const pk = d.subarray(d.length - 32);
      if (!pk.equals(pubPk)) continue;
      return { privateKey: k, keyid: anahtarKimligi, genelB64: genelB64 };
    } catch { }
  }
  hata('gizli anahtar çözümlenemedi (parolalı olabilir): ' + gizliYol);
}

function imzala(icerik, anahtar, yorum) {
  const ozet = blake2b512_saf(icerik);
  const imza = kripto.sign(null, ozet, anahtar.privateKey);
  const satir = Buffer.concat([Buffer.from('ED'), anahtar.keyid, imza]).toString('base64');
  const genel = kripto.sign(null, Buffer.concat([imza, Buffer.from(yorum, 'utf8')]), anahtar.privateKey);
  return ['untrusted comment: arena yerel yayin', satir, 'trusted comment: ' + yorum,
    genel.toString('base64'), ''].join('\n');
}

function dogrula(icerik, imzaMetni, genelB64) {
  const satirlar = String(imzaMetni).split('\n');
  if (satirlar.length < 4) return { gecerli: false, neden: 'imza biçimi bozuk' };
  const imzaBlob = Buffer.from(satirlar[1].trim(), 'base64');
  const genelBlob = Buffer.from(genelB64.trim(), 'base64');
  if (imzaBlob.length !== 74 || genelBlob.length !== 42) return { gecerli: false, neden: 'blok uzunluğu yanlış' };
  if (!imzaBlob.subarray(0, 2).toString().startsWith('ED')) return { gecerli: false, neden: 'algoritma ED değil' };
  if (!imzaBlob.subarray(2, 10).equals(genelBlob.subarray(2, 10))) return { gecerli: false, neden: 'anahtar kimliği uyuşmuyor' };
  const der = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), genelBlob.subarray(10)]);
  const acik = kripto.createPublicKey({ key: der, format: 'der', type: 'spki' });
  const imza = imzaBlob.subarray(10);
  if (!kripto.verify(null, blake2b512_saf(icerik), acik, imza)) return { gecerli: false, neden: 'imza doğrulanmadı' };
  const yorum = (satirlar[2] || '').replace(/^trusted comment: /, '');
  const genel = Buffer.from((satirlar[3] || '').trim(), 'base64');
  if (!kripto.verify(null, Buffer.concat([imza, Buffer.from(yorum, 'utf8')]), acik, genel)) {
    return { gecerli: false, neden: 'güvenilir yorum imzası doğrulanmadı' };
  }
  return { gecerli: true, yorum: yorum };
}

function argumanlar(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const p = argv[i];
    if (p === '--yorum') a.yorum = argv[++i];
    else if (p === '--cikti') a.cikti = argv[++i];
    else if (p === '--anahtar') a.anahtar = argv[++i];
    else if (p === '--genel') a.genel = argv[++i];
    else if (p === '--dogrula') a.dogrula = true;
    else a._.push(p);
  }
  return a;
}

if (require.main === module) {
  const a = argumanlar(process.argv.slice(2));
  if (a.dogrula) {
    const [dosya, imza] = a._;
    if (!dosya || !imza) hata('kullanım: --dogrula <dosya> <imza> --genel <pub>');
    const genel = a.genel || path.join(BETIK_DIZINI, 'anahtarlar', 'arena-ai.pub');
    const genelB64 = fs.readFileSync(genel, 'utf8').trim().split('\n')[1].trim();
    const s = dogrula(fs.readFileSync(dosya), fs.readFileSync(imza, 'utf8'), genelB64);
    if (!s.gecerli) hata('imza geçersiz: ' + s.neden);
    process.stdout.write('İMZA DOĞRU (' + s.yorum + ')\n');
    process.exit(0);
  }
  const dosya = a._[0];
  if (!dosya) hata('kullanım: imzala <dosya> --yorum "surum:1.2.3"');
  if (!a.yorum) hata('--yorum zorunlu (trusted comment)');
  const anahtar = anahtar_oku(a.anahtar || path.join(BETIK_DIZINI, 'anahtarlar', 'arena-ai.key'));
  const metin = imzala(fs.readFileSync(dosya), anahtar, a.yorum);
  const hedef = a.cikti || (dosya + '.minisig');
  fs.writeFileSync(hedef, metin, { mode: 0o644 });
  const kendi = dogrula(fs.readFileSync(dosya), metin, anahtar.genelB64);
  if (!kendi.gecerli) hata('üretilen imza kendi doğrulayıcımızdan geçmedi: ' + kendi.neden);
  process.stdout.write('imzalandı: ' + hedef + ' (' + a.yorum + ')\n');
}

module.exports = { anahtar_oku, imzala, dogrula };
