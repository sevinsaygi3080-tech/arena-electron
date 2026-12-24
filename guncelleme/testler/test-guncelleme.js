#!/usr/bin/env node
// minisign doğrulaması: geçerli imza geçer, her bozma reddedilir.
// Anahtar çifti her koşuda üretilir (sabit test anahtarı yok).
'use strict';
const path = require('node:path');
const kripto = require('node:crypto');
const cekirdek = require(path.join(__dirname, '..', 'cekirdek.js'));
let gecen = 0;
let kalan = 0;
function kontrol(ad, kosul) {
  if (kosul) { gecen += 1; console.log('✔ ' + ad); }
  else { kalan += 1; console.log('✘ ' + ad); }
}
function anahtarUret() {
  const cift = kripto.generateKeyPairSync('ed25519');
  const der = cift.publicKey.export({ format: 'der', type: 'spki' });
  const ham = der.subarray(der.length - 32);
  const kimlik = kripto.randomBytes(8);
  return { privateKey: cift.privateKey, genelB64: Buffer.concat([Buffer.from('Ed'), kimlik, ham]).toString('base64') };
}
function imzala(icerik, anahtar, yorum) {
  const ozet = cekirdek.blake2b512_saf(icerik);
  const imza = kripto.sign(null, ozet, anahtar.privateKey);
  const kimlik = Buffer.from(anahtar.genelB64, 'base64').subarray(2, 10);
  const satir = Buffer.concat([Buffer.from('ED'), kimlik, imza]).toString('base64');
  const genel = kripto.sign(null, Buffer.concat([imza, Buffer.from(yorum, 'utf8')]), anahtar.privateKey);
  return ['untrusted comment: imza', satir, 'trusted comment: ' + yorum, genel.toString('base64'), ''].join('\n');
}
const a = anahtarUret();
const icerik = Buffer.from('arena-ai test paketi 3.99.0');
const imza = imzala(icerik, a, 'surum 3.99.0');
kontrol('geçerli imza kabul edilir', cekirdek.minisign_dogrula(icerik, imza, a.genelB64).gecerli === true);
kontrol('bozulmuş içerik reddedilir', cekirdek.minisign_dogrula(Buffer.from('arena-ai test paketi 3.99.0!'), imza, a.genelB64).gecerli === false);
kontrol('bozulmuş güvenli yorum reddedilir', cekirdek.minisign_dogrula(icerik, imza.replace('surum 3.99.0', 'surum 4.0.0'), a.genelB64).gecerli === false);
kontrol('yabancı anahtar reddedilir', cekirdek.minisign_dogrula(icerik, imza, anahtarUret().genelB64).gecerli === false);
kontrol('eksik imza reddedilir', cekirdek.minisign_dogrula(icerik, 'tek satır', a.genelB64).gecerli === false);
const satirlar = imza.split('\n');
const hamImza = Buffer.from(satirlar[1], 'base64');
hamImza[0] = 0x45; hamImza[1] = 0x64;
const edImza = [satirlar[0], hamImza.toString('base64'), satirlar[2], satirlar[3], ''].join('\n');
kontrol('Ed (önceden özetlenmemiş) reddedilir', cekirdek.minisign_dogrula(icerik, edImza, a.genelB64).gecerli === false);
// ---------------------------------------------------------------------------
// v3.99 — zsync deltası: harici ikili, ağ yok, güven zinciri değişmiyor.
// Sahte `zsync` ile gerçek spawn ölçülür.
// ---------------------------------------------------------------------------
(async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const main = fs.readFileSync(path.join(__dirname, '..', '..', 'app', 'main.js'), 'utf8');
  function ayikla(ad) {
    const b = main.indexOf('function ' + ad + '(');
    if (b < 0) return null;
    let d = 0;
    for (let j = main.indexOf('{', b); j < main.length; j++) {
      if (main[j] === '{') d++;
      else if (main[j] === '}') { d--; if (d === 0) return main.slice(b, j + 1); }
    }
    return null;
  }
  const kaynak = ayikla('zsync_indir');
  kontrol('zsync_indir tanımlı', !!kaynak);
  if (kaynak) {
    const zsync = new Function('fs', 'process', 'require', kaynak + '\nreturn zsync_indir;')(fs, process, require);
    const gecici = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-zsync-'));
    const hedef = path.join(gecici, 'paket.part');
    kontrol('http(s) olmayan adres reddedilir',
      (await zsync('ftp://ornek/x.zsync', hedef, null)).basarili === false);
    const sahte = path.join(gecici, 'zsync-ok');
    fs.writeFileSync(sahte, '#!/bin/sh\nh=""; p=""; for a in "$@"; do [ "$p" = "-o" ] && h="$a"; p="$a"; done\nprintf delta > "$h"\nexit 0\n', { mode: 0o755 });
    process.env.ZSYNC_BIN = sahte;
    const ok = await zsync('https://ornek/x.zsync', hedef, '/tmp/tohum');
    kontrol('delta başarılı olunca dosya üretilir', ok.basarili === true && fs.existsSync(hedef));
    const bozuk = path.join(gecici, 'zsync-hata');
    fs.writeFileSync(bozuk, '#!/bin/sh\nexit 3\n', { mode: 0o755 });
    process.env.ZSYNC_BIN = bozuk;
    const kotu = await zsync('https://ornek/x.zsync', path.join(gecici, 'yok.part'), null);
    kontrol('başarısız zsync tam indirmeye düşürür', kotu.basarili === false);
    process.env.ZSYNC_BIN = '/nonexistent/zsync';
    const yok = await zsync('https://ornek/x.zsync', path.join(gecici, 'yok2.part'), null);
    kontrol('zsync yoksa sessizce çökmez', yok.basarili === false && /zsync/i.test(String(yok.neden)));
    delete process.env.ZSYNC_BIN;
    try { fs.rmSync(gecici, { recursive: true, force: true }); } catch { }
  }
    // --- v3.99: Electron kaynak zinciri ---
    const srcParse = ayikla('electron_sha_listesi_ayristir');
    kontrol('electron_sha_listesi_ayristir tanımlı', !!srcParse);
    if (srcParse) {
      const ayristir = new Function('return ' + srcParse)();
      const harita = ayristir([
        '# yorum',
        'a'.repeat(64) + ' *electron-v1.2.3-linux-x64.zip',
        'b'.repeat(64) + '  electron-v1.2.3-linux-x64.minisig',
        'c'.repeat(64) + ' ../kacis.zip',
        'kisa satir',
      ].join('\n'));
      kontrol('sha256 listesi ayrıştırılır',
        harita['electron-v1.2.3-linux-x64.zip'] === 'a'.repeat(64) && Object.keys(harita).length === 2);
    }

    const srcOnb = ['electron_onbellek_yolu', 'electron_onbellek_oku', 'electron_onbellek_yaz']
      .map((ad) => ayikla(ad)).filter(Boolean).join('\n');
    kontrol('önbellek yardımcıları tanımlı', (srcOnb.match(/function /g) || []).length === 3);
    if (srcOnb) {
      const kk2 = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-onb-'));
      const api = new Function('fs', 'path', 'surum_coz', 'guncelleme_klasoru',
        srcOnb + '\nreturn { electron_onbellek_yaz, electron_onbellek_oku, electron_onbellek_yolu };')(fs, path,
        (s) => (/^\d+\.\d+\.\d+$/.test(String(s)) ? { surum: s } : null),
        () => path.join(kk2, 'guncelleme'));
      const yazdi = api.electron_onbellek_yaz({ surum: '45.5.0', sha256: 'd'.repeat(64), dosya: 'electron-v45.5.0-linux-x64.zip' });
      const geri = api.electron_onbellek_oku();
      kontrol('sha256 önbelleği yazılıp okunur',
        yazdi === true && !!geri && geri.surum === '45.5.0' && geri.sha256 === 'd'.repeat(64));
      fs.writeFileSync(api.electron_onbellek_yolu(), '{"surum":"x","sha256":"kisa"}');
      kontrol('bozuk önbellek reddedilir', api.electron_onbellek_oku() === null);
      try { fs.rmSync(kk2, { recursive: true, force: true }); } catch { }
    }

    const srcYer = ayikla('electron_yerel_zip_dogrula');
    kontrol('electron_yerel_zip_dogrula tanımlı', !!srcYer);
    if (srcYer) {
      const kk3 = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-zip-'));
      const kripto = require('node:crypto');
      const dogrula = new Function('fs', 'path', 'crypto', srcYer + '\nreturn electron_yerel_zip_dogrula;')(fs, path, kripto);
      const ad = 'electron-v45.5.0-linux-x64.zip';
      const icerik = Buffer.from('sahte electron arsivi');
      fs.writeFileSync(path.join(kk3, ad), icerik);
      const dogruSha = kripto.createHash('sha256').update(icerik).digest('hex');
      kontrol('doğru sha -> dogru', dogrula(kk3, '45.5.0', dogruSha).durum === 'dogru');
      kontrol('yanlış sha -> bozuk', dogrula(kk3, '45.5.0', 'e'.repeat(64)).durum === 'bozuk');
      kontrol('olmayan dosya -> yok', dogrula(kk3, '45.4.1', dogruSha).durum === 'yok');
      try { fs.rmSync(kk3, { recursive: true, force: true }); } catch { }
    }

    kontrol('openPath Promise kodu kaldırıldı (güncelleme klasörü aç menüsü kaldırıldı)', !/Promise\.resolve\(shell\.openPath/.test(main));
    kontrol('"kaynak yok" iletisi gerekçe + klasör durumu taşır',
      /Güncelleme kaynağı yok',\s*\n?\s*'Kurulabilir AppImage paketi yok — ' \+ \(githubHata \|\| k\.neden/.test(main));
    // v3.113 — gövde app/guncelleme-io.js'te (modülerleşme; kural aynı).
    const ioKaynak = fs.readFileSync(path.join(__dirname, '..', '..', 'app', 'guncelleme-io.js'), 'utf8');
    kontrol('v3.109: klasör varken "yok" denmez (içerik sayılır)',
      /klasör VAR ama imzalı guncelleme\.json yok/.test(ioKaynak) && /içeride: /.test(ioKaynak));
    // v3.111 — GitHub UYGULAMA kanali KALDIRILDI (kullanici: uzak arena deposu
    // yok; sadece resmî Electron release'leri var). Eski v3.101/v3.102
    // kontrolleri kanalin IÇ davranisini ölçüyordu; artik KALDIRMA dogrulanir:
    // (eski agacta bu kontroller KIRILIR — diskriminasyon korunur.)
    const gh = '';
    const dn = ayikla('guncelleme_denetle') || '';
    kontrol('v3.111: guncelleme_github_denetle fonksiyonu YOK',
      !/function guncelleme_github_denetle|async function guncelleme_github_denetle/.test(main));
    kontrol('v3.111: guncelleme_github_indir fonksiyonu YOK',
      !/async function guncelleme_github_indir/.test(main));
    kontrol('v3.111: denetle akisinda github degiskeni/çağrısı kalmadi',
      dn.length > 0 && !/let githubYeni|githubYeni =|github_acik_mi\s*\(|guncelleme_github_denetle\s*\(|guncelleme_github_indir\s*\(/.test(dn));
    kontrol('v3.111: denetle yerel kaynagi sürüm-karari ile okuyor (yerine geçen davranış)',
      /guncelleme_karari\(mevcut, k\.manifest\)/.test(dn));
    // v3.106 — Electron artık AYRI kanal: uygulama deposunun paket durumuna
    // bağlı değil (kendi deponuza 3.x etiketi koyunca tetiklenmiyordu).
    const el = ayikla('electron_latest_surum') || '';
    kontrol('Electron kanalı ayrı depodan okunur', /ARENA_ELECTRON_REPO/.test(el));
    kontrol('Electron kurulumu kanal adımında (paket varlığından bağımsız)',
      /electron_kanali_acik_mi\(\)/.test(dn) && /electron_calisma_kurulumu\(/.test(dn));
    kontrol('Electron bildirimi yeniden derleme istemez', /yeniden derleme gerekmez/.test(dn));
    kontrol("v3.111: yerel 'yeni' kararindan sonra akış DÖNER (kaynak: klasor)",
      /return \{ durum: 'yeni', surum: k\.manifest\.surum, kaynak: klasor \};/.test(dn));

    // v3.103 — kurulum sonrası yeniden başlatma
    const yb = ayikla('guncelleme_yeniden_baslat') || '';
    const uy = ayikla('guncelleme_uygula') || '';
    kontrol('yeniden başlatma işlevi tanımlı', !!yb);
    // v3.104 — app.relaunch() YASAK: yeni süreç, eski süreç tek-örnek kilidini
    // tutarken başlatılırsa kilidi alamayıp hemen kapanır (uygulama açılmaz).
    // Doğru yol: kabuk, eski PID çıkana kadar bekler, sonra $APPIMAGE'ı exec eder.
    kontrol('yeni AppImage $APPIMAGE yolundan açılır',
      /process\.env\.APPIMAGE/.test(yb) && /yeni_sureci_baslat\(hedef, hedef \+ '\.bak'\)/.test(yb));
    kontrol('yeniden başlatma app.relaunch kullanmaz (tek-örnek kilidi yarışı)',
      !/app\.relaunch\(/.test(yb));
    kontrol('çıkış app.quit() ile (çerez yazımı beklensin)',
      /app\.quit\(\)/.test(yb) && !/app\.exit\(0\)/.test(yb));
    kontrol('APPIMAGE yoksa yeniden başlatma denenmez',
      /if \(!hedef \|\| !fs\.existsSync\(hedef\)\)/.test(yb));
    // v3.121 — Tıklanabilir bildirim artık "Güncelleme var" biçiminde ve
    // tıklama ESKİ yolu (guncelleme_yeniden_baslat — geometri kaybolur)
    // değil, GEOMETRİ + .bak GERİ DÖNÜŞ KORUMALI devir yolunu izler.
    // Ölçüm güçlendirildi: tıklamanın GERÇEKTEN yeni süreç başlatıp
    // uygulamayı kapattığına kadar zincir doğrulanır.
    const gb = ayikla('guncelleme_bildirimi_goster') || '';
    const gs = ayikla('guncelleme_simdi') || '';
    const dh = ayikla('devir_hemen_yap') || '';
    const dy = ayikla('devir_yap') || '';
    kontrol('kurulum bildirimi tıklanabilir (tek "Güncelleme var" bildirimi)',
      /guncelleme_bildirimi_goster\(/.test(uy) && /bildirim_tiklanabilir\(/.test(gb)
      && /'Güncelleme var: sürüm '/.test(gb));
    kontrol('bildirim tıklaması yeniden başlatma yolunu izler',
      /guncelleme_simdi\(/.test(uy) && /devir_hemen_yap\(/.test(gs) && /devir_yap\(\)/.test(dh));
    kontrol('yeniden başlatma app.relaunch kullanmaz (tek-örnek kilidi yarışı) — devir yolunda da',
      !/app\.relaunch\(/.test(dy));
    kontrol('devir yeni AppImage yolundan açılır ve çıkış app.quit() ile',
      /yeni_sureci_baslat\(/.test(dy) && /app\.quit\(\)/.test(dy));
    kontrol('devir pencere durumunu (geometri) yazar ve .bak yedeğini kullanır',
      /devir_pencere_durumu_yaz\(\)/.test(dy) && /'\.bak'/.test(dy));
  console.log('SONUÇ: ' + gecen + '/' + (gecen + kalan));
  process.exit(kalan === 0 ? 0 : 1);
})();
