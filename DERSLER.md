# Öğretilen Dersler — Arena AI Electron AppImage Geliştirme

## 1. `preventDefault()` ve `setSavePath` — will-download (v3.76.0)

**Sorun:** İndirme "indirildi" diyordu ama dosya diskte görünmüyordu.
**Neden:** `will-download` event handler içinde `olay.preventDefault()` çağrılmamıştı. Electron kendi varsayılan davranışını sürdürüyordu ve `setSavePath` etkisiz kalıyordu.
**Ders:** Electron'da `will-download` kullanıyorsanız `preventDefault()` ZORUNLU. `setSavePath` da handler içinde **senkron** olarak çağrılmalı, event listenerların dışında değil.

---

## 2. `SURUM` default hatası — satır 54 (v3.78.0 → 3.80.0)

**Sorun:** AppRun'da `surum = 1.0.0` veya `SURUM gecersiz: ''` hatası.
**Neden:** `BETIK_SURUM` satır 184'te tanımlanıyor, `SURUM` satır 54'de. `SURUM="${SURUM:-$BETIK_SURUM}"` yazıldığında `$BETIK_SURUM` henüz tanımlanmamış → boş → hata.
**Ders:** Bash'ta değişken tanımlama sırası kritik. `if [ -z "${SURUM:-}" ]; then SURUM=3.80.0; fi` şeklinde literal değer kullan, `$BETIK_SURUM` referansı verme. Bu satırı `BETIK_SURUM`'dan önce yerleştir.

---

## 3. `app.getPath('downloads')` — XDG_DOWNLOAD_DIR yoksa ev dizini (v3.82.0 → 3.89.0)

**Sorun:** İndirme dosyası `~/İndirilenler`'de görünmüyor, `/home/elma` (ev dizinine) düşüyor.
**Neden:** Bu sistemde `XDG_DOWNLOAD_DIR` ortam değişkeni ayarlı değil. Electron `app.getPath('downloads')` ev dizinine düşüyor. Ayrıca `home + '/Indirilenler'` (İngilizce İ noktasız) Türkçe `İndirilenler` (büyük İ noktalı) ile eşleşmiyor.
**Ders:** 
- Linux'ta `app.getPath('downloads')` güvenilir değil, `XDG_DOWNLOAD_DIR` yoksa varsayılan davranış distribucióna bağlıdır.
- Kesin çözüm: `~/.config/user-dirs.dirs` dosyasını oku (XDG standarı, masaüstü ortamları tarafından yazılır).
- Türkçe karakter encoding'i dikkat et: `İndirilenler` ≠ `Indirilenler`.

---

## 4. Çift `const fs` bildirimi — SyntaxError (v3.87.0)

**Sorun:** `SyntaxError: Identifier 'fs' has already been declared` → AppImage çalışmıyor.
**Neden:** `indirme-yonetici.js` içinde `const fs = require('node:fs')` iki kez tanımlanmış (iki farklı düzeltme adımından gelen kod birleştirilirken).
**Ders:** Aynı dosyada tekrarlayan `const` bildirimleri yoktur. Fonksiyon içindeki değişkenleri tekrar kontrol et, özellikle merge sonrası.

---

## 5. xvfb UI testi — AppImage üretimini engelleme (v3.85.0 → 3.86.0)

**Sorun:** Derleme step 6'da (`xvfb-run` UI duman testi) sürekli takılıyor, AppImage üretilmiyor.
**Neden:** `xvfb-run` bu ortamda takılıyor, UI testi kritik path'te.
**Ders:** UI duman testi varsayılan olarak devre dışı bırakılmalı. `ARENA_RUN_UI_TEST=1` ile isteğe bağlı çalıştırılabilir. AppImage üretimi UI testinden bağımsız olmalı.

---

## 6. Fresh kurulum gerekliliği (tüm versiyonlar)

**Sorun:** `unzip` üzerine yazma, eski dosyalar kalıyor, eski `SURUM` default satırı yok.
**Neden:** `unzip` eski dosyaları geçebiliyor, eski dizinde `SURUM` default satırı eksik olabiliyor.
**Ders:** Her versiyon değişikliğinde mutlaka `rm -rf` + `unzip` ile fresh kurulum yap. Eski dizin üzerine zip çıkartma.

---

## 7. ZIP temizleme — son 3 sürüm kalsın (v3.61)

**Kural:** `arena-ai` zip'lerinde son 3 sürüm (v3.59, v3.60, v3.61) kalsın, diğerleri silinsin. Diğer projelerin zip'lerine dokunulmaz.
**Silme yöntemi:** Kalıcı (çöp kutusu değil, `delete_file` veya `rm`).

---

## 8. Google Drive aynası

**Kural:** Herkese açık bağlantı (paylaşılan dosya). OAuth ve gömülü API anahtarı seçilmedi.
**Ders:** Drive temizliği yaparken yanlışlıkla korunan sürümleri (v3.59/60/61) silme listesine eklemeyelim. Grep ile kontrol et.

---

## 9. Docker yok — gerçek Electron + Xvfb ölçümü (v3.62+)

**Sorun:** Bu ortamda Docker yok, `./arena-ai-appimage.sh` ve `hepsi.sh` doğrudan çalıştırılamıyor.
**Ders:** Ölçümler gerçek Electron + Xvfb üzerinden kendi makinede yapılır. Docker Hub'a ağ erişimi yok (debian:trixie-slim metadata çözümlenemedi).

---

## 10. Konsol logging — indirme sorunlarının tespiti (v3.82.0)

**Ders:** İndirme kodunda `[indirme]` ön ekiyle konsol logging olmak büyük kolaylık sağladı:
- `downloads dizini`
- `setSavePath`
- `savePath sonrası`
- `başladı`
- `bitti: id=X durum=tamamlandı/hata yol=...`

Bu loglar sayesinde kök neden (`app.getPath('downloads')` = `/home/elma`, `İndirilenler` encoding problemi) kısa sürede tespit edildi.

---

## 11. v3.61 ile karşılaştırma — ne değişti?

| Özellik | v3.61 (çalışan) | v3.76+ (boşluklar) |
|---|---|---|
| `preventDefault()` | Yok (Electron kendi indirirdi) | Var (biz yol vermek zorundayız) |
| `setSavePath` | `try/catch`, sessiz geçti | Zorunlu, hata → `durum=hata` |
| İndirme dizini | `app.getPath('downloads')` doğrudan | Karışık fallback, Türkçe encoding problemi |
| Hata görünürlüğü | Sessiz | `[indirme]` konsol loglarıyla görünür |

**Özet:** v3.61'de Electron kendi indirme yolunu belirliyordu, artık biz belirliyoruz ama doğru dizini tespit edemiyoruz. `user-dirs.dirs` okuma ile çözülüyor.
