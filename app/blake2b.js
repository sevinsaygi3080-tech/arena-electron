// Blake2b-512 — saf JavaScript (bağımlılık YOK) + yerleşik hız yolu
//
// NEDEN: Electron'un Node sürümü BoringSSL tabanlıdır ve `blake2b512`
// DESTEKLENMEZ ("Digest method not supported"). minisign imzası dosyanın
// blake2b-512 özeti üzerinden atıldığı için düz Node'da çalışan doğrulama
// GERÇEK UYGULAMADA %100 başarısız oluyordu. Bu uygulama her iki ortamda da
// aynı sonucu verir.
//
// v3.107 — HIZ: eski uygulama BigInt kullanıyordu; 114 MB'lık bir AppImage
// özeti ~7 DAKİKA sürüyordu (ölçüldü). Artık 64-bit işlemler 32-bit lo/hi
// çiftleriyle, durum modül düzeyinde (blok başına ayırma yok) yapılır.
// Düz Node'da yerleşik blake2b512 varsa o kullanılır (114 MB ≈ 1 sn).
// Doğruluk: testler/test-blake2b.js yerleşik özetle birebir karşılaştırır.
const IVLO = new Uint32Array([
  0xf3bcc908, 0x84caa73b, 0xfe94f82b, 0x5f1d36f1,
  0xade682d1, 0x2b3e6c1f, 0xfb41bd6b, 0x137e2179,
]);
const IVHI = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);
const SIGMA = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
  [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4],
  [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8],
  [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13],
  [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
  [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11],
  [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10],
  [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5],
  [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0],
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
];

// Modül düzeyinde çalışma alanı: blok başına ayırma YOK (hız).
const v = new Uint32Array(32);      // 16 kelime, lo/hi çifti olarak
const mlo = new Uint32Array(16);
const mhi = new Uint32Array(16);

// 64-bit toplama: v[a] = v[a] + v[b] + (xlo,xhi)
function ekleG(a, b, xlo, xhi) {
  let lo = v[a * 2] + v[b * 2];
  let hi = v[a * 2 + 1] + v[b * 2 + 1] + (lo > 0xffffffff ? 1 : 0);
  lo = lo >>> 0; hi = hi >>> 0;
  lo = lo + xlo; hi = hi + xhi + (lo > 0xffffffff ? 1 : 0);
  v[a * 2] = lo >>> 0; v[a * 2 + 1] = hi >>> 0;
}

function G(a, b, c, d, x, y) {
  ekleG(a, b, mlo[x], mhi[x]);
  // d = rotr64(d ^ a, 32) → lo/hi yer değiştirir
  let dl = (v[d * 2] ^ v[a * 2]) >>> 0;
  let dh = (v[d * 2 + 1] ^ v[a * 2 + 1]) >>> 0;
  v[d * 2] = dh; v[d * 2 + 1] = dl;
  // c = c + d
  let lo = v[c * 2] + v[d * 2];
  let hi = v[c * 2 + 1] + v[d * 2 + 1] + (lo > 0xffffffff ? 1 : 0);
  v[c * 2] = lo >>> 0; v[c * 2 + 1] = hi >>> 0;
  // b = rotr64(b ^ c, 24)
  let bl = (v[b * 2] ^ v[c * 2]) >>> 0;
  let bh = (v[b * 2 + 1] ^ v[c * 2 + 1]) >>> 0;
  v[b * 2] = ((bl >>> 24) | (bh << 8)) >>> 0;
  v[b * 2 + 1] = ((bh >>> 24) | (bl << 8)) >>> 0;
  ekleG(a, b, mlo[y], mhi[y]);
  // d = rotr64(d ^ a, 16)
  dl = (v[d * 2] ^ v[a * 2]) >>> 0;
  dh = (v[d * 2 + 1] ^ v[a * 2 + 1]) >>> 0;
  v[d * 2] = ((dl >>> 16) | (dh << 16)) >>> 0;
  v[d * 2 + 1] = ((dh >>> 16) | (dl << 16)) >>> 0;
  // c = c + d
  lo = v[c * 2] + v[d * 2];
  hi = v[c * 2 + 1] + v[d * 2 + 1] + (lo > 0xffffffff ? 1 : 0);
  v[c * 2] = lo >>> 0; v[c * 2 + 1] = hi >>> 0;
  // b = rotr64(b ^ c, 63) = rotl 1
  bl = (v[b * 2] ^ v[c * 2]) >>> 0;
  bh = (v[b * 2 + 1] ^ v[c * 2 + 1]) >>> 0;
  v[b * 2] = ((bl << 1) | (bh >>> 31)) >>> 0;
  v[b * 2 + 1] = ((bh << 1) | (bl >>> 31)) >>> 0;
}

function dondur(x) {  // 64-bit rotl 32 → yalnızca lo/hi takası
  return x;
}

let yerlesikDenendi = false;
let yerlesikVar = false;
function yerlesikDene() {
  if (yerlesikDenendi) return yerlesikVar;
  yerlesikDenendi = true;
  try {
    const kripto = require('crypto');
    kripto.createHash('blake2b512').update(Buffer.alloc(0)).digest();
    yerlesikVar = true;
  } catch { yerlesikVar = false; }
  return yerlesikVar;
}

// h: 8 kelime (lo/hi), blok: 128 bayt
function sikistir(hlo, hhi, tampon, konum, tlo, thi, son) {
  for (let i = 0; i < 8; i++) {
    v[i * 2] = hlo[i]; v[i * 2 + 1] = hhi[i];
    v[(i + 8) * 2] = IVLO[i]; v[(i + 8) * 2 + 1] = IVHI[i];
  }
  // v[12]/v[13] = 64-bit sayaç, v[14] = son-blok bayrağı (f0)
  v[24] = (v[24] ^ tlo) >>> 0;
  v[25] = (v[25] ^ thi) >>> 0;
  if (son) { v[28] = (v[28] ^ 0xffffffff) >>> 0; v[29] = (v[29] ^ 0xffffffff) >>> 0; }
  for (let i = 0; i < 16; i++) {
    mlo[i] = tampon.readUInt32LE(konum + i * 8);
    mhi[i] = tampon.readUInt32LE(konum + i * 8 + 4);
  }
  for (let tur = 0; tur < 12; tur++) {
    const s = SIGMA[tur];
    G(0, 4, 8, 12, s[0], s[1]);
    G(1, 5, 9, 13, s[2], s[3]);
    G(2, 6, 10, 14, s[4], s[5]);
    G(3, 7, 11, 15, s[6], s[7]);
    G(0, 5, 10, 15, s[8], s[9]);
    G(1, 6, 11, 12, s[10], s[11]);
    G(2, 7, 8, 13, s[12], s[13]);
    G(3, 4, 9, 14, s[14], s[15]);
  }
  for (let i = 0; i < 8; i++) {
    hlo[i] = (hlo[i] ^ v[i * 2] ^ v[(i + 8) * 2]) >>> 0;
    hhi[i] = (hhi[i] ^ v[i * 2 + 1] ^ v[(i + 8) * 2 + 1]) >>> 0;
  }
}

function blake2b512_saf(veri) {
  const tampon = Buffer.isBuffer(veri) ? veri : Buffer.from(veri);
  // ARENA_BLAKE2B_SAF=1 → yerleşik yol kapatılır (Electron yolunu test etmek için)
  if (process.env.ARENA_BLAKE2B_SAF !== '1' && yerlesikDene()) {
    return require('crypto').createHash('blake2b512').update(tampon).digest();
  }
  const hlo = new Uint32Array(8);
  const hhi = new Uint32Array(8);
  for (let i = 0; i < 8; i++) { hlo[i] = IVLO[i]; hhi[i] = IVHI[i]; }
  hlo[0] ^= 0x01010040;   // çıktı 64 bayt, anahtar yok
  const uzunluk = tampon.length;
  let konum = 0;
  let tlo = 0, thi = 0;
  while (konum + 128 < uzunluk) {
    const once = tlo; tlo = (tlo + 128) >>> 0;
    if (tlo < once) thi = (thi + 1) >>> 0;
    sikistir(hlo, hhi, tampon, konum, tlo, thi, false);
    konum += 128;
  }
  // son blok (0..128 bayt) — sıfırla doldurulur, sayaç = toplam uzunluk
  const son = Buffer.alloc(128);
  tampon.copy(son, 0, konum, uzunluk);
  const kalan = uzunluk - konum;
  const once = tlo; tlo = (tlo + kalan) >>> 0;
  if (tlo < once) thi = (thi + 1) >>> 0;
  sikistir(hlo, hhi, son, 0, tlo, thi, true);
  const cikti = Buffer.allocUnsafe(64);
  for (let i = 0; i < 8; i++) {
    cikti.writeUInt32LE(hlo[i], i * 8);
    cikti.writeUInt32LE(hhi[i], i * 8 + 4);
  }
  return cikti;
}

module.exports = { blake2b512_saf };