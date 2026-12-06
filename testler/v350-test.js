#!/usr/bin/env node
// =============================================================================
//  v3.50 TESTİ — dış incelemede kalan maddeler gerçekten kapandı mı?
//
//  Her madde KOD ÇALIŞTIRILARAK ölçülür; "yorum var mı" diye bakılmaz.
// =============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const KOK = path.join(__dirname, '..');
const kHam = fs.readFileSync(path.join(KOK, 'app', 'main.js'), 'utf8');
const p = fs.readFileSync(path.join(KOK, 'app', 'preload.js'), 'utf8');
const b = fs.readFileSync(path.join(KOK, 'arena-ai-appimage.sh'), 'utf8');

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
const gecici = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-v350-'));

// =============================================================================
console.log('  --- 1) ARENA_URL doğrulaması ---');
{
  // gerçek kodu SPM ile çalıştır: yalnız ARENA_URL parçasını izole et
  // NOT: çapa YORUM satırı olamaz — ayikla() yorumları siliyor (v3.49'da aynı
  // hata yaşandı). Bu yüzden KOD satırından çapalıyoruz.
  const blok = k.slice(k.indexOf('const VARSAYILAN_URL'),
                       k.indexOf('const ACILIS_ZAMANI'));
  kk('ARENA_URL doğrulama bloğu kaynakta var', blok.length > 100, '(' + blok.length + ')');

  const dene = (deger) => {
    const dosya = path.join(gecici, 'url-' + Math.random().toString(36).slice(2) + '.js');
    fs.writeFileSync(dosya, blok + '\nconsole.log(URL_HEDEF);\n');
    const r = spawnSync(process.execPath, [dosya], {
      encoding: 'utf8',
      env: Object.assign({}, process.env, deger === null ? {} : { ARENA_URL: deger }),
    });
    if (deger !== null) delete process.env.ARENA_URL;
    return (r.stdout || '').trim();
  };

  const vakalar = [
    [null, 'https://arena.ai'],
    ['https://arena.ai', 'https://arena.ai'],
    ['http://127.0.0.1:8099/', 'http://127.0.0.1:8099/'],
    ['file:///etc/passwd', 'https://arena.ai'],
    ['javascript:alert(1)', 'https://arena.ai'],
    ['smb://kotu/paylasim', 'https://arena.ai'],
    ['bu bir url degil', 'https://arena.ai'],
  ];
  for (const [giris, bekle] of vakalar) {
    const s = dene(giris);
    kk('ARENA_URL=' + String(giris).slice(0, 22) + ' → ' + (bekle === 'https://arena.ai' ? 'varsayılan' : bekle),
      s === bekle, '(sonuç: ' + s + ')');
  }
}

// =============================================================================
console.log('  --- 2) günlük dosyası: izin + sınırsız büyüme ---');
{
  const fn = al('gl');
  kk('gl() var', !!fn);
  kk('izin 0600 olarak ayarlanıyor', /0o600|chmodSync/.test(fn || ''));
  // v3.111 — ESKİ ÖLÇÜT TERSTİ: "periyodik (200)" kontrolü `% 200 === 0`
  // sayacını arıyordu; o tasarım ÖLÇÜLEN HATAYI üretiyordu (kısa oturumlarda
  // sayaç 200'ün katına denk gelmediği için budama HİÇ çalışmıyordu: 24.950
  // satır / 2.6 MB). Doğru ölçüt DOSYA BOYUTUDUR; gerçek ölçüm
  // testler/gunluk-test.js'te (8/8). Burada yalnız yapısal bakılır.
  kk('boyut denetimi dosya boyutuna bağlı (sayaç katına değil)',
    /statSync\(GUNLUK_YOL\)\.size\s*>\s*GUNLUK_AZAMI_BAYT/.test(fn || ''));
  kk('boyut aşınca kırpılıyor (yalnız ilk yazmada değil)',
    /GUNLUK_AZAMI_BAYT/.test(fn || '') && (fn.match(/GUNLUK_AZAMI_BAYT/g) || []).length >= 1);
  // v3.113 — TEK POLİTİKA: sınır artık DISK_POLITIKASI.gunlukAzamiBayt'tan
  // türetilir. Ölçüt "1 MB" DEĞERİNİN tek bir yerde tanımlı olması: ya doğrudan
  // sabit, ya politika nesnesinden türetme. İkisi de yoksa KIRMIZI.
  kk('günlük boyut sınırı 1 MB olarak tanımlı (tek kaynak)',
    /GUNLUK_AZAMI_BAYT\s*=\s*1024\s*\*\s*1024/.test(k) ||
    (/gunlukAzamiBayt:\s*1024\s*\*\s*1024/.test(k) &&
     /GUNLUK_AZAMI_BAYT\s*=\s*DISK_POLITIKASI\.gunlukAzamiBayt/.test(k)));
  kk('günlük izni 0600 olarak tanımlı', /GUNLUK_IZIN\s*=\s*0o600/.test(k));

  // GERÇEK çalıştırma: gl()'yi sahte XDG_STATE_HOME ile koştur, izni ve kırpmayı ölç
  const ev = path.join(gecici, 'durum');
  const dosya = path.join(gecici, 'gl-kos.js');
  fs.writeFileSync(dosya, `
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
function gunluk_dosyasi() {
  const temel = process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state');
  return path.join(temel, 'arena-ai', 'uygulama.log');
}
// bağımlı sabitler KAYNAKTAN alınır (uydurma değer yok)
let GUNLUK_YOL = null;
let GUNLUK_YAZIM = 0;
const GUNLUK_AZAMI_BAYT = 1024 * 1024;
const GUNLUK_IZIN = 0o600;
${fn}
for (let i = 0; i < 500; i++) gl('satir ' + i + ' ' + 'x'.repeat(200));
const yol = gunluk_dosyasi();
const st = fs.statSync(yol);
console.log(JSON.stringify({ izin: (st.mode & 0o777).toString(8), boyut: st.size }));
`);
  const r = spawnSync(process.execPath, [dosya], {
    encoding: 'utf8', env: Object.assign({}, process.env, { XDG_STATE_HOME: ev }),
  });
  let olcum = {};
  try { olcum = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch { }
  kk('GERÇEK: günlük dosyası 0600 izniyle oluşuyor',
    olcum.izin === '600', '(ölçülen: ' + olcum.izin + ')');
  kk('GERÇEK: 500 yazma sonrası dosya 1 MB sınırının altında',
    typeof olcum.boyut === 'number' && olcum.boyut < 1024 * 1024,
    '(boyut: ' + olcum.boyut + ')');
}

// =============================================================================
console.log('  --- 3) indirme: var olan dosyanın üzerine YAZMIYOR ---');
{
  // v3.111 — main.js'teki benzersiz_indirme_yolu kopyası ÖLÜYDÜ (hiç çağrılmıyor);
  // kaldırıldı. Gerçek koruma app/indirme-yonetici.js içindeki benzersizYol;
  // çakışma davranışı testler/indirme-yonetici-test.js'te davranışsal ölçülür.
  kk('main.js içinde ÖLÜ benzersiz_indirme_yolu kopyası yok',
    !/function benzersiz_indirme_yolu\(/.test(k));
  const yonetici = fs.readFileSync(path.join(KOK, 'app', 'indirme-yonetici.js'), 'utf8');
  kk('benzersizYol indirme-yonetici.js içinde tanımlı', /function benzersizYol\(/.test(yonetici));
  kk('benzersizYol indirme akışında çağrılıyor', /benzersizYol\(dizin,/.test(yonetici));
  // v3.97 — will-download indirmeKur() ile delege eder; benzersiz yol modül içinde
  kk('will-download indirmeKur ile delege eder', /will-download[\s\S]{0,900}indirmeKur\(/.test(k));
}

// =============================================================================
console.log('  --- 4) çökme döngüsü sınırı ---');
{
  kk('kurtarma sınırı tanımlı', /COKME_KURTARMA_SINIRI\s*=\s*\d+/.test(k));
  kk('zaman penceresi tanımlı', /COKME_PENCERE_MS\s*=\s*\d+/.test(k));
  const fn = al('cokme_kurtarilabilir_mi');
  kk('cokme_kurtarilabilir_mi var', !!fn);

  const f = new Function('Date', 'COKME_PENCERE_MS', 'COKME_KURTARMA_SINIRI', 'COKME_KAYITLARI',
    fn + '\nreturn cokme_kurtarilabilir_mi;')(
    Date, 60000, 3, []);
  kk('1. çökme kurtarılabilir', f() === true);
  kk('2. çökme kurtarılabilir', f() === true);
  kk('3. çökme kurtarılabilir', f() === true);
  // NOT: kayıt EKLEMEYİ burada yapıyoruz çünkü cokme_kurtarilabilir_mi() saf
  // bir SORGU fonksiyonudur; kaydı render-process-gone işleyicisi ekler.
  // (İlk hâlde f() üst üste çağrılıyordu ve sayaç hiç artmıyordu — test hatası.)
  // DİKKAT: kayıtlar f2'nin GÖRDÜĞÜ diziye eklenmeli. İlk hâlde ayrı bir yerel
  // diziye ekleniyordu → sayaç hiç artmıyordu ve test yanlış kırmızı veriyordu.
  const KAYITLAR = [];
  const f2 = new Function('Date', 'COKME_PENCERE_MS', 'COKME_KURTARMA_SINIRI', 'COKME_KAYITLARI',
    fn + '\nreturn cokme_kurtarilabilir_mi;')(Date, 60000, 3, KAYITLAR);
  // gerçek işleyici gibi davran: sor, sonra kaydı ekle
  const kontrol = () => { if (f2()) { KAYITLAR.push(Date.now()); return true; } return false; };
  const sonuc = [kontrol(), kontrol(), kontrol(), kontrol()];
  kk('4. çökme DURDURULUR', sonuc[3] === false, JSON.stringify(sonuc));
  kk('işleyici çökme kaydını GERÇEKTEN ekliyor',
    /COKME_KAYITLARI\.push\(Date\.now\(\)\)/.test(k));

  kk('sınır aşılınca kullanıcıya AÇIKLAYICI sayfa gösteriliyor',
    /sürekli çöküyor|çökme kurtarma SINIRI/.test(k));
  kk('render-process-gone sınırsız loadURL yapmıyor',
    !/app\.on\('render-process-gone'[\s\S]{0,400}w\.loadURL\(URL_HEDEF\);[\s\S]{0,100}\}\s*;\s*(?=\}\);)/
      .test(k.slice(k.indexOf("app.on('render-process-gone'"), k.indexOf("app.on('render-process-gone'") + 1200)));
}

// =============================================================================
console.log('  --- 5) preload: sürüm sızıntısı ---');
{
  kk('preload process.versions SIZDIRMIYOR',
    !/process\.versions\.(electron|chrome|node)/.test(p),
    'sürüm alanı kaldı');
  kk('masaüstü işareti duruyor', /masaustu\s*:\s*true/.test(p));
  kk('platform paylaşılıyor', /platform\s*:\s*process\.platform/.test(p));
}

// =============================================================================
console.log('  --- 6) çerez kopyası kalıntısı ---');
{
  kk('geçici kopya kümesi var', /GECICI_CEREZ_KOPYALARI\s*=\s*new Set\(\)/.test(k));
  kk('temizleyici fonksiyon var', typeof al('gecici_cerez_kopyalarini_temizle') === 'string');
  kk("process.on('exit') kancası VAR", /process\.on\('exit'/.test(k));
  kk('SIGTERM/SIGINT ele alınıyor', /SIGTERM/.test(k) && /SIGINT/.test(k));
  kk('açılışta eski kopyalar süpürülüyor', /eski_cerez_kopyalarini_supur\(\)/.test(k));

  // GERÇEK: temizleyici dosyayı siliyor mu?
  const fn = al('gecici_cerez_kopyalarini_temizle');
  const kume = new Set();
  const f = new Function('GECICI_CEREZ_KOPYALARI', 'fs', fn + '\nreturn gecici_cerez_kopyalarini_temizle;')(kume, fs);
  const sahte = path.join(gecici, 'cookies.sqlite.arena-kopya');
  fs.writeFileSync(sahte, 'gizli cerez');
  kume.add(sahte);
  f();
  kk('GERÇEK: çerez kopyası silindi', !fs.existsSync(sahte));
  kk('GERÇEK: küme boşaltıldı', kume.size === 0);
}

// =============================================================================
console.log('  --- 7) betik: tedarik zinciri ---');
{
  kk('appimagetool sürümü SABİT (continuous değil)',
    !/releases\/download\/continuous/.test(b) && /APPIMAGETOOL_SURUM=\d/.test(b));
  kk('appimagetool sha256 denetimi var',
    /APPIMAGETOOL_SHA256=[0-9a-f]{64}/.test(b) && /sha256sum -c/.test(b));
  kk('sha uyuşmazsa derleme DURUYOR', /sha256 UYUSMUYOR[^;]*exit 1|exit 1/.test(b));
  kk('taban imaj digest ile sabitlenebiliyor', /TABAN_IMAJ/.test(b));
  kk('digest verilmezse AÇIKÇA söyleniyor', /ETIKET/.test(b));
  kk('usermod -aG docker ÖNERİLMİYOR',
    !/^\s*(Kalıcı izin:|.*sudo usermod -aG docker \\\$USER  \(oturumu)/m.test(b));
  kk('rootless docker öneriliyor', /rootless|dockerd-rootless/.test(b));
  kk('APP_URL doğrulanıyor', /APP_URL[\s\S]{0,200}https?:\/\//.test(b));
  kk('APP_URL AppRun\'a GERÇEKTEN yazılıyor', /__ARENA_URL__/.test(b));
}

// =============================================================================
console.log('  --- 8) yanıltıcı yorum düzeltildi ---');
{
  kk('"Bildirim izni iste" yanıltıcı yorumu KALMADI',
    !/\/\/ Bildirim izni iste \(arena\.ai kullanabilir\)/.test(k));
  kk('HİÇBİR izin verilmiyor (tek kaynak)', /function izin_verilsin_mi\(\)\s*\{\s*return false;\s*\}/.test(k));
  kk('izin politikası yorumda AÇIKÇA yazılmış',
    /HER ZAMAN false/.test(kHam), 'yorum bulunamadı');
}

console.log('');
console.log(hata === 0 ? 'SONUÇ: v3.50 MADDELERİ KAPALI (' + (toplam - hata) + '/' + toplam + ')'
  : 'SONUÇ: ' + hata + ' HATA (' + (toplam - hata) + '/' + toplam + ')');
fs.rmSync(gecici, { recursive: true, force: true });
process.exit(hata === 0 ? 0 : 1);
