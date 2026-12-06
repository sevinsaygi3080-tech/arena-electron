#!/usr/bin/env node
// KANARY SINIFLANDIRMA TESTİ (v3.113)
//
// ÖLÇÜLEN BOŞLUK: kanarya "site bozuldu" (kırmızı) ile "ölçüm engellendi"
// (bot duvarı, IP itibarı) durumlarını AYIRMIYORDU. GitHub runner'ı arena.ai'ye
// 403 + "just a moment" alıyordu ve kanarya bunu "kanarya sustu (UYUMSUZ)"
// diye bildiriyordu — site çalışırken YANLIŞ uyumluluk sinyali.
//
// Bu test kanaryayı YEREL sunuculara karşı koşturur (ağ bağımsız):
//   /normal : 200 + 30 KB        → uyumlu        (çıkış 0)
//   /kucuk  : 200 + 50 bayt      → UYUMSUZ       (çıkış 1)  ← gerçek sinyal
//   /duvar  : 403 + "just a moment" → ÖLÇÜLEMEDİ  (çıkış 78)
//   /hata   : 500               → ÖLÇÜLEMEDİ    (çıkış 78)
//   /yok    : bağlantı yok      → ÖLÇÜLEMEDİ    (çıkış 78)
//
// Çıkış kodları ve "SONUÇ-DURUM:" satırı ölçülür — yalnız metin okunmaz.
'use strict';
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');

// ÖNEMLİ: kanarya ÇOCUK SÜREÇ olarak koşar ve spawn SENKRON OLSA sunucu
// aynı süreçte yanıt veremez (olay döngüsü bloklanır) → KİLİTLENME. Bu
// yüzden asenkron spawn kullanılır.
function kanaryaKos(env) {
  return new Promise((coz) => {
    const c = spawn('node', [kanarya], {
      env: Object.assign({}, process.env, env),
      encoding: 'utf8',
    });
    let cikti = '';
    c.stdout.on('data', (d) => { cikti += d; });
    c.stderr.on('data', (d) => { cikti += d; });
    const zamanAsimi = setTimeout(() => { try { c.kill('SIGKILL'); } catch { } }, 60000);
    c.on('close', (kod) => {
      clearTimeout(zamanAsimi);
      const durum = (cikti.match(/SONUÇ-DURUM: (\S+)/) || [])[1];
      coz({ kod, durum, cikti });
    });
  });
}

let gecen = 0, kalan = 0;
function kontrol(ad, kosul, ek) {
  if (kosul) { gecen += 1; console.log('  ✔ ' + ad); }
  else { kalan += 1; console.log('  ✘ ' + ad + (ek ? '  ' + ek : '')); }
}

const kanarya = path.join(__dirname, 'canary.js');

const sunucu = http.createServer((istek, yanit) => {
  const y = istek.url.split('?')[0];
  if (y === '/normal') {
    yanit.writeHead(200, { 'content-type': 'text/html' });
    yanit.end('<html><body>' + 'x'.repeat(30000) + '</body></html>');
  } else if (y === '/kucuk') {
    yanit.writeHead(200, { 'content-type': 'text/html' });
    yanit.end('<html><body>kucuk</body></html>');
  } else if (y === '/duvar') {
    yanit.writeHead(403, { 'content-type': 'text/html' });
    yanit.end('<html><head><title>Just a moment...</title></head><body>cf-challenge</body></html>');
  } else if (y === '/hata') {
    yanit.writeHead(500, { 'content-type': 'text/html' });
    yanit.end('hata');
  } else {
    yanit.writeHead(404); yanit.end('yok');
  }
});

sunucu.listen(0, '127.0.0.1', () => {
  const port = sunucu.address().port;
  const kok = 'http://127.0.0.1:' + port;

  const kos = (yol, ekOrtam) => kanaryaKos(Object.assign({
    ARENA_URL: kok + yol,
    CANARY_DENEME: '1',          // test hızlı olsun
  }, ekOrtam || {}));

  (async () => {
  console.log('1) Ölçülebilir durumlar');
  {
    const r = await kos('/normal');
    kontrol('normal sayfa → çıkış 0', r.kod === 0, 'kod: ' + r.kod + ' çıktı: ' + r.cikti.trim());
    kontrol('normal sayfa → durum=uyumlu', r.durum === 'uyumlu', String(r.durum));
    kontrol('normal sayfa → "uyumlu" dışında uyumsuzluk iddiası yok',
      !/UYUMSUZ/.test(r.cikti));
  }
  {
    const r = await kos('/kucuk');
    kontrol('küçük sayfa → çıkış 1 (GERÇEK uyumsuzluk sinyali)', r.kod === 1, 'kod: ' + r.kod);
    kontrol('küçük sayfa → durum=uyumsuz', r.durum === 'uyumsuz', String(r.durum));
    kontrol('küçük sayfa → "ölçülemedi" DEĞİL (ölçüm yapıldı)', !/ÖLÇÜLEMEDİ/.test(r.cikti));
  }

  console.log('2) Ölçülemeyen durumlar (bot duvarı / 5xx / ağ hatası)');
  {
    const r = await kos('/duvar');
    kontrol('bot duvarı → çıkış 78 (kırmızı DEĞİL)', r.kod === 78, 'kod: ' + r.kod);
    kontrol('bot duvarı → durum=olculemedi', r.durum === 'olculemedi', String(r.durum));
    kontrol('bot duvarı → "UYUMSUZ" DEMİYOR (yanlış ihbar yok)', !/UYUMSUZ/.test(r.cikti),
      r.cikti.trim().split('\n').slice(-2).join(' | '));
    kontrol('bot duvarı → "ölçülemedi" açıkça yazılıyor', /ÖLÇÜLEMEDİ/.test(r.cikti));
  }
  {
    const r = await kos('/hata');
    kontrol('HTTP 500 → çıkış 78', r.kod === 78, 'kod: ' + r.kod);
    kontrol('HTTP 500 → durum=olculemedi', r.durum === 'olculemedi', String(r.durum));
  }
  {
    // Kapalı port: bağlantı hatası
    const r = await kanaryaKos({ ARENA_URL: 'http://127.0.0.1:1/yok', CANARY_DENEME: '1' });
    kontrol('ağ hatası → çıkış 78', r.kod === 78, 'kod: ' + r.kod);
    kontrol('ağ hatası → durum=olculemedi', r.durum === 'olculemedi', String(r.durum));
  }

  console.log('3) Çıkış kodları sözleşmesi');
  {
    const kaynak = fs.readFileSync(kanarya, 'utf8');
    kontrol('0 = uyumlu sözleşmesi kaynakta', /process\.exit\(0\)/.test(kaynak));
    kontrol('1 = uyumsuz sözleşmesi kaynakta', /process\.exit\(1\)/.test(kaynak));
    kontrol('78 = ölçülemedi sözleşmesi kaynakta', /process\.exit\(78\)/.test(kaynak));
    kontrol('GitHub çıktısına durum yazılıyor', /GITHUB_OUTPUT/.test(kaynak));
    kontrol('adım özetine durum yazılıyor', /GITHUB_STEP_SUMMARY/.test(kaynak));
  }

  sunucu.close();
  console.log('');
  console.log(gecen + '/' + (gecen + kalan) + ' geçti');
  if (kalan > 0) { console.log('SONUÇ: ' + kalan + ' HATA'); process.exit(1); }
  console.log('SONUÇ: KANARY SINIFLANDIRMASI DOĞRU');
  })().catch((e) => { console.error('TEST ÇÖKTÜ: ' + (e && e.stack || e)); process.exit(1); });
});
