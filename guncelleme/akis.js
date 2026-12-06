// Güncelleme akışı — İNCE KABUK (v3.113).
//
// ÖLÇÜLEN SORUN: burada `app/main.js` içindeki üç işlevin (kaynagi_oku /
// paketi_hazirla / atomik_yerlestir) ÜÇÜNCÜ bir kopyası duruyordu ve kopyalar
// birbirinden sapmıştı: bu dosya manifest imzasını HİÇ denetlemiyordu (üretim
// denetliyordu) — yani testler üretimden DAHA GEVŞEK bir akışı ölçüyordu.
// Artık gövde tek yerde: ../app/guncelleme-io.js. Bu dosya yalnız ad uyumu
// sağlar (eski çağrı biçimi korunur) ve hiçbir kuralı kendi başına tanımlamaz.
const io = require('../app/guncelleme-io.js');

// kaynagi_oku(klasor[, genelAnahtar]) — imzalı manifesti okur.
// Manifest imzası DOĞRULANIR (üretimle aynı). Anahtar verilmezse modülün
// varsayılanı kullanılır (main.js açılışta gömülü anahtarı ayarlar).
function kaynagi_oku(klasor, genelAnahtar) {
  return io.guncelleme_kaynagi_oku(klasor, genelAnahtar);
}

function paketi_hazirla(kaynak, manifest, hedefKlasor, genelAnahtar) {
  return io.guncelleme_paketi_hazirla(kaynak, manifest, hedefKlasor, genelAnahtar);
}

function atomik_yerlestir(gecici, hedef) {
  return io.guncelleme_atomik_yerlestir(gecici, hedef);
}

module.exports = { kaynagi_oku, paketi_hazirla, atomik_yerlestir };
