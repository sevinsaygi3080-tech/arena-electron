#!/usr/bin/env node
// =============================================================================
//  Bozma uygulayıcı: <hedef dosya> <bozma dosyası>
//
//  Bozma dosyası biçimi:  <aranacak metin>\n===KOY===\n<yerine konacak metin>
//  Aranacak metin bulunamazsa HATA verir (sessizce geçmez).
// =============================================================================
const fs = require('node:fs');

const [hedef, bozmaDosyasi] = process.argv.slice(2);
if (!hedef || !bozmaDosyasi) {
  console.error('Kullanım: bozma-uygula.js <hedef> <bozma dosyası>');
  process.exit(1);
}

const icerik = fs.readFileSync(hedef, 'utf8');
const bozma = fs.readFileSync(bozmaDosyasi, 'utf8');
const parcalar = bozma.split('\n===KOY===\n');
if (parcalar.length !== 2) {
  console.error('HATA: bozma dosyası biçimi yanlış (===KOY=== ayırıcısı yok)');
  process.exit(1);
}
const [ara, koy] = parcalar;
const eslesme = icerik.split(ara).length - 1;
if (eslesme === 0) {
  console.error('HATA: bozma hedefi dosyada bulunamadı (bozma yapılmadı)');
  console.error('  aranan: ' + ara.slice(0, 120));
  process.exit(1);
}
if (eslesme > 1) {
  console.error('HATA: bozma hedefi ' + eslesme + ' kez geçiyor (tek olmalı)');
  process.exit(1);
}
fs.writeFileSync(hedef, icerik.replace(ara, koy));
console.log('bozma uygulandı');
