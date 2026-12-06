#!/usr/bin/env node
// Güncelleme kaos testleri (v3.111, sıralı iş #4).
// Her senaryo GERÇEK modülleri (guncelleme/akis.js + cekirdek.js) ve GERÇEK
// dosya sistemini (izole geçici klasörde) kullanır — değişken mock YOK.
// İddia: güncelleme akışı olağanüstü durumlarda çökmez; reddedilen her şey
// engellenmiş durur, hedef (.part/.bak dahil) bozulmadan kalır.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const kripto = require('node:crypto');

const cekirdek = require(path.join(__dirname, '..', 'guncelleme', 'cekirdek.js'));
const akis = require(path.join(__dirname, '..', 'guncelleme', 'akis.js'));

let gecen = 0, kalan = 0;
function kontrol(ad, kosul) {
  if (kosul) { gecen += 1; console.log('  ✔ ' + ad); }
  else { kalan += 1; console.log('  ✘ ' + ad); }
}

// test-guncelleme.js ile aynı anahtar/imza deseni (sabit test anahtarı yok)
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

const ANA = anahtarUret();
const ANA_TAMAM = Buffer.from('ARENA-3.100.0-TAM-' + 'x'.repeat(8192));
const ANA_ESKI = Buffer.from('ARENA-3.99.0-KURULU-' + 'y'.repeat(8192));

function depoKur({ paket = ANA_TAMAM, surum = '3.100.0', imzaliSurum = null, shaDegisik = null, manifestImzasi = true } = {}) {
  const kok = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-kaos-'));
  const kaynak = path.join(kok, 'kaynak');
  const kurulu = path.join(kok, 'kurulu');
  fs.mkdirSync(kaynak, { mode: 0o700 });
  fs.mkdirSync(kurulu, { mode: 0o700 });
  fs.writeFileSync(path.join(kaynak, 'ArenaAI-x86_64.AppImage'), paket);
  fs.writeFileSync(path.join(kaynak, 'ArenaAI-x86_64.AppImage.minisig'),
    imzala(paket, ANA, 'surum:' + (imzaliSurum || surum)));
  const sha = shaDegisik || kripto.createHash('sha256').update(paket).digest('hex');
  const metin = JSON.stringify({ surum, dosya: 'ArenaAI-x86_64.AppImage', sha256: sha }, null, 2) + '\n';
  fs.writeFileSync(path.join(kaynak, 'guncelleme.json'), metin);
  if (manifestImzasi) {
    fs.writeFileSync(path.join(kaynak, 'guncelleme.json.minisig'),
      imzala(Buffer.from(metin, 'utf8'), ANA, 'surum:' + surum));
  }
  const hedef = path.join(kurulu, 'ArenaAI-x86_64.AppImage');
  fs.writeFileSync(hedef, ANA_ESKI, { mode: 0o755 });
  return { kok, kaynak, kurulu, hedef };
}
function partKaldimi(kurulu) {
  return fs.readdirSync(kurulu).filter((f) => f.endsWith('.part'));
}

console.log('=== GÜNCELLEME KAOS TESTLERİ (akis.js + cekirdek.js, gerçek fs) ===');

// --- Kaos 1: kaynak klasörü hiç yok ---
{
  const yok = path.join(os.tmpdir(), 'arena-kaos-yok-' + Date.now());
  let r = null;
  try { r = akis.kaynagi_oku(yok, ANA.genelB64); } catch (e) { r = { durum: 'firLADI', neden: String(e) }; }
  kontrol('kaos1: olmayan klasör çökme yapmaz', r && r.durum === 'yok', r && r.neden);
}

// --- Kaos 2: klasör var, guncelleme.json yok ---
{
  const s = depoKur();
  fs.unlinkSync(path.join(s.kaynak, 'guncelleme.json'));
  const r = akis.kaynagi_oku(s.kaynak, ANA.genelB64);
  kontrol('kaos2: manifest yoksa "yok"', r.durum === 'yok', r.neden);
}

// --- Kaos 3: manifest JSON bozuk (sözdizimi) ---
{
  const s = depoKur();
  fs.writeFileSync(path.join(s.kaynak, 'guncelleme.json'), '{bozuk json,,');
  const r = akis.kaynagi_oku(s.kaynak, ANA.genelB64);
  kontrol('kaos3: bozuk manifest "hata" verir, fırlatmaz', r.durum === 'hata', r.neden);
}

// --- Kaos 4: dosya adı path-traversal ---
{
  const s = depoKur();
  const metin = JSON.stringify({ surum: '3.100.0', dosya: '../etc/passwd', sha256: 'a'.repeat(64) }) + '\n';
  fs.writeFileSync(path.join(s.kaynak, 'guncelleme.json'), metin);
  fs.writeFileSync(path.join(s.kaynak, 'guncelleme.json.minisig'), imzala(Buffer.from(metin), ANA, 'surum:3.100.0'));
  const r = akis.kaynagi_oku(s.kaynak, ANA.genelB64);
  kontrol('kaos4: traversal manifest reddedilir', r.durum === 'hata', r.neden);
  kontrol('kaos4: kurulu klasörde hiçbir .part yazılmadı', partKaldimi(s.kurulu).length === 0);
}

// --- Kaos 5: manifest imzası yok (akış "yok" seviyesinde kalır) ---
{
  const s = depoKur({ manifestImzasi: false });
  const r = akis.kaynagi_oku(s.kaynak, ANA.genelB64);
  kontrol('kaos5: imzasız manifest "var" olmaz', r.durum === 'yok', r.neden);
}

// --- Kaos 6: yarım inme (diskte 100 bayt, manifest TAM sha'yı gösteriyor) ---
{
  // Simülasyon: inen paket yarıda kaldı, manifest ise tam dosyanın sha'sını taşıyor.
  const tamSha = kripto.createHash('sha256').update(ANA_TAMAM).digest('hex');
  const s = depoKur({ paket: ANA_TAMAM.subarray(0, 100), shaDegisik: tamSha });
  const r = akis.kaynagi_oku(s.kaynak, ANA.genelB64);
  kontrol('kaos6: kaynak okundu', r.durum === 'var', r.neden);
  const h = akis.paketi_hazirla(s.kaynak, r.manifest, s.kurulu, ANA.genelB64);
  kontrol('kaos6: yarım paket reddedilir (sha256)', h.basarili === false && /sha256/.test(h.neden), h.neden);
  kontrol('kaos6: .part kalıntı bırakılmaz', partKaldimi(s.kurulu).length === 0,
    partKaldimi(s.kurulu).join(','));
  kontrol('kaos6: kurulu hedef bayt-bayt aynı', fs.readFileSync(s.hedef).equals(ANA_ESKI));
}

// --- Kaos 7: paket .minisig yok ---
{
  const s = depoKur();
  fs.unlinkSync(path.join(s.kaynak, 'ArenaAI-x86_64.AppImage.minisig'));
  const r = akis.kaynagi_oku(s.kaynak, ANA.genelB64);
  const h = akis.paketi_hazirla(s.kaynak, r.manifest, s.kurulu, ANA.genelB64);
  kontrol('kaos7: imzasız paket reddedilir', h.basarili === false && /imza/.test(h.neden), h.neden);
  kontrol('kaos7: .part kalıntı bırakılmaz', partKaldimi(s.kurulu).length === 0);
}

// --- Kaos 8: paket yanlış amaçla imzalı (yabancı anahtar) ---
{
  const s = depoKur();
  const yabanci = anahtarUret();
  fs.writeFileSync(path.join(s.kaynak, 'ArenaAI-x86_64.AppImage.minisig'),
    imzala(ANA_TAMAM, yabanci, 'surum:3.100.0'));
  const r = akis.kaynagi_oku(s.kaynak, ANA.genelB64);
  const h = akis.paketi_hazirla(s.kaynak, r.manifest, s.kurulu, ANA.genelB64);
  kontrol('kaos8: yabancı imzalı paket reddedilir', h.basarili === false && /imza/.test(h.neden), h.neden);
  kontrol('kaos8: .part kalıntı bırakılmaz', partKaldimi(s.kurulu).length === 0);
}

// --- Kaos 9: imzalı sürüm ≠ manifest sürümü (korsan yayını: içerik uyuşuyor) ---
{
  const s = depoKur({ imzaliSurum: '9.9.9' });
  const r = akis.kaynagi_oku(s.kaynak, ANA.genelB64);
  const h = akis.paketi_hazirla(s.kaynak, r.manifest, s.kurulu, ANA.genelB64);
  kontrol('kaos9: imzalı/manifest sürüm uyuşmazlığı reddedilir',
    h.basarili === false && /sürüm/.test(h.neden), h.neden);
}

// --- Kaos 10: sürüm kararları (downgrade / aynı / geçersiz) ---
{
  const k1 = cekirdek.guncelleme_karari('3.111.0', { surum: '3.110.0' });
  kontrol('kaos10: eski sürüm = "eski" (düşürme yok)', k1.durum === 'eski', k1.durum);
  const k2 = cekirdek.guncelleme_karari('3.111.0', { surum: '3.111.0' });
  kontrol('kaos10: aynı sürüm = "ayni" (gereksiz güncelleme yok)', k2.durum === 'ayni', k2.durum);
  const k3 = cekirdek.guncelleme_karari('3.111.0', { surum: '3.111.1' });
  kontrol('kaos10: yama sürümü = "yeni"', k3.durum === 'yeni', k3.durum);
  const k4 = cekirdek.guncelleme_karari('3.111.0', { surum: 'abc' });
  kontrol('kaos10: geçersiz manifest sürümü = "gecersiz"', k4.durum === 'gecersiz', k4.durum);
  // v3.111 — ÖN SÜRÜM SIRALAMASI (ölçülen hata: sözlüksel karşılaştırma).
  // '3.112.0-beta.10' yayınlandığında kurulu '3.112.0-beta.2' onu GÖRMELİ.
  const k5 = cekirdek.guncelleme_karari('3.112.0-beta.2', { surum: '3.112.0-beta.10' });
  kontrol('kaos10: beta.2 → beta.10 = "yeni" (sayısal parça)', k5.durum === 'yeni', k5.durum);
  const k6 = cekirdek.guncelleme_karari('3.112.0-beta.10', { surum: '3.112.0-beta.2' });
  kontrol('kaos10: beta.10 → beta.2 = "eski" (düşürme yok)', k6.durum === 'eski', k6.durum);
  const k7 = cekirdek.guncelleme_karari('3.112.0-rc.1', { surum: '3.112.0' });
  kontrol('kaos10: rc → release = "yeni"', k7.durum === 'yeni', k7.durum);
  const k8 = cekirdek.guncelleme_karari('3.112.0', { surum: '3.112.0-rc.1' });
  kontrol('kaos10: release → rc = "eski" (geri dönüş yok)', k8.durum === 'eski', k8.durum);
}

// --- Kaos 11: disk dolu / yazma izni yok (kopya aşamasında düşme) ---
{
  const s = depoKur();
  fs.chmodSync(s.kurulu, 0o555);
  let h = null;
  try { h = akis.paketi_hazirla(s.kaynak, akis.kaynagi_oku(s.kaynak, ANA.genelB64).manifest, s.kurulu, ANA.genelB64); }
  catch (e) { h = { basarili: false, neden: 'FIRLADI: ' + e.message }; }
  fs.chmodSync(s.kurulu, 0o755);
  kontrol('kaos11: yazılamayan hedefe kopya hatası döndürülür, fırlatılmaz',
    h.basarili === false && /FIRLADI/.test(h.neden) === false && /kopyalanamadı/.test(h.neden), h.neden);
  kontrol('kaos11: hedef içeriği değişmedi', fs.readFileSync(s.hedef).equals(ANA_ESKI));
}

// --- Kaos 12: apply ortası çökme (rename özgürlüğü yok) ---
{
  const kok = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-kaos-'));
  const hedef = path.join(kok, 'ArenaAI-x86_64.AppImage');
  const gecici = hedef + '.part';
  const yedek = hedef + '.bak';
  fs.writeFileSync(hedef, ANA_ESKI, { mode: 0o755 });
  fs.writeFileSync(gecici, ANA_TAMAM);
  fs.mkdirSync(yedek, { mode: 0o700 });              // .bak DOLU DİZİN → rename düşer
  fs.writeFileSync(path.join(yedek, 'ijc'), 'x');
  const r = akis.atomik_yerlestir(gecici, hedef);
  kontrol('kaos12: rename çökerse basarili=false (fırlatılmaz)', r.basarili === false, r.neden || 'ok');
  kontrol('kaos12: hedef bayt-bayt aynı (geri alma ilkesi)', fs.readFileSync(hedef).equals(ANA_ESKI));
  kontrol('kaos12: .part kaybolmadı (yeniden denenebilir)', fs.existsSync(gecici));
  kontrol('kaos12: yedek dizin bozulmadı', fs.existsSync(path.join(yedek, 'ijc')));
}

// --- Kaos 13: manifestte ekstra alanlar (ileriye uyumluluk) ---
{
  const s = depoKur();
  const metin = JSON.stringify({ surum: '3.100.0', dosya: 'ArenaAI-x86_64.AppImage',
    sha256: kripto.createHash('sha256').update(ANA_TAMAM).digest('hex'),
    fazladan: 'gelecek-alan', kanal: 'yerel' }) + '\n';
  fs.writeFileSync(path.join(s.kaynak, 'guncelleme.json'), metin);
  fs.writeFileSync(path.join(s.kaynak, 'guncelleme.json.minisig'), imzala(Buffer.from(metin), ANA, 'surum:3.100.0'));
  const r = akis.kaynagi_oku(s.kaynak, ANA.genelB64);
  kontrol('kaos13: ekstra alanlı manifest "var" (ileriye uyumlu)', r.durum === 'var', r.neden);
}

// --- Kaos 15: DİSK YETERSİZ — net mesaj, yarım kopya yok ---
// Gerçek ölçüm: paket dosyası, boş alanın 3 katı kadar SPARSE olarak yaratılır.
// Böylece ön denetim düşer ve kopya hiç başlamaz (kopya başlasaydı ENOSPC ile
// yarıda kalırdı). Disk zaten doluysa da (boş ≈ 0) aynı sonuç beklenir.
{
  const s = depoKur();
  const hedef = path.join(s.kaynak, 'ArenaAI-x86_64.AppImage');
  const st = fs.statfsSync(s.kaynak);
  const bos = Number(st.bavail) * Number(st.bsize);
  fs.truncateSync(hedef, Math.max(bos * 3, 1024 * 1024 * 1024));
  const r = akis.kaynagi_oku(s.kaynak, ANA.genelB64);
  const h = akis.paketi_hazirla(s.kaynak, r.manifest, s.kurulu, ANA.genelB64);
  kontrol('kaos15: disk yetersizse REDDEDİLİR', h.basarili === false, h.neden || 'kabul edildi');
  kontrol('kaos15: neden "disk yetersiz" + MB değerleri içerir',
    /disk yetersiz/.test(String(h.neden)) && /MB/.test(String(h.neden)), String(h.neden));
  kontrol('kaos15: mesaj hedef klasörü de söyler', String(h.neden).includes(s.kurulu));
  kontrol('kaos15: yarım .part kalmadı', partKaldimi(s.kurulu).length === 0);
  kontrol('kaos15: kurulu hedef bayt-bayt aynı', fs.readFileSync(s.hedef).equals(ANA_ESKI));
}

// --- Kaos 14: sha alanı küçük harf dışı büyük harf (manifest_dogrula katı) ---
{
  const s = depoKur({ shaDegisik: kripto.createHash('sha256').update(ANA_TAMAM).digest('hex').toUpperCase() });
  const r = akis.kaynagi_oku(s.kaynak, ANA.genelB64);
  kontrol('kaos14: büyük-harflı sha reddedilir (hata)', r.durum === 'hata', r.neden);
}

console.log(`SONUÇ: GÜNCELLEME KAOS (geçen=${gecen}, kalan=${kalan})`);
process.exit(kalan === 0 ? 0 : 1);
