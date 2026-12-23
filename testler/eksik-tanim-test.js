// v3.61 — ÇAĞRILAN AMA TANIMLI OLMAYAN FONKSİYON DENETİMİ
//
// ÖLÇÜLEN HATA (v3.61 geliştirmesi sırasında, kendi elimle):
// Ayna fonksiyonlarını eklerken bir blok silme işlemi fazla gitti ve
// `surum_coz`, `surum_karsilastir`, `guncelleme_karari`, `minisign_dogrula`
// ve `manifest_dogrula` TANIMSIZ kaldı. `node --check` SÖZDİZİMİ temiz dedi
// (tanımsız fonksiyon sözdizimi hatası değildir); testler de "dosya var mı"
// diye baktığı için sessizce geçti. Ancak GERÇEK KOŞUDA:
//   [selftest] HATA istisna: manifest_dogrula is not defined
//   SELFTEST ÇIKIŞ=1
// Bu test o boşluğu kapatır: main.js içinde ÇAĞRILAN ama TANIMLI OLMAYAN
// her fonksiyonu kırmızı olarak gösterir.
const fs = require('node:fs');
const path = require('node:path');

const MAIN = path.join(__dirname, '..', 'app', 'main.js');
const src = fs.readFileSync(MAIN, 'utf8');
let gecen = 0, kalan = 0;
const ok = (ad, kosul, ayrinti) => {
  if (kosul) { gecen++; console.log('  ✔ ' + ad); }
  else { kalan++; console.log('  ✘ ' + ad + (ayrinti ? ' — ' + ayrinti : '')); }
};

// --- tanımlı fonksiyonlar ---
const tanimli = new Set();
for (const m of src.matchAll(/(?:^|\n)\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g)) tanimli.add(m[1]);
for (const m of src.matchAll(/(?:^|\n)\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function|\()/g)) tanimli.add(m[1]);
for (const m of src.matchAll(/(?:^|\n)\s*class\s+([A-Za-z_$][\w$]*)/g)) tanimli.add(m[1]);
// v3.112+ : modüle çıkarılan semboller (require destructuring) de tanımlıdır.
for (const m of src.matchAll(/(?:^|\n)\s*(?:const|let|var)\s*\{([^}]+)\}\s*=\s*require\(/g)) {
  for (const part of m[1].split(',')) {
    const name = part.trim().split(/\s+as\s+|\s*:\s*/).pop().trim();
    if (/^[A-Za-z_$][\w$]*$/.test(name)) tanimli.add(name);
  }
}

// --- güvenlik/kritik yollarda ÇAĞRILAN ve TANIMLI OLMAK ZORUNDA olanlar ---
// (elle seçilmiş liste: yanlış pozitif üretmeyen, gerçek risk taşıyan adlar)
const ZORUNLU = [
  'surum_coz', 'surum_karsilastir', 'guncelleme_karari',
  'minisign_dogrula', 'manifest_dogrula',
  'guncelleme_kaynagi_oku', 'guncelleme_paketi_hazirla', 'guncelleme_atomik_yerlestir',
  'guncelleme_denetle', 'guncelleme_uygula', 'guncelleme_klasoru',
  'github_app_guncelleme_kontrol',
  'guvenli_adres_mi', 'harici_ac', 'harici_engelle',
  'bilinen_pencere_mi', 'pencere_olustur', 'yeni_pencere_ac',
  'kullanici_girise_tikladi', 'giris_adresi_mi', 'arena_adresi_mi',
  'google_red_mi', 'dialog_yerine_bildirim',
  'ayna_acik_mi', 'ayna_indir', 'ayna_manifest_id', 'ayna_manifest_imza_id',
  'guncelleme_ayna_hazirla',
  'eski_cerez_kopyalarini_supur', 'cikis',
  'boot_sayac_oku', 'boot_sayac_yaz', 'boot_sayac_artir', 'boot_sayac_sifirla', 'rollback_yedegi_bul',
  // disk kotası/retention (v3.113)
  'diski_tart', 'onbellek_klasorleri', 'disk_kullanim_raporu', 'onbellek_kotasini_uygula',
  'disk_kullanimini_goster', 'disk_temizligi_calistir', 'disk_temizle_ve_bildir',
  // yanıtsız pencere kurtarması (v3.113)
  'pencere_yanit_izle', 'cokme_kurtarilabilir_mi',
];

console.log('1) Güvenlik/güncelleme yolundaki fonksiyonlar TANIMLI');
{
  const eksik = ZORUNLU.filter((ad) => {
    if (tanimli.has(ad)) return false;
    // gerçekten çağrılıyor mu? (çağrılmıyorsa tanımsızlığı zararsız)
    return new RegExp('(?<![.\\w$])' + ad + '\\s*\\(').test(src);
  });
  ok('çağrılan zorunlu fonksiyonların hepsi tanımlı', eksik.length === 0,
     'TANIMSIZ: ' + eksik.join(', '));
}

console.log('2) Her zorunlu fonksiyon en az bir kez çağrılıyor (ölü tanım yok)');
{
  const hicCagrilmayan = ZORUNLU.filter((ad) =>
    !new RegExp('(?<![.\\w$])' + ad + '\\s*\\(').test(src));
  ok('çağrılmayan zorunlu fonksiyon yok', hicCagrilmayan.length === 0,
     hicCagrilmayan.join(', '));
}

console.log('3) Güncelleme doğrulama zinciri EKSİKSİZ');
{
  const zincir = ['minisign_dogrula', 'manifest_dogrula', 'guncelleme_karari',
                  'guncelleme_paketi_hazirla', 'guncelleme_atomik_yerlestir'];
  const yok = zincir.filter((a) => !tanimli.has(a));
  ok('beş adımlı zincir tam', yok.length === 0, yok.join(', '));
  // imza denetimi gerçekten PAKET içeriği üzerinde mi? (tek kaynak modül)
  const cekirdekSrc = fs.readFileSync(path.join(__dirname, '..', 'app', 'guncelleme-cekirdek.js'), 'utf8');
  ok('minisign_dogrula imzayı İÇERİK üzerinde doğruluyor',
     /function minisign_dogrula\(icerikTamponu/.test(cekirdekSrc) || /function minisign_dogrula\(icerikTamponu/.test(src));
}

console.log('4) Selftest "tanımsız fonksiyon" istisnasını yakalıyor');
{
  // selftest bir istisna olursa BAŞARISIZ olmalı (yutulmamalı)
  ok('selftest istisnayı HATA olarak yazıyor', /selftest\] HATA istisna/.test(src));
  ok('istisna sonrası BASARISIZ dönüyor', /SONUC: BASARISIZ/.test(src));
}

console.log('');
console.log(gecen + '/' + (gecen + kalan) + ' geçti');
if (kalan > 0) { console.log('SONUÇ: ' + kalan + ' HATA'); process.exit(1); }
console.log('SONUÇ: TÜM ZORUNLU FONKSİYONLAR TANIMLI');
