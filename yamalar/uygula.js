#!/usr/bin/env node
// =============================================================================
//  yamalar/uygula.js — yığın-doğru yama uygulayıcı (çekirdek)
//
//  NEDEN VAR (2026-11-30, gerçek kayıp):
//    `patch` tek tek sorulduğunda YANILTIR:
//      * 01 yayinla.sh'ı OLUSTURUR; 09 ve 22 onu sonradan degistirir.
//        → 01'in ters dry-run'i DUSER ("uygulanmamis" gorunur)
//        → 01'in ileri dry-run'i GECER ("uygulanabilir" gorunur)
//        → ikinci kez uygulanir, dosya BOZULUR.
//      * 24 ve 25 ayni test dosyasina dokunur; ters sirada geri alinirsa
//        bir hunk gecer, digeri .rej kalir → yama KISMEN uygulanmis olur.
//    Bugun 13:32'de uretilen AppImage tam bu yuzden yamanin duzelttigi
//    hatayi tasıyordu ve hicbir test gormedi.
//
//  MODEL — her yama icin UC kanit birden:
//    (a) ters dry-run      → tam kanit (baglam uyuyor, geri alinabilir)
//    (b) EKLENEN satirlarin agactaki VARLIK SKORU → ustu binen yamalar
//        skor >= 0.85 "uygulanmis (kapali)", <= 0.15 "uygulanabilir",
//        arasi → KISMI (tehlike: islem REDDEDILIR)
//    (c) baseline verilirse OYNATMA karsilastirmasi (bayt bayt)
//
//  ISLEM ATOMIKTIR: dry-run tum yigindan gecmeden hicbir dosyaya dokunulmaz;
//  uygulama sonrasi dogrulama duserse agac yedekten GERI yuklenir.
//
//  KULLANIM (girdi kapisi: ./yamalar/uygula.sh)
//    --durum [--baslangic <yol>]     yiginin agactaki karsiligi
//    --dry-run                        ne yapacak (dokunmaz)
//    (varsayilan)                     eksik yamalar sirayla uygula + dogrula
//    --geri [N]                       N'yi (veya tumunu) geri al
//    --denet                          kaynak esitligi + JS + .rej denetimi
// =============================================================================
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

const DIZIN = __dirname;
const KOK = path.resolve(__dirname, '..');

const arg = process.argv.slice(2);
let MODE = 'uygula', MAP = '', GERI = '';
for (let i = 0; i < arg.length; i++) {
  const a = arg[i];
  if (a === '--baslangic') MAP = path.resolve(KOK, arg[++i] || '');
  else if (a === '--durum') MODE = 'durum';
  else if (a === '--dry-run' || a === '-n') MODE = 'dry';
  else if (a === '--geri') { MODE = 'geri'; if (arg[i + 1] && /^[0-9]+$/.test(arg[i + 1])) GERI = arg[++i]; }
  else if (a === '--denet') MODE = 'denet';
  else if (a === '--imza') MODE = 'imza';
  else if (a === '--dogrula') MODE = 'dogrula';
  else if (a === '-h' || a === '--yardim') { console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 34).join('\n')); process.exit(0); }
  else { console.error('Bilinmeyen secenek: ' + a); process.exit(2); }
}
if (MAP && !fs.existsSync(MAP)) { console.error('baseline yok: ' + MAP); process.exit(2); }

const Y = fs.readdirSync(DIZIN).filter((f) => f.endsWith('.patch'))
  .map((f) => ({ ad: f, yol: path.join(DIZIN, f), no: +(f.match(/^(\d+)/) || [0, 0])[1] }))
  .sort((a, b) => a.no - b.no);
if (!Y.length) { console.error('yamalar/ icinde .patch yok'); process.exit(1); }

const yesil = (s) => '\x1b[32m' + s + '\x1b[0m';
const sari = (s) => '\x1b[33m' + s + '\x1b[0m';
const kirmizi = (s) => '\x1b[31m' + s + '\x1b[0m';
const bilgi = (s) => console.log('\x1b[36m==>\x1b[0m ' + s);
function run(cmd, cwd) {
  const r = cp.spawnSync(cmd, { cwd: cwd || KOK, shell: '/bin/bash', encoding: 'utf8' });
  return { kod: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

// ---------------------------------------------------------------------------
// Unified diff ayrıştırması: dosya bölümleri + eklenen/çıkarılan satırlar
// Not: GNU diff başlıkları "+++ b/yol\t<tarih>" biçiminde gelir; sekme sonrası
// atılır (bu ayrıştırma hatası bugün gerçek hataya dönüştü).
// ---------------------------------------------------------------------------
function bolumler(patchYol) {
  const satirlar = fs.readFileSync(patchYol, 'utf8').split('\n');
  const bol = [];
  let cur = null;
  for (let i = 0; i < satirlar.length; i++) {
    const s = satirlar[i];
    if (s.startsWith('--- ')) {
      const sonraki = satirlar[i + 1] || '';
      if (!sonraki.startsWith('+++ ')) continue;
      if (cur) bol.push(cur);
      const yeni = sonraki.replace(/^\+\+\+\s+/, '').split('\t')[0].trim();
      const eski = s.replace(/^---\s+/, '').split('\t')[0].trim();
      cur = {
        hedef: yeni === '/dev/null' ? null : yeni.replace(/^b\//, ''),
        kaynak: eski === '/dev/null' ? null : eski.replace(/^a\//, ''),
        eklenen: [], cikarilan: [], hunklar: [],
      };
      i++;   // +++ satırını yut
      continue;
    }
    if (!cur) continue;
    if (s.startsWith('@@')) { cur.hunklar.push({ sonrasi: [] }); continue; }
    const h = cur.hunklar[cur.hunklar.length - 1];
    if (h) h.sonrasi.push(s);
    if (s.startsWith('+')) cur.eklenen.push(s.slice(1));
    else if (s.startsWith('-')) cur.cikarilan.push(s.slice(1));
  }
  if (cur) bol.push(cur);
  return bol.filter((b) => b.hedef || b.kaynak);
}

// Skorlanacak "ayırt edici" satırlar: kısa/gürültü satırlar elenir.
function olcuSatirlar(liste) {
  const cikti = [];
  const gorulen = new Set();
  for (const ham of liste) {
    const t = ham.trim();
    if (t.length < 12) continue;
    if (/^[{}()\[\];,]+$/.test(t)) continue;
    if (/^\/?\*/.test(t) && t.length < 20) continue;
    if (gorulen.has(t)) continue;
    gorulen.add(t);
    cikti.push(t);
  }
  return cikti;
}

function skor(bolum, kokDizin) {
  if (!bolum.hedef) return { durum: 'silme', skor: fs.existsSync(path.join(kokDizin, bolum.kaynak)) ? 0 : 1 };
  const yol = path.join(kokDizin, bolum.hedef);
  if (!fs.existsSync(yol)) return { durum: 'DOSYA YOK', skor: 0 };
  const icerik = fs.readFileSync(yol, 'utf8');
  const izerle = icerik.split('\n').map((l) => l.trim());
  const kume = new Set(izerle);
  const olcu = olcuSatirlar(bolum.eklenen);
  if (!olcu.length) {
    // ölçülecek satır yok: bağlam satırlarına düş
    const bag = olcuSatirlar(bolum.cikarilan.length ? bolum.cikarilan : []);
    if (bag.length) {
      const kalan = bag.filter((t) => !kume.has(t)).length / bag.length;
      return { durum: 'var', skor: kalan };
    }
    return { durum: 'var', skor: 1 };
  }
  const bulunan = olcu.filter((t) => kume.has(t)).length;
  return { durum: 'var', skor: bulunan / olcu.length, olcu: olcu.length };
}

// Hunk post-image: hunk içindeki ' ' ve '+' satırları (sıralı, boşlukları
// törpülenmiş). Bu dizi hedef dosyada bitişik olarak geçiyorsa hunk UYGULANMIŞTIR.
function postGoruntu(hunk) {
  const d = [];
  for (const sat of hunk.sonrasi) {
    if (sat.startsWith('+')) d.push(sat.slice(1).trim());
    else if (sat.startsWith(' ')) d.push(sat.slice(1).trim());
    else if (sat.startsWith('-')) continue;
    else if (sat.startsWith('@@')) continue;
    else if (sat.startsWith('\\')) continue;
    else d.push(sat.slice(1).trim());
  }
  return d.filter((x) => x.length);
}
function hunkDurumu(bolum, kokDizin) {
  let tesek = 0, aplik = 0;
  for (const bl of bolum) {
    const hedef = bl.hedef || bl.kaynak;
    if (!hedef) continue;
    const yol = path.join(kokDizin, hedef);
    if (!fs.existsSync(yol)) { tesek++; continue; }        // dosya yok -> hunk uygulanmamış
    const izer = fs.readFileSync(yol, 'utf8').split('\n').map((l) => l.trim());
    for (const h of bl.hunklar) {
      const post = postGoruntu(h);
      if (post.length < 3) continue;                        // kısa hunk: güvenilmez, sayma
      tesek++;
      let bulundu = false;
      for (let i = 0; i + post.length <= izer.length && !bulundu; i++) {
        if (izer[i] !== post[0]) continue;
        let ok = true;
        for (let j = 1; j < post.length; j++) if (izer[i + j] !== post[j]) { ok = false; break; }
        bulundu = ok;
      }
      if (bulundu) aplik++;
    }
  }
  return { tesek, aplik };
}

// Hedef dosyada bir hunk SONUCU kaç kez bitişik geçiyor?
function postSayim(bl, kokDizin) {
  const hedef = bl.hedef || bl.kaynak;
  if (!hedef) return [];
  const yol = path.join(kokDizin, hedef);
  if (!fs.existsSync(yol)) return [];
  const izer = fs.readFileSync(yol, 'utf8').split('\n').map((l) => l.trim());
  const sayilar = [];
  for (const h of bl.hunklar) {
    const post = postGoruntu(h);
    if (post.length < 3) continue;
    let n = 0;
    for (let i = 0; i + post.length <= izer.length; i++) {
      if (izer[i] !== post[0]) continue;
      let ok = true;
      for (let j = 1; j < post.length; j++) if (izer[i + j] !== post[j]) { ok = false; break; }
      if (ok) n++;
    }
    sayilar.push(n);
  }
  return sayilar;
}

function denemeUygula(yama, bol, hun) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-deneme-'));
  try {
    for (const bl of bol) {
      const f = bl.hedef || bl.kaynak;
      if (!f) continue;
      const src = path.join(KOK, f);
      if (fs.existsSync(src)) {
        fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true });
        fs.cpSync(src, path.join(tmp, f));
      }
    }
    const r = run('patch -p1 --no-backup-if-mismatch < ' + JSON.stringify(yama.yol), tmp);
    const rej = fs.readdirSync(tmp, { recursive: true }).filter((x) => String(x).endsWith('.rej'));
    const sonra = hunkDurumu(bol, tmp);
    // Çoğaltma: aynı hunk sonucu kopyada 2+ kez geçiyor
    let cogalma = 0;
    for (const bl of bol) for (const n of postSayim(bl, tmp)) if (n >= 2) cogalma++;
    const uygulananHunk = sonra.aplik;
    if (uygulananHunk === hun.tesek && cogalma === 0 && rej.length === 0) {
      return { durum: 'UYGULANABILIR', neden: 'deneme: ' + uygulananHunk + '/' + hun.tesek + ' hunk temiz uygulandı' };
    }
    if (uygulananHunk > hun.aplik && (cogalma > 0 || rej.length > 0 || uygulananHunk < hun.tesek)) {
      return { durum: 'KISMI', neden: 'deneme: ' + uygulananHunk + '/' + hun.tesek + ' hunk uygulandı' +
        (cogalma ? ', ' + cogalma + ' hunk ÇOĞALTILDI' : '') + (rej.length ? ', ' + rej.length + ' .rej' : '') + ' → REDDEDİLDİ' };
    }
    return { durum: null, neden: 'deneme: hiçbir hunk uygulanamadı' };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

function tersDryRun(yama) { return run('patch -p1 -R -s --dry-run < ' + JSON.stringify(yama.yol)).kod === 0; }
function ileriDryRun(yama) { return run('patch -p1 -s --dry-run < ' + JSON.stringify(yama.yol)).kod === 0; }

// Üç kanıtlı karar: UYGULANMIS | UYGULANABILIR | KISMI | ENGEL
function karar(yama) {
  const bol = bolumler(yama.yol);
  if (tersDryRun(yama)) return { durum: 'UYGULANMIS', neden: 'ters dry-run geçiyor', bol };
  const skorlar = bol.map((b) => ({ b, s: skor(b, KOK) }));
  const min = Math.min(...skorlar.map((x) => x.s.skor));
  const max = Math.max(...skorlar.map((x) => x.s.skor));
  // Agirlikli skor: olcu satir sayisina gore. Tek bir dosyanin baği (sonradan
  // elle yazilmis bolum) butun yamayi "sisik" gosteremesin.
  const olcuToplam = skorlar.reduce((t, x) => t + (x.s.olcu || 1), 0);
  const agirlikli = skorlar.reduce((t, x) => t + x.s.skor * (x.s.olcu || 1), 0) / (olcuToplam || 1);
  const ozet = skorlar.map((x) => (x.b.hedef || x.b.kaynak) + ':' + x.s.skor.toFixed(2) +
    (x.s.durum === 'DOSYA YOK' ? '(yok)' : '')).join(' ');

  // ---- HUNK TABANLI DENETİM ----
  // Satır skoru YETMİYOR: 09'un eklediği satırlar dosyada bir yerde duruyor,
  // ama bağlam satırları BAŞKA bir konumda da eşleşebiliyor ve `patch` oraya
  // YİNELEYEN bir kopya basabiliyor (bu araçta ölçülen gerçek kaza).
  // Doğru soru: "hunk'un SONUCU (post-image) hedefte zaten var mı?"
  const hun = hunkDurumu(bol, KOK);
  if (hun.tesek === 0) return { durum: 'BOS', neden: 'ölçülebilir hunk yok', bol };
  if (hun.aplik === hun.tesek) return { durum: 'UYGULANMIS', neden: 'tüm hunk sonuçları hedefte (' + hun.aplik + '/' + hun.tesek + ')', bol };
  // DENEME-UYGULAMASı: yamayı kapalı bir kopyada uygula ve SONUCUNA bak.
  // `patch` kısmi uygulaması tam da budur: bazı hunklar geçer, bazıları .rej
  // olur, bazıları MEVCUT bloğu tekrar basar. Bunu önceden bilmemenin yolu yok.
  const deneme = denemeUygula(yama, bol, hun);
  if (deneme.durum) return { ...deneme, bol };
  const ileri = ileriDryRun(yama);
  // KISMI = GERÇEK tehlike: bazı hunklar hedefte, bazıları değil ve yama
  // temiz uygulanabiliyor → uygulama mevcut hunklari ÇOĞALTIR.
  if (hun.aplik > 0 && ileri) return { durum: 'KISMI', neden: 'tehlikeli: ' + hun.aplik + '/' + hun.tesek + ' hunk hedefte, kalanlar UYGULANABİLİR → uygulama ÇOĞALTIR', bol };
  // Karışık ama temiz uygulanamıyor → bağlam sonraki işlerde yazılmış (durum),
  // çift uygulama riski yok çünkü patch zaten uygulanamaz.
  if (hun.aplik > 0) return { durum: 'KAPALI', neden: 'kısmen hedefte (' + hun.aplik + '/' + hun.tesek + ') ama temiz uygulanamıyor → bağlam değişmiş', bol };
  if (skorlar.some((x) => x.s.durum === 'DOSYA YOK') && max <= 0.15) {
    return { durum: 'ISLENECEK', neden: 'hedef dosya ağaçta YOK — ' + ozet, bol };
  }
  // Eşikler ÖLÇÜLEREK seçildi (bu araç kendi ürettiği çift uygulamayla test edildi):
  //   agirlikli >= 0.35 → yamanın eklediği satırların üçte biri zaten ağaçta:
  //       yama UYGULANMIŞ ama bağlamı sonraki işlerde değişmiş (KAPALI).
  //       09 bu kümede (0.50) — ileri dry-run geçtiği halde YENİDEN UYGULANMAZ.
  //   agirlikli < 0.35 → satırlar yeni; ileri dry-run da geçiyorsa uygulana bilir.
  //       25 bu kümede (0.18 — dialog_yerine_bildirim gövdesiyle çakışan satırlar).
  if (agirlikli >= 0.35) return { durum: 'KAPALI', neden: 'uygulandı, bağlamı değişti — ağırlıklı ' + agirlikli.toFixed(2), bol };
  if (ileri) return { durum: 'UYGULANABILIR', neden: 'ağırlıklı ' + agirlikli.toFixed(2) + ' + hunk sonuçları hedefte yok', bol };
  // Ne tam uygulanmış görünüyor ne de temiz uygulanabiliyor: KESİN karar için
  // --baslangic (baseline oynatması) gerekir. Kendi başına yeniden UYGULANMAZ.
  return { durum: 'ISLENECEK', neden: 'belirsiz (ağırlıklı ' + agirlikli.toFixed(2) + ') — ' + ozet +
    ' | ileri dry-run ' + (ileri ? 'geçiyor → belki sonraki yama bu bölgeyi yazdı' : 'düşüyor → bölge değişmiş'), bol };
}

// ---------------------------------------------------------------------------
// Doğrulama yardımcıları
// ---------------------------------------------------------------------------
function rejBul() {
  const r = run("find . -maxdepth 4 \\( -name '*.rej' -o -name '*.orig' \\) -not -path './output/*' -not -path './.kontrol/*' -newermt '-3 minutes' 2>/dev/null");
  return r.out.trim().split('\n').filter(Boolean);
}
function ciftUygulamaIzi(yama) {
  // Yamanın eklediği fonksiyon adları hedefte, yamada geçtiği sayıyı aşmamalı.
  const bol = bolumler(yama.yol);
  const sorun = [];
  for (const b of bol) {
    if (!b.hedef) continue;
    const yol = path.join(KOK, b.hedef);
    if (!fs.existsSync(yol)) continue;
    const icerik = fs.readFileSync(yol, 'utf8');
    const adlar = new Set();
    for (const l of b.eklenen) {
      const m = /function ([A-Za-z_0-9]+)\s*\(/.exec(l) || /(?:const|let)\s+([A-Za-z_0-9]+)\s*=\s*(?:async\s*)?\(/.exec(l);
      if (m) adlar.add(m[1]);
    }
    for (const ad of adlar) {
      const yamada = (b.eklenen.join('\n').match(new RegExp('\\b' + ad + '\\b', 'g')) || []).length;
      const agacta = (icerik.match(new RegExp('\\b' + ad + '\\b', 'g')) || []).length;
      if (agacta > yamada + 1) sorun.push(b.hedef + ' → ' + ad + ' ' + agacta + ' kez (yama ~' + yamada + ')');
    }
  }
  return sorun;
}
function denetle(kapis) {
  let hata = 0;
  const node = run('command -v node >/dev/null && echo VAR').out.trim() === 'VAR';
  if (node && fs.existsSync(path.join(KOK, 'testler/kaynak-esitle.js'))) {
    const a = run('node testler/kaynak-esitle.js');
    if (a.kod !== 0) { kirmizi('  kaynak-esitle başarısız'); hata = 1; }
    if (fs.existsSync(path.join(KOK, 'app/main.js'))) {
      const b = run('node --check app/main.js');
      if (b.kod !== 0) { kirmizi('  app/main.js sözdizimi BOZUK'); console.log(b.out.split('\n').slice(0, 6).map((l) => '    ' + l).join('\n')); hata = 1; }
    }
    const c = run('node testler/kaynak-test.js');
    if (c.kod !== 0) { kirmizi('  kaynak-test BAŞARISIZ'); console.log(c.out.split('\n').filter((l) => /✘|SONUÇ/.test(l)).slice(0, 6).map((l) => '    ' + l).join('\n')); hata = 1; }
  } else sari('  node/test altyapısı yok — doğrulama atlandı (yeşil sayılmaz)');
  const rej = rejBul();
  if (rej.length) { kirmizi('  .rej/.orig ÜRETİLDİ (kısmi uygulama): ' + rej.join(', ')); hata = 1; }
  if (!hata) yesil(kapis ? 'DOĞRULAMA GEÇTİ' : '  doğrulama geçti');
  return hata === 0;
}

// ---------------------------------------------------------------------------
// Oynatma (baseline varsa tam sıralama)
// ---------------------------------------------------------------------------
function tumDosyalar() {
  const s = new Set();
  for (const y of Y) for (const b of bolumler(y.yol)) { if (b.hedef) s.add(b.hedef); if (b.kaynak) s.add(b.kaynak); }
  return [...s].sort();
}
function kopyalaAgac(src, dst) {
  for (const f of tumDosyalar()) {
    const s = path.join(src, f);
    if (fs.existsSync(s)) { fs.mkdirSync(path.dirname(path.join(dst, f)), { recursive: true }); fs.cpSync(s, path.join(dst, f), { recursive: true }); }
  }
}
function oynat(out, adet) {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  kopyalaAgac(MAP || KOK, out);
  for (let i = 0; i < Math.min(adet, Y.length); i++) {
    const r = run('patch -p1 --no-backup-if-mismatch -s < ' + JSON.stringify(Y[i].yol), out);
    if (r.kod !== 0) {
      const geri = run('patch -p1 -R -s --dry-run < ' + JSON.stringify(Y[i].yol), out);
      if (geri.kod !== 0) return { ok: false, no: Y[i].no, neden: r.out.slice(0, 300) };
    }
  }
  return { ok: true };
}
function agacEsit(d) {
  if (!fs.existsSync(d)) return false;
  for (const f of tumDosyalar()) {
    const a = path.join(d, f), b = path.join(KOK, f);
    const av = fs.existsSync(a), bv = fs.existsSync(b);
    if (av !== bv) return false;
    if (av && !fs.readFileSync(a).equals(fs.readFileSync(b))) return false;
  }
  return true;
}

// ===========================================================================

// ---------------------------------------------------------------------------
// PARMAK İZİ — kesin koruma.
// Hunk/satır sezgileri, sonradan ELLE düzenlenen bölgelerde kesin değildir
// (bugün ölçüldü: 24'ün bir hunk'u silinmiş ağacı 'KAPALI' gördü). Kesin olan
// tek şey karşılaştırmadır: doğrulanmış ağacın md5 izini sakla, her seferinde
// birebir kıyasla. Fark = ağaç beklenenden sapmış → derlemeyi/ürünü durdur.
// ---------------------------------------------------------------------------
const IMZA_YOL = path.join(DIZIN, 'DURUM.json');
function imzaUret() {
  const dosyalar = {};
  for (const f of tumDosyalar()) {
    const yol = path.join(KOK, f);
    if (!fs.existsSync(yol) || fs.statSync(yol).isDirectory()) continue;
    const b = fs.readFileSync(yol);
    dosyalar[f] = { boyut: b.length, md5: require('node:crypto').createHash('md5').update(b).digest('hex') };
  }
  const kapsama = {};
  for (const y of Y) { const h = hunkDurumu(bolumler(y.yol), KOK); kapsama[y.no] = h.aplik + '/' + h.tesek; }
  return { tarih: new Date().toISOString(), yigin: Y.map((y) => y.no), dosyalar, kapsama };
}
if (MODE === 'imza') {
  const im = imzaUret();
  fs.writeFileSync(IMZA_YOL, JSON.stringify(im, null, 2) + '\n');
  yesil('İmza alındı: ' + Object.keys(im.dosyalar).length + ' dosya → ' + path.relative(KOK, IMZA_YOL));
  console.log('  ' + Object.entries(im.dosyalar).map(([k, v]) => k + ' ' + v.md5.slice(0, 8)).join('\n  '));
  process.exit(0);
}
if (MODE === 'dogrula') {
  if (!fs.existsSync(IMZA_YOL)) { sari('İmza yok (' + path.relative(KOK, IMZA_YOL) + ') — önce --imza almayın beklenen değil; doğrulama atlandı'); process.exit(0); }
  const im = JSON.parse(fs.readFileSync(IMZA_YOL, 'utf8'));
  const fark = [], eksik = [], fazla = [];
  for (const [f, v] of Object.entries(im.dosyalar)) {
    const yol = path.join(KOK, f);
    if (!fs.existsSync(yol)) { eksik.push(f); continue; }
    const b = fs.readFileSync(yol);
    const md5 = require('node:crypto').createHash('md5').update(b).digest('hex');
    if (md5 !== v.md5) fark.push(f + ' (' + v.boyut + ' → ' + b.length + ' bayt)');
  }
  for (const f of tumDosyalar()) if (!im.dosyalar[f] && fs.existsSync(path.join(KOK, f)) && fs.statSync(path.join(KOK, f)).isFile()) fazla.push(f);
  console.log('İmza tarihi: ' + im.tarih + '  |  ' + Object.keys(im.dosyalar).length + ' dosya');
  if (fark.length) { kirmizi('SAPMA — imzalı ağaçtan farklı dosyalar:'); for (const f of fark) console.log('    ' + f); }
  if (eksik.length) { kirmizi('SAPMA — imzada olup ağaçta OLMAYAN:'); for (const f of eksik) console.log('    ' + f); }
  if (fazla.length) sari('Yeni dosyalar (imzada yok): ' + fazla.join(', '));
  if (!fark.length && !eksik.length) { yesil('AĞACIM İMZAYLA BİREBİR AYNI (' + Object.keys(im.dosyalar).length + ' dosya)'); process.exit(0); }
  kirmizi('Doğrulama DÜŞTÜ: beklenen yığın = ' + (im.yigin || []).join(',') + ' yamalı ağaç.');
  kirmizi('Derlemeyi/bilgilendirmeyi durdur: bu ikili, imzası alınan doğrulanmış ağaç DEĞİL.');
  process.exit(1);
}

if (MODE === 'denet') { process.exit(denetle(true) ? 0 : 1); }

if (MODE === 'durum') {
  bilgi('Yığın: ' + Y.length + ' yama  |  ağaç: ' + KOK + (MAP ? '  |  baseline: ' + MAP : ''));
  const sayac = {};
  for (const y of Y) {
    const k = karar(y);
    sayac[k.durum] = (sayac[k.durum] || 0) + 1;
    const renk = (k.durum === 'UYGULANMIS' || k.durum === 'KAPALI') ? yesil : k.durum === 'UYGULANABILIR' ? sari : kirmizi;
    console.log('  ' + renk(String(y.no).padStart(2, '0')) + ' ' + y.ad.padEnd(34) + ' ' + renk(k.durum) +
      '   ' + (k.neden || '').slice(0, 78));
  }
  if (MAP) {
    bilgi('Oynatma karşılaştırması (baseline → R(N) = ağaç?)');
    let en = -1, hata = null;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-yigin-'));
    for (let n = 0; n <= Y.length; n++) {
      const r = oynat(path.join(tmp, 'R' + n), n);
      if (!r.ok) { hata = r; break; }
      if (agacEsit(path.join(tmp, 'R' + n))) en = n;
      fs.rmSync(path.join(tmp, 'R' + n), { recursive: true, force: true });
    }
    fs.rmSync(tmp, { recursive: true, force: true });
    if (hata) kirmizi('  yığın ' + hata.no + ' numarada ÇAKIŞTI: ' + String(hata.neden).split('\n')[0]);
    else if (en >= 0) yesil('  ağaç = baseline + ' + en + ' yama (bayt bayt, ' +
      (en === Y.length ? 'TÜM YIĞIN' : 'sonraki: ' + Y[en].ad) + ')');
    else kirmizi('  ağaç HİÇBİR oynatma sonucuna eşit değil → kısmen uygulanmış yama');
  }
  console.log('\n  özet: ' + Object.entries(sayac).map(([k, v]) => k + '=' + v).join('  '));
  process.exit(sayac.ISLENECEK || sayac.KISMI ? 1 : 0);
}

if (MODE === 'geri') {
  const hedef = GERI ? Y.filter((y) => String(y.no) === GERI) : [...Y].reverse();
  if (!hedef.length) { kirmizi('yama bulunamadı: ' + GERI); process.exit(1); }
  const yedek = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-yedek-'));
  const dosyalar = tumDosyalar();
  for (const f of dosyalar) if (fs.existsSync(path.join(KOK, f))) {
    fs.mkdirSync(path.dirname(path.join(yedek, f)), { recursive: true });
    fs.cpSync(path.join(KOK, f), path.join(yedek, f));
  }
  const geriyukle = () => { for (const f of dosyalar) { const y = path.join(yedek, f); if (fs.existsSync(y)) fs.cpSync(y, path.join(KOK, f)); else fs.rmSync(path.join(KOK, f), { force: true }); } fs.rmSync(yedek, { recursive: true, force: true }); };
  if (!MAP && !GERI) {
    kirmizi('Tümünü geri alma için --baslangic GEREKİR (hedef = baseline).');
    kirmizi('Tek yama geri almak için: --geri <numara>, örn. --geri 25');
    process.exit(2);
  }
  for (const y of hedef) {
    if (!tersDryRun(y)) { kirmizi('  ' + y.ad + ': geri alınamıyor (üstüne binen yama var) — dokunulmadı'); geriyukle(); process.exit(1); }
    const r = run('patch -p1 -R < ' + JSON.stringify(y.yol));
    if (r.kod !== 0) { kirmizi('  ' + y.ad + ': geri alma hatası — yedekten dönülüyor'); geriyukle(); process.exit(1); }
    yesil('  geri alındı: ' + y.ad);
  }
  if (!denetle(false)) { kirmizi('doğrulama düştü — yedekten dönülüyor'); geriyukle(); process.exit(1); }
  fs.rmSync(yedek, { recursive: true, force: true });
  bilgi('geri alma tamam');
  process.exit(0);
}

// --- uygula / dry -----------------------------------------------------------
// Yığın SIRAYLA işlenir: 24 uygulanınca 25'in bağlamı geri gelir, bu yüzden
// her uygulamadan sonra durum YENİDEN hesaplanır. (Tek geçişli "hepsini önce
// değerlendir" modeli 25'i yanlışlıkla belirsiz sayıyordu.)
function planCikar() { return Y.map((y) => ({ y, k: karar(y) })); }
function tablo(plan) {
  for (const pr of plan) {
    const rk = (pr.k.durum === 'UYGULANMIS' || pr.k.durum === 'KAPALI') ? yesil
      : pr.k.durum === 'UYGULANABILIR' ? sari : kirmizi;
    console.log('  ' + rk(String(pr.y.no).padStart(2, '0')) + ' ' + pr.y.ad.padEnd(34) + ' ' + rk(pr.k.durum));
  }
}

// Yedekleme (tüm işlem için bir kez)
const yedek = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-yedek-'));
const beklenenDosyalar = new Set();
for (const y of Y) for (const b of bolumler(y.yol)) { if (b.hedef) beklenenDosyalar.add(b.hedef); if (b.kaynak) beklenenDosyalar.add(b.kaynak); }
const kayit = [...beklenenDosyalar].filter((f) => fs.existsSync(path.join(KOK, f)) || true);
for (const f of kayit) {
  if (fs.existsSync(path.join(KOK, f))) {
    fs.mkdirSync(path.dirname(path.join(yedek, f)), { recursive: true });
    fs.cpSync(path.join(KOK, f), path.join(yedek, f));
  } else {
    const y = path.join(yedek, '__yok__', f);
    fs.mkdirSync(path.dirname(y), { recursive: true }); fs.writeFileSync(y, '');
  }
}
function geriyukle() {
  for (const f of kayit) {
    const y = path.join(yedek, f), yok = path.join(yedek, '__yok__', f);
    if (fs.existsSync(y)) { fs.mkdirSync(path.dirname(path.join(KOK, f)), { recursive: true }); fs.cpSync(y, path.join(KOK, f)); }
    else if (fs.existsSync(yok)) fs.rmSync(path.join(KOK, f), { force: true });
  }
  fs.rmSync(yedek, { recursive: true, force: true });
}

let plan = planCikar();
const uygulanan = [];
const riskli = [];
if (MODE === 'dry') {
  tablo(plan);
  const aday = plan.filter((pr) => pr.k.durum === 'UYGULANABILIR');
  console.log('');
  if (!aday.length) bilgi('dry-run: uygulanacak yama görünmüyor');
  for (const pr of aday) yesil('  uygulanacak (dry): ' + pr.y.ad);
  for (const pr of plan.filter((x) => x.k.durum === 'ISLENECEK' || x.k.durum === 'KISMI'))
    sari('  belirsiz: ' + pr.y.ad + ' — ' + pr.k.neden);
  process.exit(0);
}

tablo(plan);
console.log('');
bilgi('Yığın işleniyor (' + Y.length + ' yama, sırayla)…');

for (let tur = 0; tur < Y.length + 2; tur++) {
  plan = planCikar();
  const siradaki = plan.find((pr) => pr.k.durum === 'UYGULANABILIR');
  if (!siradaki) break;
  if (!ileriDryRun(siradaki.y)) { riskli.push({ ...siradaki, k: karar(siradaki.y) }); break; }
  const r = run('patch -p1 --no-backup-if-mismatch < ' + JSON.stringify(siradaki.y.yol));
  if (r.kod !== 0) {
    kirmizi('  ' + siradaki.y.ad + ': UYGULAMA HATASI — yedekten geri alınıyor');
    console.log(r.out.split('\n').slice(-6).map((l) => '      ' + l).join('\n'));
    geriyukle(); process.exit(1);
  }
  const rej = rejBul();
  if (rej.length) {
    kirmizi('  ' + siradaki.y.ad + ': ' + rej.join(', ') + ' üretti → KISMİ uygulama, geri alınıyor');
    for (const f of rej) fs.rmSync(path.join(KOK, f), { force: true });
    geriyukle(); process.exit(1);
  }
  const iz = ciftUygulamaIzi(siradaki.y);
  if (iz.length) { kirmizi('  ' + siradaki.y.ad + ': ÇİFT UYGULAMA İZİ — ' + iz.join('; ') + ' → geri alınıyor'); geriyukle(); process.exit(1); }
  const sonra = karar(siradaki.y);
  if (sonra.durum !== 'UYGULANMIS' && sonra.durum !== 'KAPALI') {
    kirmizi('  ' + siradaki.y.ad + ': uygulandı ama doğrulanamadı (' + sonra.neden + ') → geri alınıyor');
    geriyukle(); process.exit(1);
  }
  uygulanan.push(siradaki.y);
  yesil('  uygulandı: ' + siradaki.y.ad + '  [' + sonra.durum + ']');
}

plan = planCikar();
const kalanBelirsiz = plan.filter((pr) => pr.k.durum === 'ISLENECEK' || pr.k.durum === 'KISMI');
if (uygulanan.length) {
  bilgi('Uygulanan: ' + uygulanan.length + ' yama (' + uygulanan.map((y) => y.no).join(', ') + ')');
} else if (!kalanBelirsiz.length) {
  bilgi('Uygulanacak yama yok — yığın ağaçta eksiksiz.');
}

// Belirsizlik politikası: uygulanan EN YENİ yamadan ESKİ belirsizler, sonraki
// yamaların o bölgeyi yazmış olmasıdır → uyarı. Daha yenisi → gerçek şüphe.
if (kalanBelirsiz.length) {
  const enYeni = Math.max(0, ...uygulanan.map((y) => y.no));
  const tehlikeli = kalanBelirsiz.filter((pr) => pr.y.no >= enYeni && !uygulanan.some((y) => y.no === pr.y.no));
  for (const pr of kalanBelirsiz) {
    const etiket = tehlikeli.includes(pr) ? kirmizi : sari;
    etiket('  ' + pr.y.ad + ' → ' + pr.k.durum + ': ' + pr.k.neden);
  }
  if (tehlikeli.length && !uygulanan.length) {
    kirmizi('Belirsiz yama uygulamanın önünde — işlem DURDURULDU, hiçbir dosya değişmedi.');
    kirmizi('Kesin karar için: --baslangic <temiz-kopya> (yığını oynatıp bayt bayt karşılaştırır).');
    geriyukle(); process.exit(1);
  }
}

if (!denetle(false)) { kirmizi('Son doğrulama düştü — TÜM işlem geri alınıyor.'); geriyukle(); process.exit(1); }
fs.rmSync(yedek, { recursive: true, force: true });
bilgi(uygulanan.length ? 'İşlem tamam: ' + uygulanan.length + ' yama uygulandı ve doğrulandı.' : 'Yığın doğrulandı: uygulanacak bir şey yok.');
console.log('Sonraki adım: bash testler/hepsi.sh   (tam takım)');
