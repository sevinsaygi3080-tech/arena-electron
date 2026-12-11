#!/usr/bin/env node
// =============================================================================
//  ÇEREZ AKTARMA TESTİ (v3.43)
//
//  FARKI: bu test sadece kodu OKUMAZ — fonksiyonları AYIKLAYIP GERÇEKTEN
//  ÇALIŞTIRIR ve sunucuyu gerçek HTTP istekleriyle döver.
//  v3.42'ye kadar --cerez-aktar sunucusunun hiçbir testi yoktu.
// =============================================================================
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const kHam = fs.readFileSync(path.join(__dirname, '..', 'app', 'main.js'), 'utf8');

// --- yorumları ayıkla, saf fonksiyonları tek tek çıkar ---

// v3.43 — YORUM AYIKLAYICI: string İÇİNDEKİ "//" korunur.
// Önceki sürüm satırın ilk "//"sini yorum sanıp kodu kesiyordu:
//   const yerel = ['http://127.0.0.1:...']  →  const yerel = ['http:
// Bu yüzden CORS fonksiyonu testte çalıştırılamadı. Tırnak sayarak ilerle.
function yorumlari_ayikla(metin) {
  return String(metin).split('\n').map(function (satir) {
    let tirnak = null;
    for (let i = 0; i < satir.length; i++) {
      const c = satir[i];
      if (tirnak) {
        if (c === '\\' && tirnak !== '`') { i++; continue; }
        if (c === tirnak) tirnak = null;
      } else if (c === '"' || c === "'" || c === '`') {
        tirnak = c;
      } else if (c === '/' && satir[i + 1] === '/') {
        return satir.slice(0, i);
      }
    }
    return satir;
  }).join('\n');
}

const k = yorumlari_ayikla(kHam);

function al(ad) {
  const b = k.indexOf('function ' + ad + '(');
  if (b < 0) return null;
  let d = 0;
  for (let j = k.indexOf('{', b); j < k.length; j++) {
    if (k[j] === '{') d++; else if (k[j] === '}') { d--; if (d === 0) return k.slice(b, j + 1); }
  }
}

let hata = 0, toplam = 0;
const kk = (ad, ok, ek) => {
  toplam++;
  if (!ok) hata++;
  console.log((ok ? '  ✔ ' : '  ✘ ') + ad + (ok ? '' : '  ' + (ek || '')));
};

// =============================================================================
// 1) ALAN ADI SÜZGECİ — saf fonksiyon GERÇEKTEN çağrılarak
// =============================================================================
console.log('  --- 1) çerez alan adı süzgeci ---');
const kaynak = [
  'const CEREZ_ALANLARI = ' + (k.match(/const CEREZ_ALANLARI = (\[[^\]]*\])/) || [, '[]'])[1] + ';',
  al('cerez_alani_uygun_mu'),
].join('\n');
let cerezAlani;
try {
  cerezAlani = new Function(kaynak + '\nreturn cerez_alani_uygun_mu;')();
  kk('cerez_alani_uygun_mu çalıştırılabiliyor', typeof cerezAlani === 'function');
} catch (e) {
  kk('cerez_alani_uygun_mu çalıştırılabiliyor', false, String(e.message));
  cerezAlani = () => false;
}

const kabul = ['arena.ai', '.arena.ai', 'ARENA.AI', 'web.arena.ai', 'auth.arena.ai',
  'clerk.arena.ai', 'clerk.com', 'x.clerk.accounts.dev', '  arena.ai  '];
const ret = ['', null, undefined, 'clerk.saldirgan.net', 'clerk.com.evil.io',
  'kotu-clerk-xyz.com', 'arena.ai.saldirgan.com', 'saldirgan.com',
  'evilclerk.com', 'arena.aix', 'a b.com', 'arena..ai', '-arena.ai'];

for (const a of kabul) kk('KABUL: ' + JSON.stringify(a), cerezAlani(a) === true);
for (const a of ret) kk('RET  : ' + JSON.stringify(a), cerezAlani(a) === false);

// =============================================================================
// 2) ANAHTAR — 256 bit + sabit zamanlı
// =============================================================================
console.log('  --- 2) anahtar ---');
kk('anahtar 32 bayt (256 bit) üretiliyor',
  /randomBytes\(32\)\.toString\('hex'\)/.test(k));
kk('4 baytlık anahtar KALMADI', !/randomBytes\(4\)/.test(k));
const anahtarFn = al('anahtar_gecerli_mi');
let anahtar;
try {
  anahtar = new Function(anahtarFn + '\nreturn anahtar_gecerli_mi;')();
  kk('anahtar_gecerli_mi çalıştırılabiliyor', typeof anahtar === 'function');
} catch (e) { kk('anahtar_gecerli_mi çalıştırılabiliyor', false, String(e.message)); anahtar = () => false; }
const A = 'a'.repeat(64), B = 'b'.repeat(64);
kk('doğru anahtar kabul', anahtar(A, A) === true);
kk('yanlış anahtar ret', anahtar(B, A) === false);
kk('boş anahtar ret', anahtar('', A) === false);
kk('null anahtar ret', anahtar(null, A) === false);
kk('kısa anahtar (8 hane) ret — eski anahtar boyu', anahtar('a'.repeat(8), 'a'.repeat(8)) === false);
kk('uzun/eksik anahtar ret', anahtar('a'.repeat(63), A) === false);
kk('sabit zamanlı karşılaştırma kullanılıyor',
  /for\s*\([^)]*\)\s*fark\s*\|=/.test(anahtarFn || ''));

// =============================================================================
// 3) CORS + Host — GERÇEK HTTP sunucusuyla
//    main.js'teki fonksiyonları kullanarak birebir aynı mantıkla sunucu kurulur
// =============================================================================
console.log('  --- 3) sunucu davranışı (gerçek HTTP) ---');
const kokenFn = al('cerez_koken_uygun_mu');
const hostFn = al('cerez_host_uygun_mu');
// AYRI ayrı: biri patlarsa diğeri sahte-yedek olup testi yanlış geçirmesin
let koken = () => null, host = () => false;
try { koken = new Function(kokenFn + '\nreturn cerez_koken_uygun_mu;')(); } catch (e) { koken = null; }
try { host = new Function(hostFn + '\nreturn cerez_host_uygun_mu;')(); } catch (e) { host = null; }
kk('cerez_koken_uygun_mu çalıştırılabiliyor', typeof koken === 'function');
kk('cerez_host_uygun_mu çalıştırılabiliyor', typeof host === 'function');
if (!koken) koken = () => null;
if (!host) host = () => false;

const PORT = 47999;
const ANHTR = require('node:crypto').randomBytes(32).toString('hex');
const yazilan = [];   // sunucunun KABUL ETTİĞİ çerezler

function sunucuKur() {
  return http.createServer((istek, yanit) => {
    if (!host(istek.headers.host, PORT)) { yanit.writeHead(403).end('yasak'); return; }
    const kk2 = koken(istek.headers.origin, PORT);
    if (kk2) {
      yanit.setHeader('Access-Control-Allow-Origin', kk2);
      yanit.setHeader('Vary', 'Origin');
    }
    if (istek.method === 'OPTIONS') {
      if (!kk2) { yanit.writeHead(403).end('yasak'); return; }
      yanit.writeHead(204).end(); return;
    }
    if (istek.method === 'POST' && /^\/aktar/.test(istek.url)) {
      let govde = '';
      istek.on('data', (p) => { govde += p; });
      istek.on('end', () => {
        let g = null;
        try { g = JSON.parse(govde); } catch { }
        if (!g || !anahtar(g.anahtar, ANHTR)) { yanit.writeHead(403).end('anahtar gecersiz'); return; }
        const liste = Array.isArray(g.cerezler) ? g.cerezler : [];
        let sayi = 0;
        for (const c of liste) {
          if (!c || typeof c.name !== 'string' || typeof c.value !== 'string') continue;
          const alan = String(c.domain || '').replace(/^\./, '').toLowerCase();
          if (!cerezAlani(alan)) continue;
          yazilan.push(alan + '|' + c.name);
          sayi++;
        }
        yanit.writeHead(200).end('tamam:' + sayi);
      });
      return;
    }
    yanit.writeHead(404).end('yok');
  });
}

function istek(secenek, govde) {
  return new Promise((cozum) => {
    const is = http.request(Object.assign({ host: '127.0.0.1', port: PORT }, secenek), (y) => {
      let d = '';
      y.on('data', (p) => { d += p; });
      y.on('end', () => cozum({ kod: y.statusCode, basliklar: y.headers, govde: d }));
    });
    is.on('error', () => cozum({ kod: 0, basliklar: {}, govde: '' }));
    if (govde) is.write(govde);
    is.end();
  });
}

(async () => {
  const s = sunucuKur();
  await new Promise((c) => s.listen(PORT, '127.0.0.1', c));

  // --- CORS ---
  const kotuKoken = await istek({ method: 'POST', path: '/aktar', headers: {
    'Content-Type': 'application/json', Origin: 'https://saldirgan.example' } },
    JSON.stringify({ anahtar: ANHTR, cerezler: [] }));
  kk('yabancı Origin CORS başlığı ALMIYOR',
    !kotuKoken.basliklar['access-control-allow-origin'],
    '(verilen: ' + kotuKoken.basliklar['access-control-allow-origin'] + ')');

  const onKontrol = await istek({ method: 'OPTIONS', path: '/aktar', headers: {
    Origin: 'https://saldirgan.example', 'Access-Control-Request-Method': 'POST' } });
  kk('yabancı Origin ön kontrolü 403', onKontrol.kod === 403, '(kod: ' + onKontrol.kod + ')');

  const arenaKoken = await istek({ method: 'OPTIONS', path: '/aktar', headers: {
    Origin: 'https://arena.ai', 'Access-Control-Request-Method': 'POST' } });
  kk('arena.ai ön kontrolü geçiyor', arenaKoken.kod === 204, '(kod: ' + arenaKoken.kod + ')');
  kk('arena.ai için CORS başlığı yazılıyor',
    arenaKoken.basliklar['access-control-allow-origin'] === 'https://arena.ai');
  kk('CORS "*" HİÇ yazılmıyor',
    (arenaKoken.basliklar['access-control-allow-origin'] || '') !== '*');

  // --- Host (DNS rebinding) ---
  const kotuHost = await istek({ method: 'GET', path: '/sayfa', headers: { Host: 'saldirgan.example:' + PORT } });
  // doğrudan fonksiyon da denensin
  kk('Host fonksiyonu: yerel adres kabul', host('127.0.0.1:' + PORT, PORT) === true);
  kk('Host fonksiyonu: yabancı adres ret', host('saldirgan.example:' + PORT, PORT) === false);
  kk('yabancı Host başlığı 403 (DNS rebinding)', kotuHost.kod === 403, '(kod: ' + kotuHost.kod + ')');
  const iyiHost = await istek({ method: 'GET', path: '/sayfa', headers: { Host: '127.0.0.1:' + PORT } });
  kk('yerel Host kabul', iyiHost.kod !== 403, '(kod: ' + iyiHost.kod + ')');

  // --- anahtar ---
  const yanlisAnahtar = await istek({ method: 'POST', path: '/aktar', headers: {
    'Content-Type': 'application/json', Host: '127.0.0.1:' + PORT } },
    JSON.stringify({ anahtar: 'f'.repeat(64), cerezler: [{ domain: 'arena.ai', name: 'a', value: '1' }] }));
  kk('yanlış anahtar 403', yanlisAnahtar.kod === 403, '(kod: ' + yanlisAnahtar.kod + ')');
  kk('yanlış anahtarla HİÇ çerez yazılmadı', yazilan.length === 0, '(yazılan: ' + yazilan.length + ')');

  // --- alan adı süzgeci sunucu üzerinde ---
  yazilan.length = 0;
  const karisik = await istek({ method: 'POST', path: '/aktar', headers: {
    'Content-Type': 'application/json', Host: '127.0.0.1:' + PORT } },
    JSON.stringify({ anahtar: ANHTR, cerezler: [
      { domain: 'arena.ai', name: 'iyi', value: '1' },
      { domain: '.web.arena.ai', name: 'altalan', value: '2' },
      { domain: 'clerk.saldirgan.net', name: 'KOTU1', value: '3' },
      { domain: 'clerk.com.evil.io', name: 'KOTU2', value: '4' },
      { domain: 'saldirgan.com', name: 'KOTU3', value: '5' },
      { domain: 'kotu-clerk-xyz.com', name: 'KOTU4', value: '6' },
    ] }));
  kk('karışık gönderimde yalnız 2 çerez kabul', karisik.govde === 'tamam:2', '(' + karisik.govde + ')');
  kk('kabul edilenler arena.ai + web.arena.ai',
    yazilan.join(',') === 'arena.ai|iyi,web.arena.ai|altalan', '(' + yazilan.join(',') + ')');
  kk('saldırgan alan adları YAZILMADI',
    !yazilan.some((y) => /saldirgan|evil|kotu-clerk/.test(y)), '(' + yazilan.join(',') + ')');

  s.close();

  // =============================================================================
  // 4) Kaynak kodda eski zayıf desenler kalmadı mı
  // =============================================================================
  console.log('  --- 4) eski zayıf desenler ---');
  kk('CORS "*" kalmadı', !/setHeader\('Access-Control-Allow-Origin',\s*'\*'\)/.test(k));
  // Eski desen: "|clerk" ile biten gevşek alternatif (clerk.<HERHANGİ> eşler)
  const govdeler = [al('tarayici_cerezlerini_oku'), al('cerez_alani_uygun_mu'),
    al('cerez_aktarma_baslat')].filter(Boolean).join('\n');
  const gevsek = govdeler.match(/\|clerk(?!\\.com|\\.accounts\\.dev)/g) || [];
  kk('gevşek "clerk" regex kalmadı', gevsek.length === 0, '(bulunan: ' + gevsek.length + ')');
  kk('Host denetimi bağlı', /cerez_host_uygun_mu\(istek\.headers\.host/.test(k));

  // v3.43 — "fonksiyon var mı" YETMEZ: sunucu onu GERÇEKTEN çağırıyor mu?
  // Bozma testinde bu kaçtı: filtre fonksiyonu duruyordu ama /aktar onu
  // kullanmayı bıraktığında testler yine geçiyordu (kopya sunucu kendi
  // filtresini uyguluyordu). Artık gerçek işleyicinin GÖVDESİ denetleniyor.
  {
    // Host denetimi işleyicinin BAŞINDA, /aktar dalının üstünde → dilim
    // sunucunun tamamını kapsamalı, yoksa "bağlı mı" sorusu yanlış yanıtlanır.
    const bas = k.indexOf('function cerez_aktarma_baslat(');
    const govde = bas >= 0 ? k.slice(bas, bas + 4200) : '';
    kk('gerçek /aktar işleyicisi bulundu', govde.length > 0);
    const suzgec = govde.indexOf('cerez_alani_uygun_mu(alan)');
    const yazma = govde.indexOf('cookies.set(');
    kk('/aktar alan adı süzgecini ÇAĞIRIYOR', suzgec >= 0);
    kk('süzgeç yazmadan ÖNCE çağrılıyor', suzgec >= 0 && yazma > suzgec,
      '(süzgeç: ' + suzgec + ', yazma: ' + yazma + ')');
    kk('süzgeç reddedince continue ile atlanıyor',
      /if\s*\(\s*!cerez_alani_uygun_mu\(alan\)\s*\)\s*continue;/.test(govde));
    kk('/aktar gerçek anahtar denetimini çağırıyor', /anahtar_gecerli_mi\(g\.anahtar/.test(govde));
    kk('/aktar Host denetimini çağırıyor', /cerez_host_uygun_mu\(istek\.headers\.host/.test(govde));
  }
  kk('anahtar sabit zamanlı denetleniyor', /anahtar_gecerli_mi\(g\.anahtar/.test(k));

  // =============================================================================
  // 5) Firefox WAL kopyası — yalnız ana dosya kopyalanırsa çerezler görünmez
  // ÖLÇÜLDÜ (v3.123 öncesi, gerçek profil): tüm çerezler yalnız -wal'da,
  // ana dosya 0 satır. Düzeltme: kopyaya -wal/-shm de girer, artığı kalmaz.
  // =============================================================================
  console.log('  --- 5) Firefox WAL kopyası ---');
  {
    let sqliteVar = true;
    try { require('node:sqlite'); } catch { sqliteVar = false; }
    if (!sqliteVar) {
      console.log('    ATLANDI: node:sqlite bu node surumunde yok (CI node22 de kosulur)');
    } else {
      const os = require('node:os');
      const { DatabaseSync } = require('node:sqlite');
      const ev = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-cerez-ev-'));
      const profil = path.join(ev, '.mozilla', 'firefox', 'profil.default');
      fs.mkdirSync(profil, { recursive: true });
      const dbYol = path.join(profil, 'cookies.sqlite');
      const d = new DatabaseSync(dbYol);
      d.exec('PRAGMA journal_mode=WAL; CREATE TABLE moz_cookies (host TEXT, name TEXT, value TEXT, expiry INTEGER, isSecure INTEGER, isHttpOnly INTEGER);');
      const satirEk = d.prepare('INSERT INTO moz_cookies VALUES (?,?,?,?,?,?)');
      satirEk.run('.arena.ai', 'o1', 'deger1', 1893456000, 1, 1);
      satirEk.run('foo.clerk.accounts.dev', 'o2', 'deger2', 1893456000, 1, 1);
      satirEk.run('ornek.com', 'o3', 'deger3', 1893456000, 0, 0);
      const fnSrc = al('tarayici_cerezlerini_oku');
      // kaynak: CEREZ_ALANLARI sabiti + cerez_alani_uygun_mu (bolum 1 de tanimli)
      const fn = new Function('gl', 'GECICI_CEREZ_KOPYALARI', 'require',
        kaynak + '\n' + fnSrc + '\nreturn tarayici_cerezlerini_oku;')(() => { }, new Set(), require);
      const eskiHOME = process.env.HOME;
      process.env.HOME = ev;
      let bulunan = [];
      try { bulunan = fn(); } finally { process.env.HOME = eskiHOME; }
      const adlar = bulunan.map((b) => b.name).sort().join(',');
      kk('WAL daki arena cerezi bulundu', adlar.includes('o1'), '(' + adlar + ')');
      kk('WAL daki clerk cerezi bulundu', adlar.includes('o2'), '(' + adlar + ')');
      kk('alakasiz host alinmadi', !adlar.includes('o3'), '(' + adlar + ')');
      const artik = fs.readdirSync(profil).filter((f) => f.includes('arena-kopya'));
      kk('kopya artigi kalmadi (wal dahil)', artik.length === 0, '(' + artik.join(',') + ')');
      d.close();
      fs.rmSync(ev, { recursive: true, force: true });
    }
  }

  console.log('');
  console.log(hata === 0 ? 'SONUÇ: ÇEREZ AKTARMA GÜVENLİ (' + (toplam - hata) + '/' + toplam + ')'
    : 'SONUÇ: ' + hata + ' AÇIK (' + (toplam - hata) + '/' + toplam + ')');
  process.exit(hata === 0 ? 0 : 1);
})();
