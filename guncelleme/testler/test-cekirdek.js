#!/usr/bin/env node
// guncelleme/cekirdek.js davranış testleri: semver, manifest, BLAKE2b-512.
'use strict';
const path = require('node:path');
const cekirdek = require(path.join(__dirname, '..', 'cekirdek.js'));
let gecen = 0;
let kalan = 0;
function kontrol(ad, kosul) {
  if (kosul) { gecen += 1; console.log('✔ ' + ad); }
  else { kalan += 1; console.log('✘ ' + ad); }
}
const BOS_BEK = '786a02f742015903c6c6fd852552d272912f4740e15847618a86e217f71f5419d25e1031afee585313896444934eb04b903a685b1448b755d56f701afe9be2ce';
const ABC_BEK = 'ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d17d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923';
kontrol('blake2b512 boş girdi', cekirdek.blake2b512_saf(Buffer.alloc(0)).toString('hex') === BOS_BEK);
kontrol('blake2b512 abc', cekirdek.blake2b512_saf(Buffer.from('abc')).toString('hex') === ABC_BEK);
kontrol('blake2b512 128 bayt', cekirdek.blake2b512_saf(Buffer.alloc(128, 0x61)).length === 64);
try {
  const kripto = require('node:crypto');
  const ornek = Buffer.from('arena-ai guncelleme cekirdegi testi 1234567890');
  kontrol('blake2b512 Node ile birebir', cekirdek.blake2b512_saf(ornek).toString('hex') === kripto.createHash('blake2b512').update(ornek).digest('hex'));
} catch (e) { console.log('NOT: Node blake2b512 yok (' + e.message + ')'); }
kontrol('beta.9 < beta.10', cekirdek.surum_karsilastir('1.0.0-beta.9', '1.0.0-beta.10') === -1);
kontrol('3.98.0 > 3.97.0', cekirdek.surum_karsilastir('3.98.0', '3.97.0') === 1);
kontrol('sürüm > ön sürüm', cekirdek.surum_karsilastir('1.0.0', '1.0.0-beta.1') === 1);
kontrol('v ön eki eşit', cekirdek.surum_karsilastir('v1.2.3', '1.2.3') === 0);
kontrol('geçersiz sürüm -> null', cekirdek.surum_karsilastir('1.0', '1.0.0') === null);
const SHA = 'a'.repeat(64);
kontrol('manifest geçerli', cekirdek.manifest_dogrula({ surum: '3.99.0', dosya: 'arena.zip', sha256: SHA }).gecerli === true);
kontrol('path traversal reddedilir', cekirdek.manifest_dogrula({ surum: '3.99.0', dosya: '../arena.zip', sha256: SHA }).gecerli === false);
kontrol('alt dizin reddedilir', cekirdek.manifest_dogrula({ surum: '3.99.0', dosya: 'a/arena.zip', sha256: SHA }).gecerli === false);
kontrol('kısa sha256 reddedilir', cekirdek.manifest_dogrula({ surum: '3.99.0', dosya: 'arena.zip', sha256: 'abc' }).gecerli === false);
kontrol('geçersiz sürüm reddedilir', cekirdek.manifest_dogrula({ surum: 'uc', dosya: 'arena.zip', sha256: SHA }).gecerli === false);
const m = { surum: '3.99.0' };
kontrol('yeni sürüm -> yeni', cekirdek.guncelleme_karari('3.98.0', m).durum === 'yeni');
kontrol('sürüm düşürme -> eski', cekirdek.guncelleme_karari('4.0.0', m).durum === 'eski');
kontrol('aynı sürüm -> ayni', cekirdek.guncelleme_karari('3.99.0', m).durum === 'ayni');
kontrol('geçersiz mevcut -> gecersiz', cekirdek.guncelleme_karari('x', m).durum === 'gecersiz');
console.log('SONUÇ: ' + gecen + '/' + (gecen + kalan));
process.exit(kalan === 0 ? 0 : 1);
