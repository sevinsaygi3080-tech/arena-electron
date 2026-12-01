#!/usr/bin/env node
// =============================================================================
//  TUZAK TESTİ (v3.49) — dış incelemede bulunan 3 gerçek açık
//
//  Bu açıklar BAĞIMSIZ bir incelemeden geldi ve KODUMDA DOĞRULANDI:
//    1. arena-disar-ac: → harici_ac() şema denetimi YOKTU
//       (`file:`, `smb:`, `ms-msdt:` işletim sistemi işleyicisine gidiyordu)
//    2. giris_adresi_mi() yol kuralı HER host için geçerliydi
//       (https://saldirgan.example/sign-in/google "giriş" sayılıyordu)
//    3. AppRun çökmede (137/139/1) --no-sandbox ile İKİNCİ kez başlatıyordu
//
//  Her biri GERÇEK fonksiyon çalıştırılarak ölçülür.
// =============================================================================
const fs = require('node:fs');
const path = require('node:path');

const kHam = fs.readFileSync(path.join(__dirname, '..', 'app', 'main.js'), 'utf8');
function ayikla(m) {
  return String(m).split('\n').map(function (s) {
    let t = null;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (t) { if (c === '\\' && t !== '`') { i++; continue; } if (c === t) t = null; }
      else if (c === '"' || c === "'" || c === '`') t = c;
      else if (c === '/' && s[i + 1] === '/') return s.slice(0, i);
    }
    return s;
  }).join('\n');
}
const k = ayikla(kHam);
const b = fs.readFileSync(path.join(__dirname, '..', 'arena-ai-appimage.sh'), 'utf8');

function al(ad) {
  const i = k.indexOf('function ' + ad + '(');
  if (i < 0) return null;
  let d = 0;
  for (let j = k.indexOf('{', i); j < k.length; j++) {
    if (k[j] === '{') d++; else if (k[j] === '}') { d--; if (d === 0) return k.slice(i, j + 1); }
  }
  return null;
}

let hata = 0, toplam = 0;
const kk = (ad, ok, ek) => {
  toplam++;
  if (!ok) hata++;
  console.log((ok ? '  ✔ ' : '  ✘ ') + ad + (ok ? '' : '  ' + (ek || '')));
};

// =============================================================================
// 1) HARİCİ AÇMA — tek koruma noktası
// =============================================================================
console.log('  --- 1) harici tarayıcı açma ---');
{
  const guvenliFn = al('guvenli_adres_mi');
  // bağımlı sabiti kaynaktan al (uydurma değer KULLANILMAZ)
  const protokolSatiri = (k.match(/const GUVENLI_PROTOKOLLER\s*=\s*\[[^\]]*\];/) || [''])[0];
  kk('GUVENLI_PROTOKOLLER kaynaktan okundu', protokolSatiri.length > 0, '(bulunamadı)');
  const hariciFn = al('harici_ac');
  kk('guvenli_adres_mi var', !!guvenliFn);
  kk('harici_ac var', !!hariciFn);

  // harici_ac GERÇEKTEN guvenli_adres_mi çağırıyor mu
  kk('harici_ac şema denetimi YAPIYOR', /guvenli_adres_mi\s*\(/.test(hariciFn || ''));
  kk('harici_ac reddedince openExternal ÇAĞIRMIYOR',
    /if\s*\(\s*!guvenli_adres_mi\([\s\S]{0,200}return/.test(hariciFn || ''));
  kk('harici_ac reddi günlüğe yazıyor', /gl\([\s\S]{0,80}REDDEDİLDİ/.test(hariciFn || ''));

  // arena-disar-ac yolları önden de denetliyor mu
  const d1 = k.slice(k.indexOf("if (hedef.startsWith('arena-disar-ac:'))"));
  kk('yönlendirme dalı şema ön denetimi yapıyor',
    /guvenli_adres_mi\(cozulen\)/.test(d1));
  kk('yardım dalı şema ön denetimi yapıyor', /guvenli_adres_mi\(cozulen2\)/.test(d1));
  kk('decode güvenli sarmalayıcı kullanılıyor (çökme yok)', /coz_try\(/.test(k));
  kk('çıplak decodeURIComponent KALMADI',
    !/harici_ac\(decodeURIComponent/.test(k), 'çıplak decode kaldı');

  // GERÇEK çalıştırma: harici_ac'yi sahte shell ile dene
  const cozFn = al('coz_try');
  const fnSablon = new Function('shell', 'gl', 'sayac', 'guvenli_adres_mi', 'coz_try',
    (hariciFn || '') + '\nreturn harici_ac;');
  // guvenli_adres_mi'yi gerçek kaynaktan al
  const gv = new Function(protokolSatiri + '\n' + guvenliFn + '\nreturn guvenli_adres_mi;')();
  const coz = new Function(cozFn + '\nreturn coz_try;')();

  const denemeler = [
    ['https://arena.ai/', true],
    ['http://127.0.0.1:8099/', true],
    ['file:///etc/passwd', false],
    ['smb://saldirgan/paylasim', false],
    ['javascript:alert(1)', false],
    ['ms-msdt:/id', false],
    ['data:text/html,<b>x</b>', false],
    ['chrome://settings', false],
  ];
  for (const [adres, kabulEdilmeli] of denemeler) {
    const acilan = [];
    const shell = { openExternal: (u) => { acilan.push(u); return Promise.resolve(); } };
    const f = fnSablon(shell, () => {}, { hariciAcildi: 0 }, gv, coz);
    f(adres, 'test');
    const kabul = acilan.length > 0;
    kk((kabulEdilmeli ? 'AÇILIR   ' : 'ENGELLENİR') + '  ' + adres,
      kabul === kabulEdilmeli, '(açılan: ' + acilan.length + ')');
  }
}

// =============================================================================
// 2) GİRİŞ TESPİTİ — yol kuralı yalnız arena.ai
// =============================================================================
console.log('  --- 2) giriş adresi tespiti ---');
{
  const gFn = al('giris_adresi_mi');
  const aFn = al('arena_adresi_mi');
  kk('giris_adresi_mi var', !!gFn);
  kk('arena_adresi_mi var', !!aFn);
  kk('yol kuralı arena_adresi_mi ile birlikte kullanılıyor',
    /arena_adresi_mi\(adres\)[\s\S]{0,120}sign-in/.test(gFn || ''));

  const liste = (k.match(/GIRIS_IZINLI\s*=\s*(\[[^\]]*\])/) || [, '[]'])[1];
  const src = aFn + '\n' + gFn + '\nreturn giris_adresi_mi;';
  const fn = new Function('GIRIS_IZINLI', src)(JSON.parse(liste.replace(/'/g, '"')));

  const bekle = [
    ['https://arena.ai/sign-in/google', true],
    ['https://web.arena.ai/sign-in/email', true],
    ['https://accounts.google.com/signin/v2/identifier', true],
    ['https://saldirgan.example/sign-in/google', false],
    ['https://evil.example/sign-in/email', false],
    ['https://kotu-site.net/sign-in/google', false],
    ['https://arena.ai.evil.example/sign-in/google', false],
    ['https://evil-arena.ai/sign-in/google', false],
  ];
  for (const [adres, bekl] of bekle) {
    const g = fn(adres);
    kk((bekl ? 'GİRİŞ ' : 'RED   ') + '  ' + adres, g === bekl, '(sonuç: ' + (g ? 'giriş' : 'red') + ')');
  }
}

// =============================================================================
// 3) SANDBOX — çökmede yeniden başlatma YOK  (GERÇEK ÇALIŞTIRMA)
//
//  Regex ile "bakıyorum" demek yetmez: blok SAHTE bir Electron ile koşulur,
//  kaç kez çağrıldığı ve --no-sandbox geçip geçmediği SAYILIR.
// =============================================================================
console.log('  --- 3) AppRun sandbox kararı (sahte Electron ile gerçek koşu) ---');
{
  const isaret = "<<'APPRUN'\n";
  const bas = b.indexOf(isaret);
  const son = b.indexOf('\nAPPRUN\n', bas + isaret.length);
  const apprun = bas >= 0 && son > bas ? b.slice(bas + isaret.length, son) : '';
  kk('AppRun çıkarıldı', apprun.length > 1000, '(' + apprun.length + ' karakter)');

  const os = require('node:os');
  const yol = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-tuzak-'));
  const appdir = path.join(yol, 'appdir');
  fs.mkdirSync(path.join(appdir, 'usr/lib/arena-ai/resources/app'), { recursive: true });
  const cagri = path.join(yol, 'cagri.log');
  const sahte = path.join(yol, 'sahte-electron');
  fs.writeFileSync(sahte, '#!/bin/bash\necho "CAGRILDI|$*" >> ' + cagri + '\nexit ${SAHTE_KOD:-0}\n');
  fs.chmodSync(sahte, 0o755);

  // sandbox karar bloğu: "SANDBOX_KULLAN=1" ... son çağrının kod=$?'ından sonraki fi
  // NOT: kesme NOKTASI bash -n ile DOĞRULANIR — eksik fi sessizce yanlış test üretmesin.
  const b1 = apprun.indexOf('SANDBOX_KULLAN=1');
  let blok = '';
  if (b1 >= 0) {
    const sonKod = apprun.indexOf('kod=$?', apprun.indexOf('else', b1) + 200);
    const kapanis = apprun.indexOf('\nfi', sonKod);
    if (sonKod > b1 && kapanis > sonKod) blok = apprun.slice(b1, kapanis + 3);
  }
  {
    const deneme = path.join(require('node:os').tmpdir(), 'arena-blok-' + process.pid + '.sh');
    fs.writeFileSync(deneme, blok);
    const rn = require('node:child_process').spawnSync('bash', ['-n', deneme], { encoding: 'utf8' });
    fs.rmSync(deneme, { force: true });
    kk('sandbox bloğu çıkarıldı ve SÖZDİZİMİ GEÇERLİ',
      blok.length > 300 && rn.status === 0,
      '(' + blok.length + ' karakter' + (rn.status !== 0 ? ', bash -n: ' + rn.stderr.trim() : '') + ')');
  }

  const blokDosya = path.join(yol, 'blok.sh');
  fs.writeFileSync(blokDosya, blok);

  const kos = (kod, ek) => {
    fs.writeFileSync(cagri, '');
    const r = require('node:child_process').spawnSync('bash', ['-c',
      'OZONE=""; ELECTRON=' + sahte + '; APPDIR=' + appdir + '; ' + (ek || '') +
      ' source ' + blokDosya + '; echo "CIKIS=$kod"'], {
      env: Object.assign({}, process.env, { SAHTE_KOD: String(kod) }), encoding: 'utf8'
    });
    return fs.readFileSync(cagri, 'utf8').trim().split('\n').filter(Boolean);
  };

  const olcekGerek = (c) => c.length === 1;   // TEK çağrı şartı
  for (const kod of [0, 1, 137, 139, 130]) {
    const c = kos(kod);
    const nsb = c.filter((x) => x.includes('--no-sandbox')).length;
    kk('çıkış kodu ' + kod + ' -> tek başlatma, --no-sandbox YOK',
      olcekGerek(c) && nsb === 0, '(' + c.length + ' çağrı, ' + nsb + ' sandboxsuz)');
  }

  // ARENA_SANDBOX=0 zorla kapatma gerçekten işliyor mu
  {
    const c = kos(0, 'ARENA_SANDBOX=0;');
    kk('ARENA_SANDBOX=0 -> sandbox KAPALI (tek çağrı)',
      c.length === 1 && c[0].includes('--no-sandbox'), c.join(' | '));
  }
  {
    const c = kos(0, 'ARENA_SANDBOX=1;');
    kk('ARENA_SANDBOX=1 -> sandbox AÇIK (tek çağrı)',
      c.length === 1 && !c[0].includes('--no-sandbox'), c.join(' | '));
  }

  // kaçış kapısı yok: blokta döngü/retry/exec olmamalı
  kk('sandbox bloğunda yeniden deneme döngüsü YOK',
    !/while[\s\S]{0,200}ELECTRON|retry|yeniden dene/i.test(blok.replace(/^#.*$/gm, '')));

  fs.rmSync(yol, { recursive: true, force: true });
}

console.log('');
console.log(hata === 0 ? 'SONUÇ: ÜÇ AÇIK KAPALI (' + (toplam - hata) + '/' + toplam + ')'
  : 'SONUÇ: ' + hata + ' HATA (' + (toplam - hata) + '/' + toplam + ')');
process.exit(hata === 0 ? 0 : 1);
