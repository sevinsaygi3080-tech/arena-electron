#!/usr/bin/env node
// =============================================================================
//  ÜRETİLEN İÇ DOSYALARIN SÖZDİZİMİ (v3.40)
//
//  Neden bu test var: paketleme betiği kendi içinde 8 dosya ÜRETİYOR
//  (AppRun, paketle.sh, Dockerfile, main.js, preload.js, .desktop, ...).
//  Bu üretim sırasında iki kez kırıldı:
//    • v3.38: AppRun 47. satırda iç içe çift tırnak  → paketleme 5. adımda düştü
//    • v3.39: paketle.sh 271. satır                 → Python bloğu kapanışı yutuldu
//  Bu test, üretilen her dosyayı çıkarıp GERÇEKTEN sözdizimi denetiminden geçirir.
// =============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const os = require('node:os');

const betik = path.join(__dirname, '..', 'arena-ai-appimage.sh');
const b = fs.readFileSync(betik, 'utf8');

// heredoc ile üretilen dosyalar: etiket -> tür
const DOSYALAR = {
  PAKET: 'sh',       // ana olarak calisir
  DOCKERFILE: 'sh',  // Dockerfile (RUN satirlari kabuk)
  PAKETLE: 'sh',
  APPRUN: 'sh',
  MAINJS: 'js',
  PRELOAD: 'js',
  SUNUCUJS: 'js',
  DESKTOP: 'desktop',
};

let hata = 0;
const kk = (ad, ok, ek) => {
  if (!ok) hata++;
  console.log((ok ? '  ✔ ' : '  ✘ ') + ad + (ok ? '' : '  ' + (ek || '')));
};

const gecici = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-ic-'));

for (const [etiket, tur] of Object.entries(DOSYALAR)) {
  const isaret = `<<'${etiket}'\n`;
  const bas = b.indexOf(isaret);
  if (bas < 0) { kk(etiket + ' heredoc bulundu', false, '(yok)'); continue; }
  const govdeBas = bas + isaret.length;
  const govdeSon = b.indexOf('\n' + etiket + '\n', govdeBas);
  if (govdeSon < 0) { kk(etiket + ' heredoc kapandı', false, '(kapanis yok)'); continue; }
  const govde = b.slice(govdeBas, govdeSon);

  const yol = path.join(gecici, etiket.toLowerCase());
  fs.writeFileSync(yol, govde);

  // boş olmamalı
  if (govde.trim().length === 0) { kk(etiket + ' boş değil', false); continue; }

  if (tur === 'sh') {
    let ok = true, cikti = '';
    try {
      execFileSync('bash', ['-n', yol], { stdio: 'pipe' });
    } catch (e) {
      ok = false;
      cikti = String(e.stderr || e.message).split('\n')[0];
    }
    kk(etiket + ' kabuk sözdizimi (' + govde.split('\n').length + ' satır)', ok, cikti);
  } else if (tur === 'js') {
    let ok = true, cikti = '';
    try {
      execFileSync(process.execPath, ['--check', yol], { stdio: 'pipe' });
    } catch (e) {
      ok = false;
      cikti = String(e.stderr || e.message).split('\n').slice(0, 2).join(' ');
    }
    kk(etiket + ' JS sözdizimi (' + govde.split('\n').length + ' satır)', ok, cikti);
  } else if (tur === 'desktop') {
    kk(etiket + ' [Desktop Entry] ile başlıyor', govde.trimStart().startsWith('[Desktop Entry]'));
    kk(etiket + ' Exec satırı var', /^Exec=/m.test(govde));
    kk(etiket + ' Icon satırı var', /^Icon=/m.test(govde));
  }
}

// --- özel: AppRun gerçekten çalışıyor mu (--appimage-info) ---
{
  const yol = path.join(gecici, 'apprun-calistir');
  const bas = b.indexOf("<<'APPRUN'\n");
  if (bas >= 0) {
    const gb = bas + "<<'APPRUN'\n".length;
    const gs = b.indexOf('\nAPPRUN\n', gb);
    fs.writeFileSync(yol, b.slice(gb, gs));
    // sahte AppDir: electron ikilisi yerinde olsun
    const sahte = path.join(gecici, 'sahte-appdir');
    fs.mkdirSync(path.join(sahte, 'usr', 'lib', 'arena-ai'), { recursive: true });
    fs.writeFileSync(path.join(sahte, 'usr', 'lib', 'arena-ai', 'electron'), '#!/bin/sh\necho sahte\n', { mode: 0o755 });
    const calistir = path.join(sahte, 'AppRun');
    fs.copyFileSync(yol, calistir);
    fs.chmodSync(calistir, 0o755);
    let ok = true, cikti = '';
    try {
      cikti = execFileSync('sh', [calistir, '--appimage-info'], { encoding: 'utf8', stdio: 'pipe' });
    } catch (e) {
      ok = false;
      cikti = String(e.stderr || e.message);
    }
    kk('AppRun --appimage-info GERÇEKTEN çalışıyor', ok && cikti.includes('Arena AI (Electron)'),
      (cikti || '').split('\n')[0].slice(0, 100));
    kk('AppRun çıktısında "Bu sayfayı yenile" açıklaması var', /Bu sayfayi yenile/.test(cikti));
  }
}

try { fs.rmSync(gecici, { recursive: true, force: true }); } catch { }

console.log('');
const toplam = 21;
console.log(hata === 0 ? 'SONUÇ: ÜRETİLEN DOSYALARIN HEPSİ TEMİZ (' + (toplam - hata) + '/' + toplam + ')'
  : 'SONUÇ: ' + hata + ' HATA (' + (toplam - hata) + '/' + toplam + ')');
process.exit(hata === 0 ? 0 : 1);
