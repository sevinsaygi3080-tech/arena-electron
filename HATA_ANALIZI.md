# Hata Analizi — İndirme dosyası `~/İndirilenler` klasöründe görünmüyor

## 1. Hatayı tekrarlama adımları (Steps to Reproduce)

1. `arena-ai-appimage-v3.82.zip` (veya v3.83, v3.84, v3.86, v3.87) zip'ini fresh bir dizine çıkart:
   ```bash
   rm -rf ~/İndirilenler/arena-electron
   cd ~/İndirilenler
   unzip arena-ai-appimage-v3.82.zip
   cd arena-electron
   ```
2. AppImage'ı derle:
   ```bash
   ./arena-ai-appimage.sh
   ```
3. Üretilen AppImage'ı çalıştır:
   ```bash
   "/home/elma/İndirilenler/arena-electron/output/ArenaAI-x86_64.AppImage"
   ```
4. Uygulama içinden bir dosya indirme işlemi başlat (örneğin arena-ai-appimage-v3.82.zip'ini kendi üzerinden indir).
5. Terminal konsolunda `[indirme]` satırlarını gözle.
6. `~/İndirilenler` klasörünü kontrol et: indirilen dosya orada mı?

## 2. Beklenen sonuç (Expected Result)

- `app.getPath('downloads')` veya `XDG_DOWNLOAD_DIR` aracılığıyla `/home/elma/İndirilenler` dizini tespit edilmeli.
- Konsol çıktısı şu tür loglar içermeli:
  ```
  [indirme] downloads dizini: /home/elma/İndirilenler
  [indirme] setSavePath: /home/elma/İndirilenler/dosya-adı.zip
  [indirme] bitti: id=1 durum=tamamlandi yol=/home/elma/İndirilenler/dosya-adı.zip
  ```
- İndirilen dosya fiziksel olarak `~/İndirilenler/` klasöründe oluşmalı.
- `durum=hata` olmamalı.

## 3. Actual sonuç (Actual Result) — Güncel (v3.86.0 / v3.87.0 AppImage)

- `app.getPath('downloads')` bu sistemde **`/home/elma`** (ev dizini) döndürüyor (`XDG_DOWNLOAD_DIR` ayarlı değil).
- Konsol çıktısı (en son deneme, v3.86.0 derlenen AppImage):
  ```
  [indirme] downloads dizini: /home/elma
  [indirme] setSavePath: /home/elma/arena-ai-appimage-v3.87.zip
  [indirme] savePath sonrası: /home/elma/arena-ai-appimage-v3.87.zip
  [indirme] başladı: arena-ai-appimage-v3.87.zip → /home/elma/arena-ai-appimage-v3.87.zip
  [indirme] bitti: id=1 durum=hata yol=/home/elma/arena-ai-appimage-v3.87.zip
  ```
- `durum=hata` — indirme başarısız oluyor, dosya `~/İndirilenler` klasöründe görünmüyor.
- Dosya zaten var (`/home/elma/arena-ai-appimage-v3.87.zip` önceki indirmeden kalma) ve overwrite yapılamıyor.
- **Kritik:** Kullanıcı v3.87.0 kaynak dosyasını fresh çıkartmış ama **Eski AppImage'ı çalıştırmış** (v3.86.0 derlemesi). Kaynak `3.87.0` ama çalışan AppImage eski kodla çalışıyor.

---

## Kök neden (Root Cause) — Güncel Analiz

### A. Teknik neden (3 katman)

| Katman | Sorun | Durum |
|--------|-------|-------|
| **1. Electron API** | `app.getPath('downloads')` bu sistemde `/home/elma` döndürüyor çünkü `XDG_DOWNLOAD_DIR` ortam değişkeni **ayarlı değil**. | Tespit edildi |
| **2. Karakter encoding** | Kodda `home + '/Indirilenler'` (İngilizce **İ** noktasız) ama gerçek klasör `İndirilenler` (büyük **İ** noktalı). `fs.accessSync` eşleşmiyor. | Tespit edildi (v3.88.0'da düzeltildi) |
| **3. Dosya çakışması** | Dosya zaten `/home/elma/` içinde var (`arena-ai-appimage-v3.87.zip` önceki indirmeden kalma). Overwrite yapılamıyor → `durum=hata`. | Tespit edildi |

### B. Zincirleme etki (why it fails)

```
app.getPath('downloads') = /home/elma (XDG yok)
  ↓ fallback denemesi: home + '/Indirilenler' (İngilizce İ)
  ↓ fs.accessSync('.../Indirilenler') → HATA (klasör yok, gerçek adı İndirilenler)
  ↓ fallback: home + '/Downloads' → HATA (klasör yok)
  ↓ fallback: home → BAŞARILI → /home/elma seçiliyor
  ↓ setSavePath('/home/elma/dosya.zip') → Dosya zaten var
  ↓ durum=hata
```

### C. İşlemsel neden (user error)

Kullanıcı **v3.87.0 kaynağını fresh çıkartmış ama eski AppImage'ı (v3.86.0 derlemesi) çalıştırmış**. Kaynak kod `3.87.0` ama çalışan ikili eski kodla çalışıyor. Bu yüzden `downloads dizini: /home/elma` logu hala görünüyor.

### D. Çözüm (v3.89.0)

1. `~/.config/user-dirs.dirs` dosyasını okuyarak gerçek İndirilenler yolunu bul (XDG standarı, encoding sorunu yok).
2. Eğer olmazsa `app.getPath('downloads')` kullan (geçerliyse).
3. Eğer olmazsa `İndirilenler`, `Downloads`, ev dizini sırasıyla dene.
4. **Mutlaka fresh build yap:** `rm -rf` + `unzip` + `./arena-ai-appimage.sh`.
