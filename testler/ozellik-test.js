// Uygulama özellikleri + güvenlik kancaları (v3.33–3.35)
const fs = require('node:fs');
const path = require('node:path');
const k = fs.readFileSync(path.join(__dirname, '..', 'app', 'main.js'), 'utf8');
const p = fs.readFileSync(path.join(__dirname, '..', 'app', 'preload.js'), 'utf8');

let hata = 0;
const kk = (ad, ok, ek) => { if (!ok) hata++; console.log((ok ? '  ✔ ' : '  ✘ ') + ad + (ok ? '' : '  ' + (ek || ''))); };

// --- sağ tık menüsü ---
kk('sağ tık: bağlantı öğeleri', /Bağlantıyı yeni pencerede aç/.test(k));
kk('sağ tık: seçim öğeleri', /Seçimi ara/.test(k));
kk('sağ tık: metin alanında Geri Al/Yinele (v3.38)', /isEditable\)[\s\S]{0,400}label: 'Geri Al'/.test(k));

// --- preload: bul şeridi + indirme bildirimi ---
kk('preload: Ctrl+F şeridi', p.includes('arena:bul-ac') && /attachShadow/.test(p));
kk('preload: indirme bildirimi', p.includes('arena:indirme-bitti'));

// --- güvenlik ---
// v3.41: izin kararı tek kaynakta (izin_verilsin_mi) ve DAİMA false döner
kk('ana: izin kararı fonksiyonu DAİMA reddediyor',
  /function izin_verilsin_mi\([^)]*\)\s*\{\s*return false;\s*\}/.test(k));
kk('ana: izin kontrol katmanı bu kararı kullanıyor',
  /setPermissionCheckHandler[\(\s\S]{0,200}izin_verilsin_mi\(/.test(k));
kk('ana: izin istek katmanı bu kararı kullanıyor',
  /setPermissionRequestHandler[\(\s\S]{0,200}izin_verilsin_mi\(/.test(k));
kk('ana: indirme yöneticisi', /on\('will-download'/.test(k));
kk('ana: sertifika hatası', /on\('certificate-error'/.test(k));
kk('ana: çökme kurtarma', /on\('render-process-gone'/.test(k));
kk('ana: webview yasak', /will-attach-webview/.test(k));
kk('ana: Ctrl+F IPC kanalı', /ipcMain\.on\('arena:bul-sonuc'/.test(k));
kk('ana: harici tarayıcı yalnız 1 ÇAĞRI', (k.match(/shell\.openExternal\s*\(/g) || []).length === 1);
kk('ana: güvenli protokol fonksiyonu var', /function guvenli_adres_mi\(/.test(k));
kk('ana: indirme dosya adı temizleme var', /function dosya_adi_temizle\(/.test(k));
// v3.42: yorumları ayıkla + ayarın tek kaynağından geldiğini de ölç
kk('ana: sandbox: false KODDA geçmiyor',
  !/sandbox:\s*false/.test(k.split('\n').map(function (l) {
    const i = l.indexOf('//'); return i >= 0 ? l.slice(0, i) : l;
  }).join('\n')));
kk('ana: sandbox ayarı tek kaynaktan geliyor',
  /function guvenli_web_preferences\([\s\S]{0,300}sandbox:\s*true/.test(k));

// --- menü (v3.34/3.35) ---
const menuBolumu = k.slice(k.indexOf('function uygulama_menusu'));
kk('ana: menüde role kalmadı', !/role:\s*'/.test(menuBolumu));
kk('ana: alt pencerelerde uygulama menüsü atanıyor', /y\.setMenu\(uygulama_menusu\(\)\)/.test(k));
kk('ana: giriş penceresinde de aynı menü', /giris_penceresi\.setMenu\(uygulama_menusu\(\)\)/.test(k));
kk('ana: menü çubuğu did-finish-load sonrası görünür kılınıyor',
  /did-finish-load[\s\S]{0,200}setMenuBarVisibility\(true\)/.test(k));

// --- pencere kotası (v3.35) ---
kk('ana: pencere kotası tanımlı', /const PENCERE_LIMIT = \d+/.test(k));
kk('ana: hız sınırı tanımlı', /PENCERE_HIZ_LIMIT = \d+/.test(k));

console.log('');
const toplam = 22;
console.log(hata === 0 ? 'SONUÇ: ÖZELLİKLER DOĞRU (' + (toplam - hata) + '/' + toplam + ')'
  : 'SONUÇ: ' + hata + ' HATA (' + (toplam - hata) + '/' + toplam + ')');
process.exit(hata === 0 ? 0 : 1);
