#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const kok = path.resolve(__dirname, '..');
const surum = process.argv[2];
const baslik = process.argv[3] || 'Sürüm yükseltmesi';

if (!/^\d+\.\d+\.\d+$/.test(surum || '')) {
  console.error('Kullanım: node scripts/surum-yukselt.js X.Y.Z "başlık"');
  process.exit(1);
}

function yaz(yol, icerik) {
  fs.writeFileSync(yol, icerik);
  console.log('güncellendi: ' + path.relative(kok, yol));
}

const paketYolu = path.join(kok, 'app', 'package.json');
const paket = JSON.parse(fs.readFileSync(paketYolu, 'utf8'));
paket.version = surum;
yaz(paketYolu, JSON.stringify(paket, null, 2) + '\n');

const betikYolu = path.join(kok, 'arena-ai-appimage.sh');
const betik = fs.readFileSync(betikYolu, 'utf8');
const yeniBetik = betik.replace(/BETIK_SURUM="[^"]+"/, 'BETIK_SURUM="' + surum + '"');
if (yeniBetik === betik) {
  console.error('BETIK_SURUM satırı bulunamadı');
  process.exit(1);
}
yaz(betikYolu, yeniBetik);

const changelogYolu = path.join(kok, 'CHANGELOG.md');
let changelog = fs.readFileSync(changelogYolu, 'utf8');
if (!changelog.includes('## [' + surum + ']')) {
  const gun = new Date().toISOString().slice(0, 10);
  const ek = '## [' + surum + '] — ' + gun + '\n### ' + baslik + '\n\n';
  const ayrac = changelog.indexOf('\n');
  changelog = changelog.slice(0, ayrac + 1) + '\n' + ek + changelog.slice(ayrac + 1).replace(/^\n+/, '');
  yaz(changelogYolu, changelog);
}

const durumYolu = path.join(kok, 'yamalar', 'DURUM.json');
if (fs.existsSync(durumYolu)) {
  const durum = JSON.parse(fs.readFileSync(durumYolu, 'utf8'));
  for (const dosya of Object.keys(durum.dosyalar || {})) {
    const yol = path.join(kok, dosya);
    if (!fs.existsSync(yol)) continue;
    const icerik = fs.readFileSync(yol);
    durum.dosyalar[dosya].boyut = icerik.length;
    durum.dosyalar[dosya].md5 = crypto.createHash('md5').update(icerik).digest('hex');
  }
  durum.tarih = new Date().toISOString();
  yaz(durumYolu, JSON.stringify(durum, null, 2) + '\n');
}
