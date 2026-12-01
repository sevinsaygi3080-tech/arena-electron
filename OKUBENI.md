# Arena AI — Electron AppImage

`https://arena.ai` sitesini masaüstü uygulaması olarak açar.
Tek dosyalık betik Docker içinde derler; çıktısı çift tıklanabilir bir **AppImage**'dir.

```
arena-ai-appimage.sh     # tek dosya: Electron + uygulama kodu + Dockerfile + paketleme
OKUBENI.md               # bu dosya
```

---

## 0. Sürüm kontrolü (önemli)

Betik çalışırken ilk satırda kendi sürümünü ve içindeki uygulama kodunun boyutunu yazar:

```
==> arena-ai-appimage.sh sürüm 3.58 — gömülü main.js: 214676 bayt
```

`main.js` **25.000 bayttan küçükse** betik eski sürümdür ve derlemeyi reddeder
(`HATA: Gömülü main.js çok küçük — bu ESKİ sürüm`). Böylece yanlışlıkla eski betikle
derleme yapılamaz. Güncel sürüm: **3.97.0**, `main.js` ≈ 239 KB, `preload.js` ≈ 19 KB.

## v3.49 — dış incelemede bulunan üç açık kapatıldı

Bu sürüm, üçüncü taraf bir inceleme raporundaki iddiaların **kendi kodum üzerinde
ölçülmesiyle** ortaya çıktı. Üçü de gerçekti ve kapatıldı.

### 1. `arena-disar-ac:` şeması denetlenmiyordu

Sayfa içeriği `arena-disar-ac:file:///etc/passwd` gibi bir adres gönderdiğinde,
adres çözülüp **doğrudan** `shell.openExternal()`'a veriliyordu. Böylece `file:`,
`smb:`, `ms-msdt:` gibi adresler işletim sisteminin işleyicisine ulaşabiliyordu.

**Düzeltme:** `harici_ac()` artık **tek koruma noktası**. İçinde
`guvenli_adres_mi()` denetimi var; yalnız `http:`/`https:` geçer. Reddedilen her
istek günlüğe `GÜVENLİK: harici açma REDDEDİLDİ` olarak yazılır. `arena-disar-ac:`
dallarının ikisi de ayrıca **ön denetim** yapar ve bozuk yüzde kodlamasında
uygulamayı düşürmeyen `coz_try()` kullanır.

### 2. Giriş adresi tespiti her alan adını kabul ediyordu

`giris_adresi_mi()` yalnız yol kuralına bakıyordu: `/sign-in/google` içeren **her**
adres "giriş adresi" sayılıyor, `https://saldirgan.example/sign-in/google`
"**Arena AI — Giriş**" başlıklı, menülü, gerçek bir pencerede açılıyordu. Bu bir
oltalama yüzeyiydi.

**Düzeltme:** Yol kuralı artık **yalnız `arena.ai` ve alt alanlarında** geçerli
(`arena_adresi_mi(adres) && ...`). `accounts.google.com` gibi izinli giriş
adresleri değişmedi.

### 3. Çökme, sandbox'ı sessizce kapatıyordu

AppRun'da koşul `if [ "$kod" -ne 0 ] && [ "$kod" -ne 130 ]` idi: **sıfırdan farklı
her** çıkış kodu (çökme, 137, 139, herhangi bir hata) uygulamayı `--no-sandbox` ile
**ikinci kez** başlatıyordu. Yani çöken uygulama sessizce sandbox'sız açılıyor ve
"sandbox açılamadı" diye **yanlış** mesaj veriyordu.

**Düzeltme:** Sandbox kararı artık **başlatmadan önce** verilir: kullanıcı ad alanı
`unshare --user true` ile sınanır. Yoksa sandbox baştan kapatılır ve bu **açıkça**
söylenir (güvenlik düşüşü uyarısıyla). Varsa sandbox ile açılır; çökerse **yeniden
başlatılmaz**, çıkış kodu korunur.

| Ortam değişkeni | Etki |
|---|---|
| `ARENA_SANDBOX=0` | sandbox'ı zorla kapat |
| `ARENA_SANDBOX=1` | sandbox'ı zorla aç |
| (tanımsız) | `unshare` ile otomatik karar |

### Nasıl doğrulandı

- `testler/tuzak-test.js` — **39 kontrol**, hepsi gerçek fonksiyon çalıştırarak:
  sahte bir `shell` nesnesiyle 8 adres denenir, sahte bir Electron ile 5 çıkış kodu
  için "kaç kez başlatıldı" **sayılır**.
- `testler/bozma-test.sh` — üç açık koda **geri konur** ve testler yakalar mı
  diye bakılır: yakalandı (sırasıyla 13, 10 ve 4 kontrol kırmızıya döndü).
- **Gerçek Electron koşusu** (Xvfb + Electron 45.4.1): `SONUC: BASARILI (127/127)`.
  Bozma kanıtı: iki `web-contents-created` kaydı da kapatılınca
  `SONUC: BASARISIZ (125/127)`.

---

## v3.50 — dış incelemeden kalan maddeler

v3.49'da üç açık kapatıldı; bu sürümde **raporda kalan yedi madde** kapatıldı.
Her biri önce kodda ÖLÇÜLDÜ, sonra düzeltildi, sonra testle kilitlendi.

| # | Açık | Düzeltme |
|---|---|---|
| 1 | `ARENA_URL` denetlenmiyordu → `file:///etc/passwd` açılabiliyordu | yalnız `http:`/`https:`; geçersizse varsayılan + açık uyarı |
| 2 | Günlük dosyası 0644 (makinedeki herkes okur) | `0600` + dizin `0700` |
| 3 | Günlük boyutu YALNIZ ilk yazmada denetleniyordu → sınırsız büyüme | her 200 yazmada denetim, 1 MB üstünde son 1000 satır |
| 4 | Aynı adlı indirme **sessizce eziliyordu** | `rapor.pdf` → `rapor (1).pdf`; eski dosya korunur |
| 5 | Renderer çökmesi **sınırsız** yeniden yükleniyordu (CPU döngüsü) | 60 sn'de en çok 3 kurtarma, sonra açıklayıcı sayfa + dur |
| 6 | `preload` sayfaya Electron/Node **sürümü** sızdırıyordu | sürüm kaldırıldı; yalnız `masaustu: true` + platform |
| 7 | Çerez kopyası SIGKILL'de **diskte kalıyordu** | `process.on('exit')` + SIGTERM/SIGINT + açılış süpürmesi |

Ek olarak **tedarik zinciri** sertleştirildi:

- `appimagetool` artık `continuous` değil — **sabit sürüm 1.9.1** ve **sha256 doğrulaması**
  (`ed4ce84f…4eb0`). Uyuşmazsa derleme **durur**. Değer, GitHub'ın ilan ettiğiyle aynı ve
  dosya indirilip yerel olarak da doğrulandı.
- Taban imaj digest ile sabitlenebilir: `ARENA_TABAN_IMAJ="debian@sha256:…"`.
  Verilmezse **etiket kullanıldığı açıkça söylenir** (sessiz geçmez).
- `APP_URL` artık doğrulanıyor **ve gerçekten uygulamaya geçiyor** (AppRun'da
  `ARENA_URL` varsayılanı). Önceden `--build-arg` olarak veriliyor ama **hiçbir yerde
  kullanılmıyordu** — sessizce yok sayılan bir ayardı.
- `sudo usermod -aG docker $USER` önerisi **kaldırıldı**: docker grubu root'a eşdeğer
  yetki verir. Yerine rootless docker / `sudo` ile çalıştırma öneriliyor.

### Nasıl doğrulandı

- `testler/v350-test.js` — **54 kontrol**, çoğu gerçek çalıştırma: `ARENA_URL` için
  yedi ayrı süreç başlatılır, günlük dosyası gerçekten yazılıp `stat` ile izni ve
  boyutu ölçülür, indirme çakışması gerçek dosyalarla denenir, çerez temizleyicisi
  gerçek dosyayı siler.
- `testler/bozma-test.sh` — **35 bozmanın 35'i yakalandı**. v3.50 maddelerinin her
  biri koda geri konur ve testler kırmızıya döner.
- **Gerçek Electron koşusu**: `SONUC: BASARILI (127/127)`. Bozma kanıtı: iki
  `web-contents-created` kaydı kapatılınca `SONUC: BASARISIZ (125/127)`.

### Süreçte bulunan kendi hatalarım

Testlerin kendisi de denetlendi; üç **sahte yeşil** üreten hata bulunup düzeltildi:

1. `bozma-test.sh` içinde önceki turdan kalan bir `rm -f …bak` satırı yedeği siliyor,
   sonraki tüm bozmalar "SB_YEDEK YOK" diyerek **yanlış kırmızı** üretiyordu.
2. Bozma desenleri bash'ın kaçış katmanında bozuluyordu (`$`, `\`) → iki bozma
   sessizce uygulanmıyordu. Artık dosyadan (`testler/bozma/*.py`) uygulanıyor.
3. Bir geri yükleme sırasında v3.50 yamaları **silindi** (eski yedeğe dönüldü);
   fark edildi, hepsi yeniden uygulandı ve testlerle doğrulandı.

---

## v3.51 — kullanıcı makinesinde çıkan GERÇEK hata

Kullanıcı bildirimi (elma@armut):

```
== 3) AppRun
/app/src/paketle.sh: line 261: APP_URL: unbound variable
[HATA] Paketleme/test başarısız.
```

**Kök neden:** v3.50'de AppRun'a site adresi yazan python bloğu **yanlış yere**
konmuştu — `paketle.sh` heredoc'unun **içine**. Orada `set -u` var ve `APP_URL`
konteynerde tanımlı değildi, bu yüzden paketleme 3. adımda düştü.

**Düzeltme:**
1. Blok **doğru yere** taşındı: `== 3) AppRun` bölümünde, AppRun heredoc'u
   **yazıldıktan hemen sonra** (öncesinde çalışınca "yer tutucu yok" hatası veriyordu —
   bu da aynı gün yakalandı).
2. `APP_URL="${APP_URL:-https://arena.ai}"` varsayılanı eklendi (`set -u` altında
   güvenli).
3. `docker run` artık `-e "APP_URL=$APP_URL"` ile değeri konteynere geçiriyor —
   böylece `APP_URL=... ./arena-ai-appimage.sh` gerçekten çalışıyor.
4. Yer tutucu bulunamazsa **açık hata** (sessiz geçmez).

### Nasıl doğrulandı

`testler/paketle-test.js` — **18 kontrol**:

- Heredoc sınırları ve **sıra** ölçülür: `python bloğu > AppRun heredoc sonu`.
- **Gerçek koşu**: `3) AppRun` bölümü `set -euo pipefail` altında, **`APP_URL`
  tanımsızken** çalıştırılır → geçmeli ve varsayılanı yazmalı. `APP_URL` tanımlıyken
  seçilen adresi yazmalı.
- **Negatif kontrol**: eski hatalı sıra gerçekten `unbound variable` veriyor mu.
- Bozma testi: `paketle-appurl.py` varsayılanı kaldırır → test kırmızıya döner
  (**36/36 bozma yakalandı**).

Ayrıca **tam `paketle.sh`** sahte Electron ile uçtan uca koşturuldu:
`1..4. adımlar GEÇTİ`, `AppRun: ARENA_URL varsayilani = https://arena.ai`.

> Not: Bu ortamda `xvfb-run` yok; 6. duman testi (arayüz) burada atlanıyor.
> Docker imajında `xvfb` kurulu olduğu için kullanıcı makinesinde çalışır.

---

## v3.52 — ikinci gerçek hata: imajda `python3` yok

Kullanıcı bildirimi:

```
== 3) AppRun
/app/src/paketle.sh: line 277: python3: command not found
```

**Kök neden:** v3.51'de yer tutucu değişimini Python ile yazmıştım. Docker imajı
`debian:trixie-slim` üzerine **yalnız gerekli paketleri** kuruyor; `python3` yok.
(İmajda `node` VAR — `main.js` sözdizimi denetimi için.)

**Düzeltme:** Python bağımlılığı **tamamen kaldırıldı.** Yer tutucu değişimi artık
`node -e` ile yapılıyor. `node` yoksa **açık hata** veriliyor (sessiz geçmiyor).

### Nasıl doğrulandı

`testler/paketle-test.js` — **25 kontrol**. Kritik olanlar:

```
✔ paketleme adımları python3 KULLANMIYOR (imajda kurulu değil)
✔ TEST ORTAMI: python3 gerçekten PATH dışında
✔ GERÇEK: python3 YOKKEN paketleme GEÇİYOR (kullanıcının 2. hatası)
✔ GERÇEK: python3 yokken varsayılan yazıldı
```

Test, `python3`'ü PATH'ten **çıkarılmış** bir ortam hazırlayıp `== 3) AppRun`
bölümünü gerçekten çalıştırır. Ayrıca tam `paketle.sh` kısıtlı PATH ile uçtan uca
koşturuldu: `1..5. adımlar GEÇTİ`.

Bozma testi: `paketle-python.py` yer tutucu değişimini python3'e geri çevirir →
**10 kontrol kırmızıya döner** (**37/37 bozma yakalandı**).

### Ders

İki sürüm üst üste aynı sınıf hata (imajda olmayan araç varsayımı). Artık
paketleme adımlarında kullanılan her araç için **imajda var mı** kontrolü var.
Konteynerde bulunanlar: `bash`, `node`, `curl`, `xvfb`, `dbus`.

---

## v3.53 — GÜNCELLEME (yerel klasör + minisign, ağ YOK)

İstenen akış: **"bildirim gelir, güncelleme sadece uygulama kapanıp açılınca uygulanır."**
Bu akış yapıldı. Uygulama güncelleme için **hiçbir adrese istek atmaz**.

### Kararlar ve nedenleri

| Karar | Neden |
|---|---|
| Kaynak **yerel klasör** | "Yayınlanmayacak" → sunucu/GitHub Releases yok |
| İmza **minisign** | GPG'den bağımsız, tek dosya imza, Node ile doğrulanabilir |
| Delta (zsync) **YOK** | Ölçüldü: zsync `file://` desteklemiyor ("could not read control file"). Delta yalnız HTTP ile çalışır. Yerel kopya 7 MB için **6 ms**; delta kazancı yok |
| Otomatik indirme **YOK** | AppImageUpdate altın kuralı: onaysız indirme olmaz |
| Açılışta ilk iş uyarı **YOK** | Aynı kural: denetim pencere yüklendikten **4 sn sonra** |

### Nasıl çalışır

```
~/.local/share/arena-ai/guncelleme/     ← (XDG_DATA_HOME'a saygılı)
    ArenaAI-x86_64.AppImage
    ArenaAI-x86_64.AppImage.minisig
    guncelleme.json                      { surum, dosya, sha256 }
    guncelleme.json.minisig
```

1. Açılışta (4 sn sonra) veya **Yardım → Güncellemeleri denetle** ile klasör okunur.
2. Yeni sürüm varsa **tepsi bildirimi** + menüde **"Güncelleme var: sürüm X — şimdi kur"**.
3. Kullanıcı onaylarsa: `.part`'a kopyala → **sha256** → **minisign** → **atomik `rename`**.
4. Yeni sürüm **bir sonraki açılışta** etkin olur (çalışan süreç eski dosyayı tutmaya devam eder — ölçüldü).

### Güvenlik katmanları (hepsi test edildi)

| Katman | Ne yapar |
|---|---|
| **sha256** | manifestteki özet ile dosya birebir karşılaştırılır |
| **minisign (paket)** | `ed25519(blake2b512(dosya))` — anahtar uygulamaya gömülü |
| **minisign (manifest)** | manifestin kendisi de imzalı → sürüm/sha256 oynanamaz |
| **genel imza** | `ed25519(sig64 ‖ trusted_comment)` → imzalı yorum korunur |
| **sürüm düşürme** | kaynaktaki sürüm kuruludan eskiyse **kurulmaz** ve nedeni söylenir |
| **path traversal** | dosya adında `/`, `\`, `..` varsa manifest reddedilir |
| **.bak yedeği** | yerleştirme öncesi eski dosya saklanır |

### Ölçülen iki gerçek hata (bu sürümde düzeltildi)

**1. Electron `blake2b512` DESTEKLEMİYOR.**
```
NODE    20.20.2  → blake2b512: VAR
ELECTRON 45.4.1  → blake2b512: YOK — "Digest method not supported"
```
minisign imzası dosyanın blake2b-512 özeti üzerinden atılır. Düz Node'da geçen
doğrulama **gerçek uygulamada %100 başarısız** olurdu. Bu yüzden `blake2b512_saf()`
saf JavaScript olarak yazıldı ve Node'un yerleşik özetiyle **birebir** karşılaştırıldı
(11/11, gerçek 6.9 MB AppImage dahil).

**2. Testin kendisi KÖR kalıyordu.** `testler/gercek-selftest.sh` gerçek kaynağı
değil, depoda duran **eski `app/main.js` kopyasını** koşuyordu → yeni kod hiç
sınanmıyordu. Artık `main.js` her koşuda betiğin içindeki heredoc'tan çıkarılır.

### DÜZELTİLEN ÜÇÜNCÜ GERÇEK HATA: testler BAYAT dosyayı ölçüyordu

`app/main.js` depoda duran bir kopyaydı ve gerçek kaynaktan **32.537 bayt geride**
kalmıştı: güncelleme kodu (minisign, `blake2b512_saf`, sürüm karşılaştırma) onda
**hiç yoktu**. **13 test** `app/main.js` dosyasını okuyordu → **eski kodu ölçüp
yeşil görünüyordu.**

Ölçüm:

```
heredoc (gerçek kaynak)        : 199055 bayt
app/main.js (testlerin okuduğu): 166518 bayt
fark                           :  32537 bayt

guncelleme_paketi_hazirla   heredoc: VAR  |  app/main.js: YOK  <-- BAYAT
blake2b512_saf              heredoc: VAR  |  app/main.js: YOK  <-- BAYAT
minisign_dogrula            heredoc: VAR  |  app/main.js: YOK  <-- BAYAT
```

**Düzeltme:** `app/main.js` artık **kaynak değil, üretilen dosya**.
`testler/kaynak-esitle.js` onu heredoc'tan üretir; `testler/kaynak-test.js`
iki dosya arasında fark kalırsa **BAŞARISIZ** olur. `hepsi.sh` her koşuda önce
eşitler. Böylece bir daha sessizce bayatlayamaz.

### Bu turda düzeltilen iki sahte-yeşil daha

1. **`gunc-e2e` koşamayınca "TAMAM" yazıyordu.** Test AppImage'i silinince betik
   `[HATA] … bulunamadı` deyip çıkıyor, özet satırı üretmiyordu; `hepsi.sh` bunu
   "TAMAM" sayıyordu. Artık özet yoksa veya çıkış kodu sıfırdan farklıysa
   **BAŞARISIZ**. Test ayrıca dış dosyaya bağımlı olmaktan çıkarıldı: kendi
   paketini üretir.
2. **Bozma her zaman 100. bayta yazılıyordu.** Sahte test paketi 62 baytken
   100. bayt yok → hiçbir şey bozulmuyor, test yanlış geçiyordu. Bozma konumu
   artık dosya boyuna göre seçilir.

### minisign yoksa selftest artık KIRMIZI olmuyor

Önceden minisign bulunmayan makinede selftest **11 kontrolü kırmızı** gösterip
başarısız oluyordu — oysa uygulama imzayı Node `crypto` ile doğrular, minisign'a
**ihtiyaç duymaz**. Artık `ATLANDI` satırı yazılır ve günlüğe geçer. Ayrıca bu
kontroller döngü içinde `kontrol(a, false)` ile adı değişkenden alıyordu;
`selftest-test` bunu haklı olarak reddediyordu — adlar artık açık yazılı.

### Sürüm numarası

```bash
SURUM=1.0.1 ./arena-ai-appimage.sh      # sürümü belirle (varsayılan 1.0.0)
```
Geçersiz sürüm (`abc`, `1.0`, `1.0.0.0`, `1.0.0; rm -rf /`) **yüksek sesle**
reddedilir; sessizce 1.0.0'a düşmez.

### Güncelleme paketi hazırlama

```bash
./guncelleme-imzala.sh output/ArenaAI-x86_64.AppImage 1.0.1
# → guncelleme-paketi/ içinde 4 dosya
# Bunları ~/.local/share/arena-ai/guncelleme/ klasörüne kopyalayın.
```

`minisign` **yalnızca imzalama** için gerekir. Uygulama imzayı Node'un yerleşik
`crypto`'suyla doğrular — **kullanıcı makinesinde `minisign` kurulu olmak zorunda değil.**

### Anahtarlar

```
~/.local/share/arena-ai/anahtar/arena-ai.key   ← GİZLİ, OFFLINE (repo dışında; GIZLI_ANAHTAR ile de verilebilir)
anahtarlar/arena-ai.pub   ← genel, uygulamaya GÖMÜLÜ (derleme sırasında)
```
Genel anahtar `arena-ai-appimage.sh` içine `GUNCELLEME_GENEL_ANAHTAR` olarak yazılmıştır;
`GUNCELLEME_GENEL_ANAHTAR=... ./arena-ai-appimage.sh` ile değiştirilebilir. Geçersiz
anahtar paketlemeyi **durdurur** (boş anahtarla paketlenmez).

---

## 1. Derleme

Docker gerekir (betik yoksa ne yapacağını söyleyip durur).

```bash
chmod +x arena-ai-appimage.sh
./arena-ai-appimage.sh                  # normal derleme (imaj önbellekten kullanılır)
./arena-ai-appimage.sh --yeniden-derle  # imajı sıfırdan derle
./arena-ai-appimage.sh --temizle        # imajı ve build bağlamını sil
./arena-ai-appimage.sh --yardim         # yardım
```

Çıktı:

```
output/ArenaAI-x86_64.AppImage          (~111 MB)
output/logs/docker-build.log            # imaj derleme logu
output/logs/paketle.log                 # paketleme + test logu
output/logs/smoke-ui.txt                # arayüz/pano testinin çıktısı
output/logs/smoke-appimage.txt          # üretilen AppImage'in testi
output/logs/summary.txt                 # sürüm, boyut, sha256, test sayısı
```

`output/build/` her koşuda yeniden yazılır; uygulama kodu **her zaman** bu taze
bağlamdan paketlenir (bkz. §7, bulunan 5. kusur). İmaj her koşuda `docker build` ile
denetlenir; değişmeyen katmanlar önbellekten gelir, yani saniyeler sürer.

Derleme adımları (hepsi betiğin içinde, dışa bağımlılık yok):

1. `debian:trixie-slim` + Electron **v45.4.1** (sha256 sabit ve doğrulanır)
2. Gereksiz dil paketleri silinir (`tr.pak`, `en-US.pak` kalır)
3. `appimagetool` indirilir
4. AppDir kurulur: `usr/lib/arena-ai/`, `usr/bin/arena-ai`, `arena-ai.desktop`, `AppRun`, 256×256 simge
5. **Üç duman testi** koşar; biri düşerse AppImage üretilmez
6. `appimagetool --no-appstream` ile AppImage üretilir, üretilen dosya tekrar test edilir

---

## 2. Kullanım

```bash
chmod +x ArenaAI-x86_64.AppImage
./ArenaAI-x86_64.AppImage                  # arayüzü aç
./ArenaAI-x86_64.AppImage --tani           # ortam tanısı (çekmece/GPU/DISPLAY/simge)
./ArenaAI-x86_64.AppImage --selftest       # kendi kendini test et (152 kontrol)
./ArenaAI-x86_64.AppImage --cerez-aktar    # tarayıcıdaki oturumu aktar (bkz. §5)
./ArenaAI-x86_64.AppImage --appimage-info  # paket bilgisi
```

### Uygulama açılmıyorsa / sessizce kapanıyorsa

Her açılış adımı günlüğe yazılır:

```bash
cat ~/.local/state/arena-ai/uygulama.log
```

Örnek (sağlıklı açılış):
```
[2026-11-19T12:17:37Z] --- uygulama başladı (sürüm 1.0.0, Electron 45.4.1)
[2026-11-19T12:17:37Z] DISPLAY=:0 oturum=x11 masaüstü=GNOME
[2026-11-19T12:17:37Z] çekmece oluşturuldu
```

Çekmece kütüphanesi yoksa uygulama **artık kapanmaz**, pencere normal açılır ve günlüğe
`ÇEKMECE OLUŞTURULAMADI: ...` yazar. Ayrıntılı tanı için:

```bash
./ArenaAI-x86_64.AppImage --tani
```

`--tani` çıktısı: Electron/Chromium sürümleri, `DISPLAY`, oturum türü, GPU durumu, veri ve
günlük yolları, aktarma portunun boş olup olmadığı, **simgenin bulunup bulunmadığı** ve
**çekmece desteğinin gerçekten çalışıp çalışmadığı** (düzeltme önerisiyle birlikte).

FUSE yoksa:

```bash
APPIMAGE_EXTRACT_AND_RUN=1 ./ArenaAI-x86_64.AppImage
```

## 3. Çekmece (tray) ve menü

Uygulama açılınca **sistem çekmecesinde** bir simge görünür. Sağ tuşla (veya sol tuşla) menü açılır:

| Öğe | Ne yapar |
|---|---|
| **Göster** | Pencereyi öne getirir |
| **Gizle** | Pencereyi gizler, uygulama çekmecede kalır |
| **Hepsi Seç** | Odaklı alanda tüm metni seçer (`Ctrl+A`) |
| **Kes** | Seçili metni keser (`Ctrl+X`) |
| **Kopyala** | Seçili metni kopyalar (`Ctrl+C`) |
| **Yapıştır** | Panodaki metni yapıştırır (`Ctrl+V`) |
| **Yeni pencere** | Uygulama içinde yeni arena.ai penceresi (Ctrl+N) |
| **Tarayıcıdan oturum aktar…** | Google girişi için: tarayıcıdaki oturumu devralır (bkz. §5) |
| Yeniden Yükle | Sayfayı yeniler |
| Arena.ai sayfasını tarayıcıda aç | Varsayılan tarayıcıda açar |
| **Çıkış** | Uygulamayı tamamen kapatır |

* Pencereyi kapatmak (X) uygulamayı **kapatmaz**, çekmeceye küçültür. Tam çıkış: menü → Çıkış.
* Pano komutları **odaklı öğeye** gönderilir; kendi tamponumuzu yazmıyoruz — satır sonları,
  zengin metin ve geri alma bozulmaz. Pencere gizliyken pano öğesine basılırsa önce gösterilir.
* `Ctrl+C / Ctrl+V / Ctrl+X / Ctrl+A` **doğrudan** çalışır; `Ctrl+Shift+...`'e kaydırılmamıştır ve
  çekmece hızlandırıcıları `registerAccelerator: false` ile tanımlıdır (site kısayollarını ezmez).
### Pencere modeli

**Temel kural:** Uygulama açıldığında **her zaman site adresi** (`arena.ai`) açılır.
Giriş/Google penceresi **kendiliğinden asla açılmaz** — yalnızca kullanıcı **giriş öğesine**
(`Log In`, `Sign in with Google`, `Continue with…`) gerçekten tıkladığında açılır.
Fare hareketi, rastgele bir tıklama veya sayfanın kendi yönlendirmesi sayılmaz.
Ayrıca açılıştan sonraki **ilk 12 saniye** ana pencere arena.ai dışına çıkamaz.

**Sunucu yönlendirmesi (302/303) ile Google'a gidilirse** de akan süreç ayrı giriş penceresine
taşınır (`will-redirect`); ana pencere arena.ai'de kalır. Açılış koruması **yalnızca kullanıcı
henüz girişe tıklamadıysa** geçerlidir — erken giriş denemesinde koruma devre dışı kalır,
aksi halde pencere arena.ai'ye geri dönüyordu.

**Pencere arka ucu:** X sunucusu (`DISPLAY`) **varsa X11**; **yoksa Wayland**.
Karar `app/main.js` ve `AppRun` içinde aynı mantıkla verilir ve `--tani` çıktısında görünür.
`ARENA_WAYLAND=1` Wayland'ı zorlar.

> ⚠️ **Saf Wayland'de çökme (v3.12'de düzeldi):** Wayland oturumunda X11'i zorlamak,
> XWayland yoksa uygulamayı pencere açmadan öldürüyordu:
> `Missing X server or $DISPLAY / The platform failed to initialize. Exiting.`
> Süreç çıkıyor, çekmece kalıntısı kalıyor → "çekmecede var, pencere yok" belirtisi.
> Ayrıca `ozone-platform-hint` bu Electron sürümünde X11'i seçmeye devam ediyor;
> bu yüzden açık `--ozone-platform` anahtarı kullanılıyor.
> Wayland'de headless Weston ile ölçüldü: `görünür=true boyut=1280x860`. Wayland deneysel olduğu ve KDE Plasma +
Wayland'de süreç pencere açılmadan sonlanabildiği için X11 seçildi; `ARENA_WAYLAND=1` ile
Wayland zorlanabilir (o durumda `ozone-platform-hint=auto`).

**Menü çubuğu görünürdür** (Dosya / Düzen / Görünüm / Yardım); `Ctrl+N` yeni pencere,
`Ctrl+C/V/X/A` doğrudan çalışır. Sayfanın kendi
kendine yaptığı yönlendirmeler durdurulur ve ana pencere `arena.ai`'de kalır.

| Ne | Nerede açılır |
|---|---|
| `arena.ai` sayfaları, site içi gezinme | **ana pencere** |
| Site içi `target=_blank` linkler, **Ctrl+N** | **uygulama içi yeni pencere** (ana pencereden bağımsız) |
| Google / OAuth giriş sağlayıcıları | **giriş penceresi** (ana pencereyle **aynı oturum**, menülü) |
| arena.ai dışı dış bağlantılar | **varsayılan tarayıcı** |

Çekmece menüsünde **Yeni pencere** (Ctrl+N) vardır; site içi pencereler de aynı gezinme
politikasıyla çalışır (yine uygulama içinde kalırlar).

## 4. Testler (betik çalıştırır)

| Test | Ne ölçer |
|---|---|
| 1 — `AppRun --appimage-info` | Paket bütünlüğü, AppRun çalışıyor mu |
| 2 — xvfb + yerel test sayfası (`--selftest`) | Pencere, çekmece, simge dosyası, **8 menü öğesi**, pano zinciri, gizle/göster, hedef adres, tarayıcı kimliği, **çekmece hatasında ölmeme**, **günlük dosyası**, **ayrı giriş/yardım penceresi** |
| 3 — üretilen AppImage | Üretilen dosya gerçekten çalışıyor mu |

Test 2 **152 kontrolünün tamamı geçmezse** derleme başarısız olur, AppImage üretilmez.
Pano testi kendi penceresinde koşar — canlı sitenin DOM'una enjekte etmek güvenilir değildir
(React sayfayı yeniden çizip alanı sıfırlıyor; bu kırılganlık ölçülüp giderildi).

## 5. Google ile giriş — neden çalışmıyor, ne yapmalı

**Google, Electron tabanlı uygulamalarda hesap girişini reddediyor.** Bu bir uygulama hatası
değil, Google'ın gömülü tarayıcı (embedded browser) politikasıdır. Ölçüldü:

* arena.ai → **Continue with Google** → `accounts.google.com/v3/signin/rejected`
* Ekranda: *"Couldn't sign you in — This browser or app may not be secure."*
* Denendi ve **hiçbiri geçmedi**: gerçek Chrome user-agent'ı; Chrome istemci ipuçları
  (`sec-ch-ua`, `sec-ch-ua-full-version-list`); `navigator.userAgentData` taklidi;
  `window.chrome` nesneleri (`app`, `csi`, `loadTimes`); `AutomationControlled` kapatma.

Uygulama bu reddi yakalar ve **ayrı bir yardım penceresinde** Türkçe çözüm sayfası gösterir
(İngilizce hata yerine).

Önemli: **giriş akışı ayrı pencerede yürür** — arena.ai ana pencerede kalır:

| Adres | Nerede açılır |
|---|---|
| `arena.ai` ve alt alanları | **ana pencere** |
| `accounts.google.com`, OAuth sağlayıcıları (Clerk/Auth0/Apple/Microsoft…) | **giriş penceresi** (980×780, ayrı oturum `persist:arena-giris`) |
| Diğer dış bağlantılar | sistem tarayıcısı |

Giriş başarılı olursa (arena.ai'ye dönüş) giriş penceresi kendiliğinden kapanır ve ana pencere
tazelenir. Google reddederse giriş penceresi kapanır, **Türkçe yardım penceresi** açılır.
Yardım penceresinden:
* **“Tarayıcıdan oturum aktar…”** → çerez aktarma akışını başlatır (§5-B)
* **“arena.ai'yi tarayıcıda aç”** → sistem tarayıcısı
* **“Kapat”** → pencereyi kapatır, ana pencere olduğu gibi kalır

### Çözüm A — kendi e-posta girişi (en kolay)
Giriş ekranında **"Continue with email"** yolunu kullanın. Ölçülen akış:
`E-posta` → **Create Account** ekranı (ad isteğe bağlı) → arena.ai tek seferlik kodu
e-postanıza gönderir. Google hesabı gerektirmez, uygulama içinde çalışır.
(Not: arena.ai'nin Cloudflare Turnstile kutusu çıkabilir; bir kez işaretlemeniz yeterli.)

### Çözüm B — tarayıcıdaki oturumu aktarma (`--cerez-aktar`)

1. Uygulamayı uçbirimden şu şekilde açın:
   `./ArenaAI-x86_64.AppImage --cerez-aktar`
   (çekmece menüsünden **Tarayıcıdan oturum aktar…** de aynısını yapar)
2. Tarayıcınızda açılan sayfadaki **tek satırlık betiği** kopyalayın.
3. Normal tarayıcınızda `https://arena.ai` açın, **Google ile giriş yapın**.
4. Aynı sekmede adres çubuğuna `javascript:` yazıp betiği yapıştırın ve Enter'a basın.
   (Tarayıcı `javascript:` yazımını silebilir; yapıştırdıktan sonra başına tekrar ekleyin.)
5. Sayfada **"Aktarılan çerez: N"** yazısını görünce uygulama çerezleri alır, sunucu kapanır.
   Uygulamayı normal açın — giriş yapılmış olarak gelir.

Güvenlik: aktarma sunucusu **yalnızca 127.0.0.1** üzerinden dinler, **tek kullanımlık anahtar**
ister, yalnızca `arena.ai` / `auth.arena.ai` / `clerk` alan adlarındaki çerezleri kabul eder,
5 dakika sonra kendini kapatır. Çerezler `expirationDate` ile yazılır — aksi hâlde Electron
onları oturum çerezi sayıp diske yazmaz ve uygulama kapanınca oturum kaybolurdu (ölçüldü).

## 6. Bilinen sınırlar

* **İnternet gerekir.** Site canlı yüklenir; çevrimdışı kopya yoktur.
* **Google girişi** yukarıdaki gibi sınırlıdır (§5).
* **Cloudflare doğrulaması.** Uygulama normal bir Chrome kimliği (user-agent) kullanır —
  ölçüldü: Electron'un varsayılan UA'sı ile bot ekranı **her açılışta** çıkıyor, Chrome UA'sı ile
  **çıkmıyor**. Yine de ağınız şüpheli görünürse "Verify you are human" kutusu çıkabilir;
  bir kez işaretlemeniz yeterlidir.
* **Çekmece GNOME'da görünmeyebilir.** GNOME tepsi simgelerini varsayılan göstermez.
  `libayatana-appindicator3-1` kurun ve AppIndicator eklentisini etkinleştirin.
  KDE/XFCE/Cinnamon'da ek kurulum gerekmez.
* **`--no-sandbox`** kullanılır: AppImage salt-okunur squashfs'ten bağlandığı için
  `chrome-sandbox` setuid çalamaz. Site içeriği yine `contextIsolation: true`,
  `nodeIntegration: false`, `sandbox: true` ile izole bir render sürecinde çalışır.
* **Oturum çerezleri** uygulama profilinde saklanır; tarayıcınızla paylaşılmaz (§5-B hariç).
* **Wayland**: X11 (XWayland) üzerinden çalışır; tepsi davranışı masaüstüne göre değişir.
* **`libva error: ... iHD_drv_video.so init failed` / `Persistent cache error`**: zararsız
  uyarılardır (donanımsal video kodlama yok, GPU önbelleği). Uygulama varsayılan olarak GPU
  hızlandırmayı **kapatır**; açmak isterseniz `ARENA_GPU=1 ./ArenaAI-x86_64.AppImage`.

## 7. Yerel doğrulama kaydı

Bu ortamda Docker yok; `paketle.sh` adımları **gerçek Electron 45.4.1 + gerçek appimagetool**
ile birebir koşturuldu:

* `desktop-file-validate` → geçti
* AppRun → `sh -n` geçti
* arayüz/pano testi → **18/18 BAŞARILI**
* `appimagetool --no-appstream` → 111 MB AppImage üretildi
* **üretilen AppImage** üzerinde `--selftest` → **gerçek `https://arena.ai` ile 2/2 kez 18/18**
* `--cerez-aktar` uçtan uca: sayfa 200, yanlış anahtar 403, kötü alan adlı çerez filtrelendi,
  `httpOnly` korundu, **yeni süreçte oturum kalıcı** (sqlite `Cookies` doğrulandı)

Bu sırada bulunan ve düzeltilen gerçek kusurlar:

1. Electron varsayılan user-agent'ı Cloudflare bot kontrolünü tetikliyordu → Chrome UA'sına geçildi.
2. AppImage testi küçük `/tmp` (tmpfs) olan sistemlerde disk dolduğu için düşüyordu →
   test `TMPDIR`'i büyük diske alır, boş alanı raporlar, bir kez yeniden dener.
3. Pano testi canlı sitenin DOM'una enjekte ediliyordu → React alanı sıfırlayınca kırılıyordu;
   test kendi penceresine taşındı (gerçek siteyle 3/3 kararlı).
4. `expirationDate` verilmeyen çerez diske yazılmıyordu → aktarılan oturum kapanışta kaybolurdu;
   30 günlük süre verildi.
5. **Simge bulunamıyordu**: paketlenmiş yapıda `main.js` beş dizin derinde
   (`usr/lib/arena-ai/resources/app`), yol iki seviye yukarıyı arıyordu → üretilen AppImage
   simgesiz kalıyordu. Yol adayları düzeltildi, paketleme simgeyi `main.js`'in yanına da
   kopyalıyor ve `--selftest` artık simgenin bulunduğunu doğruluyor.
6. **Menü çubuğu gizliydi**: `setMenuBarVisibility(false)` yüzünden Dosya/Düzen/Görünüm/Yardım
   görünmüyordu. Artık görünür ve `--selftest` bunu kontrol ediyor.
7. **Çekmece yoksa tıkanma**: çekmece (tray) oluşamazsa pencereyi gizlemek uygulamayı
   ulaşılamaz bırakıyordu; artık o durumda pencere normal kapanır.
8. **Cloudflare doğrulaması**: arena.ai bazen "Verify you are human" katmanı gösteriyor
   (tıklamayı yutan dialog). Bu siteden gelir, uygulamadan değil; kutuyu işaretleyince geçer.
9. **Wayland'de sessiz kapanma**: KDE Plasma + Wayland'de `./ArenaAI-x86_64.AppImage`
   pencere açmadan dönüyordu. Artık varsayılan X11/XWayland; `AppRun` sıfır dışı çıkışta
   günlüğün son satırlarını **görünür** şekilde yazdırır (sessiz kapanma yok).
10. **Google'a sunucu yönlendirmesi**: `will-redirect` yalnızca "red" için dinleniyordu;
   302/303 ile Google'a gidiş ana pencerede açılıyordu. Artık giriş penceresine taşınıyor.
11. **Açılış koruması çok agresifti**: 12 sn'lik koruma erken giriş denemesini engelleyip
   pencereyi arena.ai'ye geri döndürüyordu; artık kullanıcı girişe tıklayınca koruma kalkıyor.
12. **Testler hedef adrese/sayfa hızına bağımlıydı**: "ana pencere hedefte kaldı" kontrolleri
   birebir URL eşitliği veya arena.ai kontrolü kullanıyordu; yerel test sunucusunda ve
   uygulamanın kendi `data:` hata sayfasında gereksiz yere düşüyordu. Artık tek bir
   `ana_pencere_hedefte_mi()` yardımcısı var: hedef site · arena.ai · `about:blank`
   (yükleniyor) · `data:` (kendi hata sayfası) kabul; giriş adresi kabul değil.
   Üç ortamda doğrulandı: arena.ai · 127.0.0.1 açık · 127.0.0.1 kapalı.
13. **Ana pencere Google'a kaçıyordu**: giriş zinciri 302 yönlendirmeleriyle ilerliyor
   (`nextjs-api/sign-in/google` → `auth.arena.ai` → `accounts.google.com`); `will-redirect`
   yalnızca "red" için dinleniyordu, bu yüzden Google sayfası ANA pencerede açılıyordu
   ("site içinde açılıyor" gözlemi). Artık giriş adresine giden her yönlendirme giriş
   penceresine taşınıyor. Ölçüm: `pencere=2 | giriş=VAR | ANA=https://arena.ai/`.
14. **Giriş penceresinin kimliği eksikti**: ayrı oturum (`persist:arena-giris`) kurulduğu için
   UA/clients-hints ayarları oraya uygulanmıyordu; ayrıca `Sec-CH-UA` başlıkları Electron
   olarak (`Chromium`, `Not:A-Brand`) gidiyordu. Artık iki oturumda da UA + `Sec-CH-UA*`
   Chrome gibi; sonradan açılan tüm pencereler de `web-contents-created` ile kapsanır.
15. **Giriş penceresi ayrı oturumdaydı**: `partition: 'persist:arena-giris'` yüzünden
   giriş çerezleri ana pencereyle paylaşılmıyordu; Google girişi tamamlansa bile arena.ai
   oturumu oluşmuyordu. Ayrıca pencere **menüsüzdü** (ana pencereden farklı görünüyordu).
   Artık aynı oturum + görünür menü çubuğu + her durumda görünür pencere.
   `--selftest` bunu 3 yeni kontrolle doğrular.
16. **Harici tarayıcıya yönlendiriyordu**: v3.15'te red anında `shell.openExternal` ile
   sistem tarayıcısı **otomatik** açılıyordu. Artık hiçbir kod yolu kendiliğinden harici
   tarayıcı açmaz; giriş penceresindeki `target=_blank` istekleri de pencere içinde açılır.
   Ölçüm: gerçek akışta `openExternal` çağrı sayısı **0**.
17. **Ölçüldü — kimlik yaması tek başına sorun değil**: Chrome UA + `Sec-CH-UA` ile de, hiçbir kimlik
   ayarı olmadan da (`ARENA_KIMLIKSIZ=1`) Google `signin/rejected` veriyor. Yani engel UA
   değil; Google ortamı (gömülü çerçeve + veri merkezi IP) tanıyor. Bu yüzden kodda
   `ARENA_CHROME_TAKLIDI` seçeneği bırakıldı (ölçüm için). Ölçülen dört mod: Chrome
   taklidi / sade / CDP ile sayfa-içi Chrome paritesi / `--no-sandbox` açık-kapalı —
   dördünde de aynı sonuç. Yani engel uygulamanın kimliği değil.
18. **Otomatik yardım penceresi de kaldırıldı**: red anında artık hiçbir pencere açılmıyor.
19. **Red akışı doğal akışı kesiyordu**: Google red verince giriş penceresi kapatılıp yerine
   yardım penceresi açılıyordu; kullanıcı bunu "mail yazınca pencere başka sayfaya yöneliyor"
   diye görüyordu. Artık giriş penceresi **kapanmaz**, Google'ın sayfası yerinde kalır;
   yardım penceresi **ek** olarak açılır. `--selftest` iki yeni kontrolle doğrular.
15. **Saf Wayland'de anında çıkış / pencere yok**: `--ozone-platform=x11` zorlaması XWayland
   yoksa uygulamayı öldürüyordu; `ozone-platform-hint` de işe yaramıyordu. Artık X yoksa
   açıkça `--ozone-platform=wayland` kullanılıyor. Headless Weston ile gerçek Wayland
   oturumunda ölçüldü (pencere görünür, çekmece var, selftest 43/43).
16. **Pencere oluşturma sessizce düşebiliyordu**: `pencere_olustur()` içinde bir adım
   (`moveTop`, `setUserAgent`, `loadURL`) hata verse pencere hiç oluşmuyor, çekmece ise
   oluşuyordu. Artık pencere oluşturma `try/catch` içinde; hata olsa bile sade bir yedek
   pencere açılır ve günlüğe yazılır. 2 sn sonra pencere yok/görünmüyorsa yeniden
   oluşturulur, gösterilir; hâlâ görünmüyorsa **sistem bildirimi** çıkar.
   Günlüğe her açılışta `pencere durumu: görünür=… boyut=… konum=…` yazılır.
17. **Çekmece var, ana pencere yok**: pencere yalnızca `ready-to-show` olayında gösteriliyordu.
   Sayfa yavaş yüklenirse (Cloudflare doğrulaması, ağ sorunu) bu olay hiç gelmiyor ve
   pencere HİÇ açılmıyordu. Artık pencere `show: true` ile açılır; ayrıca 1.5 sn'lik
   emniyet kemeri, `did-fail-load` ve `moveTop()` var. Çekmeceden **Göster**, pencere
   kapanmışsa yeniden oluşturur. `--selftest` "ana pencere görünür" kontrolü ekler.
18. **Yanlış alarm veren test**: `giriş sırasında ana pencere bozulmadı` kontrolü birebir URL
   eşitliği istiyordu ve zamana duyarlıydı (sayfa yenilenirken `getURL()` boş dönebiliyor).
   Ölçüt artık: **ana pencere Google'a kaçmadı**. Kabul edilen durumlar: hedef site, arena.ai,
   hâlâ yükleniyor (`about:blank`) ve uygulamanın kendi "Sayfa yüklenemedi" sayfası (`data:`).
   Her koşuda ölçülen adres çıktıya yazılır:
   `[selftest] ana pencere: "X" -> "Y" (hedef: Z)`. Üç ortamda doğrulandı
   (arena.ai · 127.0.0.1 açık · 127.0.0.1 kapalı).
19. **Kendiliğinden Google penceresi**: sayfa açılışta kendi kendine giriş akışına
   kaçtığında giriş penceresi açılıyordu. Artık "gerçek kullanıcı tıklaması" ölçütü var
   (ana süreçte `before-input-event`/`input-event` + preload `isTrusted`); tıklama yoksa
   giriş penceresi açılmaz, ana pencere `arena.ai`'de kalır.
20. **Site içi linkler** dış tarayıcıya gidiyordu (ölçüldü: pencere sayısı 1 → 1). Artık
   uygulama içi yeni pencerede açılıyor (1 → 2, ana pencere arena.ai'de kalır) ve
   `--selftest` bunu doğruluyor.
21. **Giriş ayrı pencerede**: Google giriş sayfası ana pencerede açılıp arena.ai'yi eziyordu.
   Artık giriş sağlayıcıları ayrı pencerede açılır; `--selftest` hem Google sayfasının ayrı
   pencerede yüklendiğini hem de ana pencerenin adresinin bozulmadığını doğrular.
22. **Ayrı pencere**: Google red sayfası önce ana pencerenin içeriğini eziyordu (arena.ai
   kayboluyordu). Artık kendi penceresinde açılır; `--selftest` ana pencerenin adresinin
   bozulmadığını ayrıca doğrular.
23. **Sessiz kapanma**: çekmece kütüphanesi yoksa yakalanmayan istisna süreci öldürebiliyordu;
   artık yakalanır, uygulama açık kalır ve günlüğe yazılır. Ek olarak günlük dosyası,
   global hata yakalayıcılar ve `--tani` modu eklendi.
24. **İmaj önbelleği**: "imaj zaten var" denilip `docker build` atlanıyordu; uygulama kodu
   imaj katmanına gömülü olduğu için eski sürüm paketleniyor ve `HATA: cerez aktarma kodu eksik`
   ile derleme düşüyordu. Artık (a) dosyalar taze `/app/src` bağlamından kopyalanır,
   (b) `docker build` her koşuda çalışır, (c) imajdaki ve kopyalanan `main.js` md5'i
   yerelle karşılaştırılır — eski kod sessizce paketlenemez.

---

## Sürüm 3.40 — paketleme bozulması ve iç betik denetimi

### Ne oldu

v3.39 derlemesi `paketle.sh` dosyasında düştü:

```
paketle.sh: satır 271: beklenmeyen jeton '<' yakınında sözdizim hatası
```

Sebep: v3.39'da AppRun denetimi eklenirken betiğin içine bir Python bloğu yazılmıştı.
O bloktaki `if s.count('"') % 2 != 0:` satırı, çevreleyen üçlü tırnakla birleşip Python
metnini erken kapattı; geri kalan her şey `paketle.sh` dosyasına ham metin olarak aktı.
Düzeltildi: denetim sadeleştirildi, Python bloğu kaldırıldı.

### Verdiği ders

Betik kendi içinde **8 dosya üretiyor**: AppRun, paketle.sh, Dockerfile, main.js,
preload.js, .desktop, sunucu.js, PAKET. Üç turda iki kez kırıldı (v3.38 AppRun,
v3.39 paketle.sh). Bu yüzden iki katman eklendi:

1. **`testler/uretim-test.js`** — üretilen her dosyayı betikten çıkarır,
   `bash -n` / `node --check` ile denetler; AppRun'u **gerçekten çalıştırır**
   (`--appimage-info`, çıktı kodu 0 beklenir).
2. **Paketleme betiğinin içinde** — `sh -n` ölümcül + satır satır tırnak dengesi
   denetimi (v3.38'deki dengesiz tırnak hatasını yakalar).

### Ölçüm

`uretim-test` **21/21**. Bilerek bozulduğunda: v3.38 hatası **3 kontrol**,
v3.39 hatası **1 kontrol** kırıyor.

Testlerin tamamı (`./testler/hepsi.sh`):

```
uretim 21 · kota 12 · menü 23 · politika 9 · özellik 20 · hedef 6 · düzen 10  = 101 ölçüm
TÜM TESTLER GEÇTİ
```

### Not

Bu turda OKUBENI güncellenirken aynı tırnak hatası bir kez daha yapıldı ve düzeltildi.
Bu tür metinlerde üçlü tırnak kullanılmaması gerekiyor.

---

## Sürüm 3.41 — güvenlik: iki gerçek açık kapatıldı

Kullanıcı sordu: "güvenlik testleri eksik mi?" — **Evet, eksikti.** Eski testler yalnızca
güvenlik kancalarının *varlığını* ölçüyordu ("`setPermissionCheckHandler` geçiyor mu"),
*davranışını* değil. Kodu denetleyince iki gerçek açık çıktı.

### Açık 1 — güvenli olmayan protokoller geçiyordu

`will-navigate` yalnızca `http:` / `https:` durumlarını ele alıyordu; `file:`,
`javascript:`, `data:`, `chrome:`, `about:` adresleri `else` dalına düşüp **izin alıyordu**.
Sayfa içeriği `location = 'file:///etc/passwd'` diyerek yerel dosya gösterebilirdi.

Kapatıldı: yeni `guvenli_adres_mi()` fonksiyonu ve **dört pencerenin dördünde** de
(ana, alt, giriş, yardım) `will-navigate` denetimi.

### Açık 2 — indirme dosya adı temizlenmiyordu

`oge.getFilename()` sunucudan gelir. `../../.bashrc` gibi bir ad, dosyayı İndirilenler
dışına yazabilirdi (path traversal). Kapatıldı: `dosya_adi_temizle()` — yol ayırıcıları,
`..`, gizli dosya öneki ve kontrol karakterleri temizlenir; uzunluk sınırlanır.

### Ek: izin kararı tek kaynakta

`izin_verilsin_mi()` — şu an **daime false**. Kamera, mikrofon, konum, bildirim, pano,
USB, seri port, HID, ekran yakalama, harici açma… hepsi reddedilir. İki katman
(`setPermissionRequestHandler` + `setPermissionCheckHandler`) aynı kararı kullanır.

### Yeni test: `testler/guvenlik-test.js` — 33 ölçüm

Davranışı ölçer, varlığı değil:

| Bölüm | Ne ölçülüyor |
|---|---|
| pencere ayarları | 4 blokta sandbox/nodeIntegration/contextIsolation; `sandbox: false` hiç geçmiyor |
| protokol | 12 tehlikeli adres (`file:`, `javascript:`, `data:`, `chrome:`…) gerçekten engelleniyor; **her** `will-navigate` işleyicisi denetim yapıyor |
| izinler | 17 izin türünün hepsi reddediliyor |
| indirme | 11 dosya adı senaryosu (`../../.bashrc`, `.gizli`, `a\u0000b`, 800 karakter…) |
| harici tarayıcı | `shell.openExternal` **yalnız 1 çağrı**, yalnız `harici_ac()` içinde |
| sertifika / webview | `preventDefault` gerçekten var |
| preload | sayfaya `ipcRenderer` / `require` / `node` sızmıyor |

### Kanıt — 9 kasıtlı bozma, 9'u yakalandı

| Bozma | Sonuç |
|---|---|
| ana pencere protokol denetimi kaldırıldı | işleyici#3 yakalandı |
| giriş penceresi denetimi kaldırıldı | işleyici#1 yakalandı |
| yardım penceresi denetimi kaldırıldı | işleyici#2 yakalandı |
| izinlerden `media` açıldı | "verilen: media" |
| dosya adı temizliği kaldırıldı | yakalandı |
| alt pencerede `sandbox: false` | 3 kontrol kırıldı |
| otomatik harici tarayıcı eklendi | "openExternal 2 çağrı" |
| preload'a `ipcRenderer` sızdırıldı | yakalandı |
| sertifikada `preventDefault` kaldırıldı | yakalandı |

Test bu turda **kendi zayıflığını** da gösterdi: ilk hâli ana pencere denetimini 900
karakter ileriye bakarak ölçüyordu ve alt pencerenin denetimini ödünç alıyordu. Düzeltildi:
artık **her** işleyici kendi gövdesinde ölçülüyor. Bu düzeltme sayesinde giriş ve yardım
pencerelerindeki gerçek eksik ortaya çıktı.

Testlerin tamamı (`./testler/hepsi.sh`): **115 ölçüm**, hepsi geçiyor.

---

## Sürüm 3.42 — her pencere sandbox'ta, IPC'ye gönderici doğrulaması

v3.41 kullanıcıya "hâlâ eksik olanlar" listesi verdi. Kullanıcı "sen seç" dedi.
Seçilen: **en yüksek riskli olan**, çünkü diğerleri (CSP, proxy, otomatik güncelleme)
kullanıcının makinesinde zaten çalışan akışı bozma riski taşıyor. Bu ikisi bozmuyor.

### Açık 3 — üç pencere `webPreferences` HİÇ vermiyordu

Electron'da `new BrowserWindow({ ... })` çağrısında `webPreferences` yoksa
varsayılan **`sandbox: false`** olur. v3.41'e kadar üç pencere böyleydi:

| Pencere | Ne yapar |
|---|---|
| tanı penceresi (`TANI_SITELER`) | siteye girer, Log In'e basar |
| yedek pencere | ana pencere kurulamazsa siteyi açar |
| pano testi penceresi | `--selftest` sırasında açılır |

v3.41'in 1. bölüm testi bunu **görmedi**, çünkü yalnızca *var olan*
`webPreferences: {` bloklarını denetliyordu. Boşluğu kendi kendine ölçen bir test yoktu.

Kapatıldı: `guvenli_web_preferences()` tek kaynak —

```js
contextIsolation: true, nodeIntegration: false,
nodeIntegrationInWorker: false, nodeIntegrationInSubFrames: false,
sandbox: true, webviewTag: false,
allowRunningInsecureContent: false, experimentalFeatures: false,
webSecurity: true, spellcheck: false
```

Ana pencere, giriş/yardım pencereleri, tanı penceresi, yedek pencere ve pano testi
penceresi artık buradan geçiyor. Yeni pencere eklenirse test onu da ölçer.

### Açık 4 — IPC göndericisi doğrulanmıyordu

`ipcMain.on('arena:bul-sonuc', ...)` gelen mesajın **hangi webContents'ten**
geldiğine bakmıyordu; `veri.islem` de serbest metindi. Kapatıldı:
`bilinen_pencere_mi()` + `BUL_ISLEMLERI` beyaz listesi. Bilinmeyen gönderici
günlüğe yazılıp reddedilir.

### Yeni ölçümler — `guvenlik-test.js` 33 → 45

| Bölüm | Ne ölçülüyor |
|---|---|
| 9) her pencere | **her** `new BrowserWindow(` gövdesi ayrı ayrıştırılır; `webPreferences` almayan pencere = hata. Ayar fonksiyonunun kendisi de denetlenir |
| 10) ipc | gönderici doğrulaması, işlem beyaz listesi, **ipcMain kanal sayısı tam 2** |

`ozellik-test.js` 21 → 22 (ayarın tek kaynaktan geldiği ölçülüyor).

### Bu turda test iki kez yanlış kırmızı verdi — ikisi de düzeltildi

1. **Yorum kod sanıldı.** Yeni eklenen açıklama satırı `sandbox: false'tur`
   içeriyordu; "kodda `sandbox: false` var mı" testi bunu yakaladı. Test artık
   **yorumları ayıklıyor** (`//` sonrası atılır) ve yalnız kodu denetliyor.
   Bu, `uretim-test.js`'in `uretim-test.js`'teki "gömülü dosya" denetiminin
   de doğru tarafında: orada da iğne arama kod üzerinde yapılmalı.
2. **"en az 4 blok" eşiği.** Pencereler tek kaynağa taşındığı için satır içi
   blok sayısı 3'e düştü. Eşik "varlık" ölçen eski zayıf desendi; kapsam artık
   9. bölümde ölçülüyor, eşik 3'e indirildi ve yanına **gerçek** kapsam testi kondu.

### Kanıt — 4 bozma, 4'ü yakalandı

| Bozma | Sonuç |
|---|---|
| pano testi penceresinden `webPreferences` silindi | 1 güvenlik kontrolü kırıldı |
| ortak ayarda `sandbox: false` | **2 güvenlik + 2 özellik** |
| IPC gönderici doğrulaması silindi | 2 güvenlik |
| 3. bir `ipcMain` kanalı eklendi | 1 güvenlik (kanal beyaz listesi) |

`--selftest`'e 7 kontrol eklendi: 4 ayar + asıl pencerenin sandbox'ta olduğu
(`getLastWebPreferences`) + kendi göndericisinin kabul / yabancının reddi.

Testlerin tamamı (`./testler/hepsi.sh`): **148 ölçüm**, hepsi geçiyor.

---

## Sürüm 3.43 — çerez aktarma sunucusu: üç gerçek açık

`--cerez-aktar` yolunda kendi **yerel HTTP sunucumuz** var
(`127.0.0.1:47711`). Bugüne kadar hiç test edilmemişti. Test yazınca üç açık çıktı.

### Açık 5 — alan adı süzgeci bozuktu, saldırgan çerez YAZABİLİYORDU

```js
// ESKİ
/(^|\.)arena\.ai$|(^|\.)auth\.arena\.ai$|(^|\.)clerk\.|(^|\.)clerk\.com$/
```

`(^|\.)clerk\.` **herhangi bir alan adının başında** eşleşiyor — sonda `$` yok.
Ölçüldü:

| Gönderilen alan adı | Eski süzgeç |
|---|---|
| `clerk.saldirgan.net` | **GEÇİYOR** |
| `clerk.com.evil.io` | **GEÇİYOR** |
| `arena.ai.saldirgan.com` | red |

Sonuç: `/aktar`'a erişebilen biri, `clerk.saldirgan.net` alan adıyla çerez
yazdırabiliyordu. Kapatıldı: `cerez_alani_uygun_mu()` — **tam eşleşme veya gerçek
alt alan** (`kotu.arena.ai` geçer, `arena.ai.kotu` geçmez). Aynı süzgeç
`tarayici_cerezlerini_oku()` ve tarayıcıya yapıştırılan betikte de kullanılıyor.

### Açık 6 — CORS `*` + Host denetimi yok

Sunucu herkese `Access-Control-Allow-Origin: *` veriyordu. Yani ziyaret ettiğiniz
**herhangi bir web sayfası** `http://127.0.0.1:47711/sayfa`'yı `fetch` ile okuyup
tek kullanımlık anahtarı öğrenebiliyor, sonra `/aktar`'a çerez yazabiliyordu.
`Host` başlığı denetlenmediği için **DNS rebinding** de mümkündü.

Kapatıldı: CORS artık yalnız `https://arena.ai` (ve alt alanları) ile kendi
sayfamıza veriliyor; yabancı `Origin` ön kontrolü **403**. `Host` başlığı
`127.0.0.1:<port>` / `localhost:<port>` / `[::1]:<port>` olmalı, değilse 403.

### Açık 7 — anahtar 32 bit ve karşılaştırma zamanlamaya açık

`randomBytes(4)` = 8 onaltılık hane = **32 bit**. Yerel bir saldırgan saniyede
milyonlarca deneme yapabilir. Ayrıca `g.anahtar !== AKTARMA_ANAHTARI` erken
çıkıyor → zamanlama sızıntısı.

Kapatıldı: `randomBytes(32)` (**256 bit**) + `anahtar_gecerli_mi()` sabit zamanlı
karşılaştırma.

### Yeni test: `testler/cerez-test.js` — 59 ölçüm

Bu test kodu **okumaz**, fonksiyonları ayıklayıp **çalıştırır** ve gerçek bir HTTP
sunucusunu **gerçek isteklerle** döver:

| Bölüm | Ne ölçülüyor |
|---|---|
| 1) alan adı | 9 kabul + 13 ret (`clerk.saldirgan.net`, `clerk.com.evil.io`, `arena.aix`, `a b.com`, `-arena.ai`…) |
| 2) anahtar | 256 bit, 8 hane red, sabit zamanlı döngü |
| 3) sunucu | **gerçek HTTP**: yabancı Origin CORS almıyor, yabancı ön kontrol 403, yabancı Host 403, yanlış anahtar 403 ve **hiç çerez yazılmıyor**, karışık gönderimde yalnız 2 çerez kabul |
| 4) bağlantı | filtre/anahtar/Host **gerçek işleyiciye bağlı mı** |

### Bozma testi artık KALICI: `testler/bozma-test.sh`

Her turda elle bozma yapmak sürdürülemezdi ve iki turda bir bozma kaçtı.
Artık `hepsi.sh` içinde otomatik: 6 açık eklenir, yakalanmayan olursa test **başarısız** olur.

| Bozma | Yakalanan kontrol |
|---|---|
| alan adı süzgeci `includes`'a çevrildi | 7 |
| anahtar 4 bayta düşürüldü | 2 |
| sabit zamanlı karşılaştırma kaldırıldı | 2 |
| CORS yeniden `*` | 1 |
| Host denetimi kaldırıldı | 2 |
| **sunucuda alan adı süzgeci kaldırıldı** | 3 |

Son satır ilk turda **kaçtı** ve gerçek bir test körlüğüydü: filtre fonksiyonu
yerinde duruyordu, test onu çağırıp doğru sonuç alıyordu — ama sunucu onu
**kullanmayı bırakmıştı**. Test kopya bir sunucu kurduğu için fark görünmüyordu.
Düzeltme: test artık **gerçek işleyicinin gövdesini** de denetliyor (süzgeç
`cookies.set`'ten **önce** çağrılıyor mu).

`--selftest`'e 9 çerez kontrolü eklendi.

Testlerin tamamı (`./testler/hepsi.sh`): **207 ölçüm** + 6 bozma, hepsi geçiyor.

---

## Sürüm 3.44 — "pencere açılmıyor" hatası hâlâ duruyordu (3 açık)

v3.43'e kadar kullanıcının bir kez bildirdiği **"pencere açılmıyor"** hatası yalnızca
**ana pencerede** düzeltilmişti. Kodun geri kalanında aynı hata duruyordu.

### Açık 8 — alt pencere ve yardım penceresi çıplak `ready-to-show` bekliyordu

```
show: false  +  pencere.once('ready-to-show', () => pencere.show())
```

Sayfa yavaş yüklendiğinde (Cloudflare doğrulaması, ağ sorunu) `ready-to-show`
**hiç gelmez** → pencere hiç açılmaz. Ana pencerede 1.5 sn'lik emniyet kemeri
vardı; alt pencerede, giriş penceresinde ve yardım penceresinde **yoktu**.

Kapatıldı: `gorunurluk_emniyeti_kur()` tek kaynak — olay gelirse hemen, gelmezse
**en geç 1500 ms** içinde gösterir; yükleme hata verirse de gösterir.
Dört pencere de buradan geçiyor.

### Açık 9 — güvenlik kancaları `app.whenReady()` İÇİNDE kayıtlıydı

`web-contents-created` (webview engeli), `render-process-gone` (çökme kurtarma),
`certificate-error` ve `child-process-gone` — hepsi `app.whenReady().then(...)`
gövdesinin içindeydi. Electron bu olayları daha erken yayabilir; o anda kayıt
yoksa güvenlik kancası **sessizce devre dışı** kalır. Ayrıca renderer,
`whenReady`'den önce çökerse kurtarma hiç çalışmaz.

Kapatıldı: dört kanca da **modül yüklenirken** kaydediliyor. Kullanıcıya görünen
işi yapan kısım (pencere gösterme, sağ tık bağlama) hazır olana kadar
`KANCA_KUYRUGU`'na alınıyor, `whenReady` gelince boşaltılıyor. Kuyruk patlayan
bir kancada durmuyor ve sınırsız büyümüyor (100 girdi / 5 dk sınırı).

### Test kendi boşluğunu gösterdi — üç kez

1. **`app.whenReady(` dilimi tamamen boştu.** Test `app.whenReady(` sonrası ilk
   `(` işaretini alıyordu; o, çağrının kendi parantezi → hemen kapanıyor.
   8 "gövdenin" 8'i de yalnızca `app.whenReady()` metniydi. Yani **B bölümündeki
   kapsam iddialarının hepsi boştu**. `.then(` içi alınacak şekilde düzeltildi.
2. **Bu düzeltme gerçek açığı ortaya çıkardı:** `certificate-error` ve
   `child-process-gone` hâlâ `whenReady` içindeydi. İkisi de taşındı.
3. **Bozma kaçtı:** test yalnız **ilk** `app.whenReady(` eşleşmesine bakıyordu;
   bozma ikinci bir sarmalayıcı `whenReady` eklediğinde görünmüyordu. Artık
   **hepsi** çıkarılıyor ve iç içe olup olmadıkları da ölçülüyor.

### Yeni test: `testler/pencere-test.js` — 31 ölçüm

| Bölüm | Ne ölçülüyor |
|---|---|
| A) görünürlük | her `show:false` penceresi emniyet kemerine bağlı mı; çıplak `ready-to-show` kalmadı mı; zaman aşımı 1500 ms; yükleme hatasında da gösteriyor mu |
| B) kanca zamanlaması | **tüm** `whenReady().then` gövdeleri; kritik kancalar içeride mi; kuyruk **çalıştırılarak** denenir (ertelenir, boşaltınca çalışır, patlayan kanca sonrakini engellemez) |
| C) çökme kurtarma | `loadURL(URL_HEDEF)`, pencereyi görünür yapma, kuyruğa alma |

### Bozma testi 6 → 12

| Bozma | Yakalanan |
|---|---|
| alt pencerede emniyet kemeri kaldırıldı | 2 |
| yardım penceresinde emniyet kemeri kaldırıldı | 2 |
| `setTimeout` emniyet kemerinden kaldırıldı | 1 |
| web-contents-created geri `whenReady` içine | 3 |
| kuyruk boşaltılmıyor | 1 |
| kuyruk patlayan kancada duruyor | 1 |

`--selftest`'e 9 pencere/kanca kontrolü eklendi (kanca `listenerCount` ile
gerçekten kayıtlı mı, ana pencere gerçekten görünür mü).

Testlerin tamamı (`./testler/hepsi.sh`): **238 ölçüm** + 12 bozma, hepsi geçiyor.

---

## Sürüm 3.45 — oturum her çıkışta kaybolabiliyordu (gerçek hata)

Bellek/sızıntı adayıyla başladım; **iddiam çürüdü** — `alt_pencereler` doğru
temizleniyor, kota kontrolü zaman damgalarını zaten süzüyor. Yazmadım. Ama
kodu okurken daha kötüsünü buldum.

### Açık 10 — `flushStore()` await edilmiyor, çerezler diske yazılmıyor

```js
app.on('before-quit', () => {
  try { session.defaultSession.cookies.flushStore(); } catch { }
});
```

`flushStore()` bir **Promise** döndürür. `try/catch` onu yakalamaz (reddi
yakalar, çözülmesini beklemez). `app.quit()` hemen devam eder, **süreç yazma
tamamlanmadan ölür**.

Node ile ölçtüm — bu varsayım değil:

```
node -e 'const f=()=>new Promise(r=>setTimeout(()=>console.log("YAZILDI"),300));
         try{f()}catch{}; process.exit(0);'
→ (YAZILDI görünmedi: süreç yazmadan öldü)
```

Sonuç: `--cerez-aktar` ile alınan oturum çerezleri ve Google girişi bir sonraki
açılışta **kaybolabilir**. Kullanıcının "her seferinde yeniden giriş" şikâyetiyle
birebir uyuşan bir hata.

Kapatıldı: çıkış **erteleniyor**.

```
before-quit → preventDefault
            → cookies.flushStore() await
            → app.quit() (tek seferlik bayrak)
            → 1.5 sn tavan: yazma takılırsa uygulama yine kapanır
```

### Açık 11 — çekmece menüsünden çıkış yazmayı hiç beklemiyordu

`cikis()` doğrudan `app.quit()` çağırıyordu; çekmece hemen yok ediliyordu.
Artık önce çerezler yazılır, **sonra** çekmece kaldırılıp çıkılır (en fazla 1.5 sn).

### Yeni test: `testler/cikis-test.js` — 28 ölçüm

Bu test yapıyı değil **sıralamayı** ölçer: çıkış mantığını ayıklayıp sahte
`app`/`session` ile çalıştırır.

| Ölçüm | Nasıl |
|---|---|
| yazma bitmeden çıkılmıyor | sahte `flushStore` 120 ms sürer → 40 ms'de `quit` **çağrılmamış** olmalı |
| yazma bitince çıkılıyor | 200 ms sonra `quit` çağrılmış |
| ikinci `before-quit` ertelemiyor | sonsuz döngü yok |
| **yazma takılırsa** kilitlenmiyor | `flushStore` hiç bitmez → 1.7 sn sonra çıkış zorlanır |
| menüden çıkış sırası | `yaz` → `quit` sırası doğrulanır |

### Bozma testi 12 → 17 — ve sayı yalanı

Beş yeni bozma eklerken **metin değiştirme sessizce tutmadı**: dosyada 12 bozma
vardı, rapor ise "17/17" yazıyordu. Sayı elle yazılmıştı.

Düzeltildi: sayı artık **gerçekten çalışan bozma sayısından** hesaplanıyor
(`$denendi`). Sabit sayı yazmak, testin kendi kendini denetlemesini engelliyor.

Yeni bozmalar: `flushStore` await edilmiyor (3), erteleme kaldırıldı (3),
zaman aşımı kaldırıldı (2), menüden çıkış beklemiyor (4), tek seferlik bayrak
kaldırıldı (1).

`--selftest`'e 5 çıkış kontrolü eklendi — biri **gerçekten** `cikista_cerezleri_yaz()`
çağırıp Promise döndüğünü doğruluyor.

Testlerin tamamı (`./testler/hepsi.sh`): **266 ölçüm** + 17 bozma, hepsi geçiyor.

---

## Sürüm 3.46 — selftest kendini denetlemiyordu

`--selftest` 136 kontrol koşuyor ve sizin tek "hepsi geçti mi?" cevabınız o.
Ama **selftest'i denetleyen hiçbir şey yoktu**.

### Açık 12 — eksik ölçüm görünmüyordu

Selftest sonucu yalnız "kaç kontrol geçti" diyordu:

```
SONUC: BASARILI (117/117)
```

Bir bölüm herhangi bir nedenle **hiç çalışmasa** (koşul, erken çıkış, sessiz
istisna), çıktı yine `BASARILI (117/117)` olurdu. Kullanıcı 136 kontrol
beklerken 40'ı koşsa bile "her şey yolunda" görürdü.

Kapatıldı: `SELFTEST_EN_AZ_KONTROL = 136` — bu sayının altına düşerse
**BAŞARISIZ**. Sayı, koddaki gerçek `kontrol()` çağrı sayısından türetildi ve
test onu her turda yeniden doğruluyor.

### Açık 13 — üç kontrol sadece `typeof` bakıyordu

| Kontrol | Öncesi | Sonrası |
|---|---|---|
| tarayıcı çerez okuma | `typeof fn === 'function'` | **çağırıp dizi döndüğünü** doğrular |
| sağ tık işleyici | `typeof fn === 'function'` | sahte `webContents`'e bağlayıp **kanca kurulduğunu** doğrular |
| çıkış yazımı | `typeof fn === 'function'` | çağırıp **Promise döndüğünü** doğrular |

### Açık 14 — aynı adda iki kontrol

`ana pencere görünür` **iki kez** ve ikisi de ana yolda ölçülüyordu. Rapor,
ikinci sonucun birincinin üzerine yazılmasına izin veriyordu. Kopya kaldırıldı.

`if/else` yedeği olan 8 ad (ör. `giriş penceresi görünür` → pencere açılamazsa
`false`) **meşru**: aynı anda yalnız biri çalışır. Test artık bu ikisini ayırt
ediyor — ana yolda tekrar **yasak**, yedekte **serbest**.

### Yeni test: `testler/selftest-test.js` — 24 ölçüm

Selftest'in **kaynağını ayrıştırır**, 136 `kontrol()` çağrısını tek tek çıkarır
ve şunları ölçer:

- gerçek kontrol sayısı beyan edilen en-az sayının altına düşemez
- beyan sayısı gerçek sayıya yakın olmalı (aşırı düşük beyan = koruma yok)
- ana yolda tekrar eden ad yok
- ana yolda sabit (`true`/`false`) ifade yok
- sadece `typeof ... === 'function'` olan kontrol yok
- sonuç `app.exit` ile doğru kod dönüyor; istisna → `BASARISIZ`

### Test yazarken kendi hatası: 137 yerine 4

`kontrol(` araması `const kontrol = (ad, kosul) => ...` **tanım satırını** da
yakalıyordu; `indexOf` döngüsü orada kilitlenip 4 çağrı buluyordu. `indexOf`
döngüsü izolasyonda da 4 verdi — sebebini bulamadım, bu yüzden **regex ile tüm
konumları toplayıp her birini ayrı ayrıştıran** bir yönteme geçtim. Artık 136.

### Bozma testi 17 → 21

| Bozma | Yakalanan |
|---|---|
| selftest'ten bir kontrol sessizce silindi | 2 |
| eksik ölçüm görmezden gelindi | 1 |
| zayıf `typeof` kontrolü geri eklendi | 1 |
| ana yolda tekrar eden ad | 2 |

Testlerin tamamı (`./testler/hepsi.sh`): **290 ölçüm** + 21 bozma, hepsi geçiyor.

---

## Sürüm 3.47 — v3.46 kendi eşiğiyle geçerli derlemeyi düşürdü

v3.46'da eklediğim koruma **çalıştı** — ama eşiği yanlış hesapladığım için
sizin makinenizde geçerli bir derlemeyi başarısız saydı:

```
[selftest] EKSİK ÖLÇÜM: 128 kontrol koştu, en az 136 bekleniyordu
SONUC: BASARISIZ (128/128, BEKLENEN EN AZ 136)
```

Hata bende: **kodda kaç `kontrol()` çağrısı var** ile **çalışma anında kaç tane
koşar** aynı şey değil.

### Kök neden — `if/else` yedekleri

```js
if (giris_penceresi) { kontrol('giriş penceresi görünür', ...gerçek ölçüm...); }
else                 { kontrol('giriş penceresi görünür', false); }
```

Bu desen **8 yerde** var (pencere açılamazsa "ölçülemedi = başarısız" dalsın diye).
Kodda 135 çağrı var, çalışma anında her çiftten yalnız biri koşar → **127**.

v3.46'da tek sabit (`SELFTEST_EN_AZ_KONTROL = 136`) vardı ve o statik sayıydı.
128 koşunca 136'nın altında kaldı ve derleme düştü.

### Düzeltme — iki ayrı sayı

```js
const SELFTEST_KODDAKI_KONTROL = 135;   // kaynakta kaç çağrı var
const SELFTEST_EN_AZ_KONTROL   = 127;   // çalışma anında kaç tane koşar
```

Rapor artık ikisini de açıklıyor; eksik ölçüm olduğunda kaç tanesinin yedek
olduğunu yazıyor. Koruma **zayıflamadı**: bir bölüm tamamen atlasa (10 kontrol)
127'nin altına düşer ve yakalanır.

### v3.46'da yaptığım ikinci hata

Eski `typeof` kontrolünü davranışsala çevirirken **yenisini ekledim ama eskisini
silmedim**. İki kontrol de ana yoldaydı:

| Satır | Kontrol |
|---|---|
| 2821 | `çıkış: yazma çağrısı await edilebilir söz döndürüyor` |
| 2831 | `çıkış: yazma çağrısı await edilebilir **bir** söz döndürüyor` |

İsimler tek kelime farklıydı, "tam tekrar" denetimi kaçırdı. Kopya silindi.
`selftest-test` artık **yakın-tekrar** adları da raporluyor (varyansı normalize
edip sayar).

### `selftest-test` 24 → 30 ölçüm

Artık iki sabiti **birbirinden türeterek** doğruluyor:

- `SELFTEST_KODDAKI_KONTROL` = kaynakta sayılan çağrı sayısı (**tam eşitlik**)
- `SELFTEST_EN_AZ_KONTROL` = kodda − if/else yedekleri (**tam eşitlik**)
- çalışma anı sınırı, gerçek koşu sayısını **aşmıyor** (yanlış alarm yok)
- sınır 100'ün altına inmiyor (koruma gerçekten koruyor)

### Bozma testi 21 → 24

| Bozma | Yakalanan |
|---|---|
| eşik statik sayıya ayarlandı (**sizin yaşadığınız hatanın aynısı**) | 2 |
| eşik 10'a düşürüldü (koruma kalktı) | 2 |
| ana yolda kopya kontrol geri eklendi | 4 |

Testlerin tamamı: **296 ölçüm** + 24 bozma, hepsi geçiyor.

**Özür:** v3.46'yı size vermeden önce kendi makinemde `--selftest`'i Xvfb ile
koşmalıydım. `hepsi.sh` statik analiz yapıyor, gerçek Electron koşusunu değil —
bu boşluğu bu turda kapattım: eşik artık iki sayıdan türetiliyor ve çalışma anı
sayısı aşılmıyor.

---

## Sürüm 3.48 — ilk kez GERÇEK Electron koşusu

v3.46'da yanlış eşik koydum çünkü **hiçbir testim gerçek Electron'u çalıştırmıyordu**.
Hepsi kaynağı ayrıştırıyordu. Bunu kapattım.

### Bu ortamda Electron'u çalıştırmak (root yok)

| Adım | Nasıl |
|---|---|
| Electron indirme | npm postinstall sessizce atlıyor → `.deb` gibi elle indirildi |
| 12 eksik kütüphane | `Packages.xz` ayrıştırıldı, `.deb`'ler **root olmadan** `dpkg-deb -x` ile açıldı |
| Xvfb | aynı yöntem. İlk denemede `xkbcomp` sabit `/usr/bin` yolundan çağrılıyordu |
| çözüm | `proot` (statik binary) ile kendi root'umda root oldum, `xkbcomp` görünür oldu |
| son eksik | `libxkbfile1` → eklendi, **Xvfb açıldı** |

### Sonuç — gerçek koşu

```
[selftest] OK   hedef adres GERÇEKTEN yüklendi (sayfa içeriği var), hata sayfası DEĞİL
SONUC: BASARILI (127/127)
```

**127** — v3.47'de beyan ettiğim sınırın tam olarak aynısı. Eşik ölçümle doğrulandı.

### Bozma kanıtı (gerçek koşuda)

`webview kancası` kontrolüne kasıtlı `false` kondu:

```
[selftest] HATA webview kancası: kayıtlı (modül seviyesi)
SONUC: BASARISIZ (126/127)
```

Gerçek Electron bunu yakaladı. Kod geri yüklenince yine `BASARILI (127/127)`.

### Yeni test: `testler/gercek-selftest.sh` — `hepsi.sh` içinde

- `electron` veya `Xvfb` yoksa **ATLANIR** (başarısız sayılmaz, uyarır)
- düzgün kodun `BASARILI` olduğunu doğrular
- **koşan kontrol sayısı ≥ beyan edilen sınır** (v3.46 hatası bir daha geçemez)
- koda bozma ekler, `BASARISIZ` olduğunu doğrular, geri yükler

Test yazarken kendi hatası çıktı: `kos()` fonksiyonu **baştaki kopyayı** koşuyordu,
bozma `app/main.js`'e uygulanıyordu → test "bozma yakalanmadı" dedi. Yalan bir
kırmızıydı. Artık her koşuda güncel dosya kopyalanıyor.

### v3.48 durumu

`./testler/hepsi.sh` → **13 statik test + 24 bozma + 1 gerçek Electron koşusu**, hepsi geçiyor.

Not: `hepsi.sh` artık depo kökünden çalışıyor (`testler/$t.js`), böylece
`gercek-selftest.sh` de aynı yerden çağrılabiliyor.

---

## v3.54 — `SURUM: unbound variable` (kullanıcı makinesinde ölçüldü)

Kullanıcının v3.53 koşusunda Docker imajı **12/12** derlendi, uygulama dosyaları
kopyalandı, `.desktop` adımı geçti; sonra paketleme **3. adımda** düştü:

```
/app/src/paketle.sh: line 303: SURUM: unbound variable
```

### Kök neden

`paketle.sh` satır 328 sürüm ve güncelleme anahtarını okuyordu:

```sh
echo "$SURUM" > ...
printf '%s' "$GUNCELLEME_GENEL_ANAHTAR" > ...
```

Ama ana betikteki `docker run` **yalnız** `HOST_UID`, `HOST_GID`, `APP_URL`
geçiriyordu. `SURUM` ve `GUNCELLEME_GENEL_ANAHTAR` konteynerde **tanımsızdı**;
`paketle.sh` `set -euo pipefail` ile koştuğu için `set -u` bunları yakaladı.

Bu, **v3.51'deki `APP_URL: unbound variable` hatasının birebir tekrarıdır**.
İki liste (ana betik ↔ `paketle.sh`) ayrı yerlerde tutuluyor ve biri
güncellenirken diğeri unutuluyor.

### Düzeltme

`docker run` bloğuna iki değişken eklendi:

```sh
-e "SURUM=$SURUM" \
-e "GUNCELLEME_GENEL_ANAHTAR=$GUNCELLEME_GENEL_ANAHTAR" \
```

Artık geçirilen beş değişken: `HOST_UID`, `HOST_GID`, `APP_URL`, `SURUM`,
`GUNCELLEME_GENEL_ANAHTAR`.

### Aynı sınıf hatanın bir daha kaçmaması için iki yeni test

#### 1. `testler/env-test.js` — statik denetim (**9/9**)

`paketle.sh` gövdesini okur, içinde kullandığı **18 değişkenin** hepsini çıkarır
ve her biri için şunu arar: *tanımlı mı*, *`docker run -e` ile geçirilmiş mi*,
*`${VAR:-x}` gibi varsayılanı var mı*. Üçünden hiçbiri yoksa kırmızı.

**Negatif kontrol (ölçüldü, kör test değil):**

| Yapılan | Sonuç |
|---|---|
| düzgün betik | **9/9 geçti** |
| `-e "SURUM=…"` satırı silindi | **2 HATA** |
| ayrıca `-e "GUNCELLEME…"` silindi | **3 HATA** |
| geri yüklendi | **9/9 geçti** |

#### 2. `testler/paketle-kosu-test.js` — gerçek koşu (**15/15**)

Statik denetim yetmiyor: v3.51 ve v3.53'te testler yeşildi çünkü **betik hiç
koşturulmuyordu**. Bu test `paketle.sh`'yi Docker'sız, geçici bir köke çevirip
**gerçekten çalıştırır** ve şunları ölçer:

- 1) kopyalama, 2) `.desktop`, 3) AppRun adımları gerçekten koştu mu
- AppRun içine `ARENA_URL` yazıldı mı
- 4) sürüm/anahtar yer tutucu değişimi **ulaşıldı** mı
- `package.json` sürümü yer tutucudan kurtuldu mu (ve doğru değer mi)
- `main.js` içine **gerçek minisign anahtarı** gömüldü mü, sözdizimi geçerli mi
- **negatif kontrol:** `SURUM` verilmezse betik gerçekten `unbound variable` ile patlıyor mu

**Bu test yazılırken kendi hatası çıktı ve düzeltildi.** Yol çevirimi önce
`.split('/app/').join(KUKLA + '/')` ile yapılıyordu; bu, `paketle.sh` içindeki
**meşru** `resources/app/` yolunu da yakalayıp `resources/tmp/…/kukla/` haline
getiriyordu → `cp: target '…/resources/…' is not a directory`. Doğrusu: uzun
önekler (`/app/appdir`, `/app/out`, `/app/src`, `/app/logs`) önce çevrilir, genel
`/app/` ise **yalnızca yol başında** (tırnak, boşluk, `=`, `:`, `(` sonrası)
eşleşir. Böylece `resources/app/` korunur.

### v3.54 durumu

`./testler/hepsi.sh` artık **`env-test` ve `paketle-kosu-test`** dahil koşuyor.

---

## v3.55 — 4. adım her derlemeyi düşürüyordu (`main.js kaynakla ayni degil`)

v3.54'ün `SURUM` düzeltmesi çalıştı: sürüm ve anahtar konteynere ulaştı
(`surum = 1.0.0, guncelleme anahtari = RWS61huWEXZD...`), 1–3. adımlar geçti.
Sonra 4. adım düştü:

```
== 4) Paket butunlugu
   varsayilan uygulama kaldirildi
HATA: kopyalanan main.js kaynakla ayni degil
```

### Kök neden (ölçüldü — **v3.53'ten beri her derleme düşerdi**)

```sh
# v3.54 ve öncesi, 4. adım:
test "$(md5sum "$ELDIR/resources/app/main.js" | cut -d' ' -f1)" \
   = "$(md5sum /app/src/main.js | cut -d' ' -f1)"
```

Karşılaştırılan iki dosya **en baştan farklı**:

| Yol | Nedir |
|---|---|
| `/app/src/main.js` | `$BUILD_CTX` — heredoc'tan yazılan **HAM** main.js, içinde `__ARENA_PUBKEY__` |
| `$ELDIR/resources/app/main.js` | `app/main.js` kopyası — **anahtar GÖMÜLÜ** |

Üstelik **3. adım** `__ARENA_PUBKEY__` yer tutucusunu gerçek anahtarla dolduruyor.
Yani 4. adımda yapılan karşılaştırma **hiçbir koşulda** eşit olamaz. v3.53 ve
v3.54, 4. adıma kadar gelemediği için (önce `SURUM`, sonra bu) hata sırayla
ortaya çıktı.

### Düzeltme

1. **Karşılaştırma 1. adıma taşındı** — kopyalamadan hemen sonra, yer tutucu
   doldurulmadan **önce**. Artık anlamlı: "kopya bozulmadan geldi mi".
2. **4. adımda** yerine şu ölçüm var: paketlenen dosyada **doldurulmamış**
   `__ARENA_PUBKEY__` kalmadı mı. Bu, asıl korumak istediğimiz şey.
3. Konteynere giren uygulama kaynağı artık açık bir değişken:
   `APP_KAYNAK="${ARENA_KAYNAK_APP:-$BUILD_CTX}"` — `docker build` ve
   `-v …:/app/src:ro` bu değişkeni kullanıyor. (Ölçüldü: `docker build` bağlamı
   `$BUILD_CTX`, `docker run` bağlamı `$BUILD_CTX`; imaja giren main.js depodaki
   `app/main.js`.) Varsayılan davranış değişmedi.

### Test bu kez gerçekten kırmızıya döndü — ve iki kör nokta bulundu

`paketle-kosu-test` bu hatayı **hiç yakalamıyordu** (yeşildi). İki nedeni vardı:

**Kör nokta 1:** Test, `/app/src`'e `app/main.js`'i (anahtar gömülü) koyuyordu.
Kullanıcının makinesinde ise oraya **ham heredoc** gidiyor. Yanlış düzenek →
gerçek hata üretilemiyor. Düzeltildi: düzenek artık ham heredoc'u koyuyor.

**Kör nokta 2:** `app/main.js` (depodaki artifact) ile ham heredoc'un **birebir**
ilişkisi ölçülmüyordu. Yeni kontrol:

```
✔ app/main.js = ham heredoc + gömülü anahtar (artifact senkron)
```

### Negatif kontrol (kör test olmadığının kanıtı)

| Düzenek | Sonuç |
|---|---|
| v3.55 kodu | **19/19 geçti** |
| 4. adıma eski md5 karşılaştırması geri kondu | **2 HATA** — `HATA: kopyalanan main.js kaynakla ayni degil` |
| geri yüklendi | **19/19 geçti** |

### v3.55 durumu

`./testler/hepsi.sh` → **26 adım, hepsi geçti** (`paketle-kosu-test` 19/19).

Kapsam notu: 6. adım (xvfb + `AppRun --selftest`) ve sonrası bu geliştirme
ortamında koşulamaz (xvfb ve gerçek Electron ikilisi yok). Test bunu sessizce
yutmuyor, **açıkça raporluyor**; ölçtüğü şey 1–5. adımlar.

---

## v3.56 — selftest `EKSİK ÖLÇÜM: 136 < 151` (minisign yok → 15 kontrol atlanıyordu)

v3.55 ile 1–5. adımlar geçti. 6. adımda (`xvfb` + `AppRun --selftest`) şu çıktı:

```
[selftest] EKSİK ÖLÇÜM: 136 kontrol koştu, en az 151 bekleniyordu (kodda 160 çağrı var; 9 tanesi if/else yedeği)
SONUC: BASARISIZ (136/136, BEKLENEN EN AZ 151)
```

Dikkat: **koşan kontrollerin hepsi OK** (136/136). Sorun başarısız kontrol değil,
**hiç koşmayan** kontroller.

### Kök neden (ölçüldü)

```js
let minisignVar = false;
try { execFileSync('minisign', ['-v'], …); minisignVar = true; } catch { }
…
if (minisignVar) {   // ← konteynerde minisign YOK → 15 kontrol HİÇ koşmuyor
```

Bu 15 kontrol güncelleme imza akışını ölçüyordu: gerçek manifest/paket imzası
doğrulama, bozuk paket reddi, yanlış anahtar reddi, imzalı yorum oynaması,
`paket_hazirla` uçtan uca, sha256 uyuşmazlığı, sürüm uyuşmazlığı, atomik
yerleştirme, `.bak` yedeği, izin 0755, `.part` temizliği.

Bunlar zaten **tamamen saf Node koduyla** doğrulanıyor (`minisign_dogrula`).
Eksik olan tek şey **imza üretmekti** — ve o da yalnız `minisign -S` ile
yapılabiliyordu. Yani "araç yok" diye ölçüm tümden atlanıyordu.

### Düzeltme

`minisign` ikilisine bağımlılık **kaldırıldı**. Yerine **sabit (deterministik)
test imza seti** uygulamaya gömüldü:

| Öğe | Değer |
|---|---|
| anahtar | minisign biçiminde ed25519 genel anahtar (56 karakter) |
| paket | 4096 bayt `0x22`, sha256 `c1f4f9b7…40f0` |
| imzalar | `surum:1.0.1` yorumuyla imzalanmış paket + manifest |

Dört yol da ölçüldü ve doğru davranıyor:

```
doğru anahtar        → geçerli (yorum: surum:1.0.1)
bozuk paket          → içerik imzası GEÇERSİZ
yanlış anahtar       → anahtar kimliği uyuşmuyor
imzalı yorum oynaması → genel imza GEÇERSİZ
```

Artık bu kontroller **her makinede** koşuyor; `minisign` kurulu olsun olmasın.
`minisign` yalnız **imzalama** (yayın) için gerekli — kullanıcı makinesinde
gerekmiyor.

### Beyan edilen sayılar artık gerçekle birebir

| Beyan | Değer | Nasıl |
|---|---|---|
| `SELFTEST_KODDAKI_KONTROL` | **161** | statik çağrı sayısı |
| `SELFTEST_EN_AZ_KONTROL` | **152** | gerçek koşuda ölçülen (161 − 9 if/else yedeği) |

`selftest-test` bu ikisinin tutarlılığını denetliyor; ikisi de ölçümle uyuşuyor.

### Yeni test: `gercek-selftest.sh` → 8/8 (önce 4/4)

Kullanıcının konteynerinde **minisign yok**. Bu yüzden test artık bu durumu
birebir taklit eden bir koşu daha yapıyor:

```
  --- 2b) minisign YOK (kullanıcının konteyneri) ---
  ✔ minisign YOKKEN de BAŞARILI
  ✔ minisign YOKKEN koşan kontrol (152) ≥ sınır (152)
  ✔ minisign YOKKEN eksik ölçüm uyarısı YOK
  ✔ minisign YOKKEN imza doğrulama kontrolleri KOŞTU
```

Düzenek: `PATH` başına **her zaman başarısız olan sahte bir `minisign`** konur.

İlk denemede `PATH`'i tümden kısıtladım — **Electron hiç başlamadı** ve test
yanlış yere kırmızı verdi. Doğrusu gölgeleme (shadowing).

### Negatif kontrol — v3.55 davranışı geri konunca

| Düzenek | Sonuç |
|---|---|
| v3.56 kodu | **8/8 geçti** |
| `if (minisignVar)` dalı geri kondu | **4 HATA** — `SONUC: BASARISIZ (136/136, BEKLENEN EN AZ 150)` |
| geri yüklendi | **8/8 geçti** |

Kullanıcının gördüğü hata **sayısı sayısına** yeniden üretildi.

### v3.56 durumu

`./testler/hepsi.sh` → **26 adım, hepsi geçti** (`gercek-selftest` 8/8,
`selftest 152/152`).

---

## v3.57 — günlükte iki bayat sayı (derleme artık uçtan uca geçiyor)

v3.56 kullanıcı makinesinde **10/10 adım geçti**: 152 kontrol, 109M AppImage,
`sha256 7e8e4e10…`, çıktı `output/ArenaAI-x86_64.AppImage`.

Ama günlükte iki sayı birbirini tutmuyordu. İkisi de **yanlış bilgi** veriyordu.

### 1. Banner yanlış bayt sayısı söylüyordu

```
==> arena-ai-appimage.sh sürüm 3.56 — gömülü main.js: 203743 bayt
...
-rw-r--r-- 1 root root 203743 Nov 20 17:06 main.js      ← konteynerde 203743
```

Ama paketlenen gerçek dosya **203782** bayttı. Neden: banner `sed` ile **ham
heredoc'u** sayıyordu; oysa paketleme `__ARENA_PUBKEY__` yer tutucusunu
(16 bayt) gerçek anahtarla (56 bayt) değiştiriyor → **+40 bayt**.

Düzeltme: banner artık `MAINJS_HAM - 1 - 16 + ${#GUNCELLEME_GENEL_ANAHTAR}`
hesaplıyor. Ölçüldü: banner **203782**, `app/main.js` **203782** — birebir.

### 2. `--appimage-info` selftest sayıları çok eskiydi

```
  selftest   : kodda 135 kontrol; calisma aninda en az 127 kosmali
```

Gerçek değerler **161 / 152**. Bu metin elle yazılmış bir sabitti ve v3.46'dan
beri güncellenmemişti. Düzeltme: değerler artık `main.js` beyanlarından
**okunuyor** — bir daha bayatlayamaz.

### Yeni testler (paket-surum: 18 → 23)

| Kontrol | Ne ölçer |
|---|---|
| `banner gömülü main.js boyutunu söylüyor` | banner sayı içeriyor mu |
| `banner sayısı = gerçek paketlenen main.js boyutu` | ikisi birebir mi |
| `gerçek boyut = app/main.js boyutu` | artifact senkronu |
| `--appimage-info selftest sayıları SABİT YAZILMAMIŞ` | `135/127` gibi sabit metin yok |
| `--appimage-info ... main.js beyanlarından OKUNUYOR` | okuma kodu gerçekten var |

**Negatif kontrol (ikisi de ölçüldü):**

| Bozma | Sonuç |
|---|---|
| banner ham heredoc'u saysın | **1 HATA** (`banner=203742 gerçek=203782`) |
| bayat `135/127` metnini geri koy | **1 HATA** |
| geri yükle | **23/23** |

### v3.57 durumu

`./testler/hepsi.sh` → **26 adım, hepsi geçti**.

---

## v3.58 — `--tani-menu` hiçbir şey ölçmüyordu (ve 3 gerçek ölçüm hatası)

Kullanıcı makinesinde derleme uçtan uca geçti (v3.56). Sıra uygulamanın kendi
davranışını ölçmeye geldi. İlk koşulan `--tani-menu` **tamamen bozuktu**.

### 1. `--tani-menu` hiç pencere açmıyordu (gerçek hata)

```
  Arena AI — menü işlev ölçümü
  HATA: pencere yok
```

Neden: `pencere_olustur()` yalnızca son `else` dalında çağrılıyor; `TANI_MENU`
dalında hiç çağrılmıyordu. 6 saniye bekleyip "pencere yok" deyip çıkıyordu —
yani **menü hiç ölçülmemişti**. (Aynı hata `--tani-giris` ve `--tani-akis`
dallarında da var mı diye bakıldı: onlar kendi pencerelerini açıyor, sorun yok.)

Düzeltme: dala `Menu.setApplicationMenu(uygulama_menusu())` +
`kanca_kuyrugunu_bosalt()` + `pencere_olustur()` eklendi.

### 2. Ölçüm yöntemi 3 yerde yanlıştı

Pencere açıldıktan sonra **22 menü öğesinden 13'ü "hiçbir etki yok"** dedi.
Kod doğruydu — **ölçüm yanlıştı**:

| Yanlış ölçüm | Sonuç | Düzeltme |
|---|---|---|
| Yalnız 7 sayaç + URL + zoom izleniyordu | "Yeni pencere" etkisiz göründü (pencere sayısı izlenmiyordu) | izlere pencere sayısı, görünürlük, odak, başlık, menü etiketleri, günlük boyutu eklendi |
| Panonun **uzunluğu** ölçülüyordu | Kes ile Kopyala aynı metni yazar → uzunluk değişmez → "etkisiz" | panonun **içeriği** ölçülüyor |
| `document.body.innerText` | `textarea` **değeri** innerText'te görünmez → Kes/Yapıştır/Hepsi Seç etkisiz | alan değeri + seçim aralığı ayrıca ölçülüyor |

Ayrıca **ön koşullar** kurulmuyordu: Geri Al için yazı geçmişi, Önceki sayfa için
gerçek gezinme geçmişi (`pushState` Electron'un `navigationHistory`'sine
**girmez** — ölçüldü), Yakınlaştırmayı sıfırla için bozulmuş zoom.

Ve **"Yeni pencere" ölçümü en sona alındı**: yeni pencere açınca odak ve
`hedef_wc()` değişiyor, sonraki ölçümler yanlış pencereye gidiyordu.

### 3. `--appimage-info` başka yanlışlar da söylüyordu

| Satır | Yanlış | Doğru |
|---|---|---|
| `site` | sabit `https://arena.ai` | `${ARENA_URL:-…}` (başka adresle derlenince yalan söylüyordu) |
| `indirme` | `~/Indirilenler` | XDG `app.getPath('downloads')` — Türkçe'ye çevrilmiş olabilir |
| `site-adresi` | "eski uygulamanın adresi" diye bir şey yok | ARENA_URL / APP_URL açıklaması |

5 yeni test eklendi (`paket-surum` 23 → 36); ikisi negatif kontrolle kanıtlandı.

### 4. Dürüstlük: üç ayrı kategori

Ölçüm artık üç kategoriyi ayırıyor — "etkisiz" demek yerine doğrusunu söylüyor:

```
çalışan: 18 | etkisiz/hata: 0 | atlanan: 1 | ölçülemeyen: 0
ATLANAN (tasarım gereği): Güncelleme yok (sürüm 1.0.0) (durum bilgisi, enabled=false)
SONUÇ: TÜM MENÜ İŞLEVLERİ ÇALIŞIYOR
```

- **atlanan**: `enabled:false` durum bilgisi öğesi — tıklanınca bir şey yapmaması **doğru**
- **ölçülemeyen**: pano API'si olmayan ortamda Kopyala (bu ortamda `clipboard.readText()` boş nesne döndürüyor — Electron/headless kısıtı)

### Ölçülen sonuç (gerçek Electron, Xvfb)

**18/18 menü işlevi çalışıyor**, 1 tasarım gereği atlandı, 0 etkisiz.

`--tani-pencere` de koşuldu: **tek pencere korunuyor**
(`1) giriş penceresi açıldı — pencere sayısı: 1`, `2) popup isteğinden sonra: 1`).

### Kör test değil — bozma kanıtı

`Geri Al (yazı)` işleyicisi kasıtlı olarak etkisiz yapıldı:

```
✔ BOZMA YAKALANDI: ✘ Geri Al (yazı) — hiçbir etki yok
   çalışan: 17 | etkisiz/hata: 1
   SONUÇ: BAZI MENÜ ÖĞELERİ ETKİSİZ
```

Geri yüklenince yine 18/18.

### v3.58 durumu

`./testler/hepsi.sh` → **26 adım, hepsi geçti**.

---

## v3.59 — Dış inceleme raporundaki 6 iddia: hepsi doğruydu, hepsi düzeltildi

Bir dış inceleme raporu 6 sorun bildirdi. **Hiçbirine "muhtemelen yanlıştır" denmedi**;
altısı da önce ölçüldü, sonra düzeltildi, sonra düzeltme **bilerek bozularak** testin
kırmızı verdiği kanıtlandı.

### Neden bu bölüm önemli: iki iddia beklendiğinden farklı çıktı

Rapor "hafif" dediği yerde **ağır**, "ağır" dediği yerde **hafif** olabilir. Bu yüzden
sırayla ölçüldü:

| # | İddia | Ölçüm sonucu | Hüküm |
|---|---|---|---|
| 1 | `certificate-error`'da `preventDefault()` geri çağrısız | Üç davranış ayrı ayrı koşuldu (aşağıda) | **DOĞRU — ve raporun dediğinden farklı bir çözüm gerektiriyor** |
| 2 | `findInPage()` nesne değil sayı döndürür | `typeof = number`, değer `0`; `r.matches` → `undefined` | **DOĞRU — bul sayacı hep 0/0 gösteriyordu** |
| 3 | Manifest iki kez okunuyor (TOCTOU) | İmzalanan bayt ≠ kullanılan veri | **DOĞRU** |
| 4 | Chromium çerez kopyaları süpürülmüyor | Süpürme yalnız `~/.mozilla/firefox`'u tarıyordu | **DOĞRU — SIGKILL'de Chrome kopyası diskte kalıyordu** |
| 5 | `arena-disar-ac:` ana pencerede işleniyor | `guvenli_adres_mi` **vardı** (yalnız http/https); eksik olan tıklama denetimiydi | **KISMEN — rapor fazla ağır söylemiş**, ama sonuç yine gerçek bir açıktı |
| 6 | `google_red_mi` alt dize eşleşmesi | `https://saldirgan.net/accounts.google.com/rejected` → **RED sayılıyordu** | **DOĞRU ve raporun dediğinden KÖTÜ — alan adı çapası hiç yoktu** |

### 1) Sertifika hatası — üç davranış, tek tek ölçüldü

Kendinden imzalı sertifikalı gerçek HTTPS sunucusu + gerçek Electron 45.4.1 + Xvfb.
Her satır ayrı bir koşu:

```
preventDefault()      -> olaylar: certificate-error            SONUÇ: ASKIDA
                         (ne did-finish-load ne did-fail-load; 10 sn sonra bile)
hiçbir şey yapmamak   -> olaylar: certificate-error, did-finish-load
                         SONUÇ: SAYFA YÜKLENDİ  (güvensiz sertifika SESSİZCE kabul)
callback(false)       -> olaylar: certificate-error, did-fail-load(-202)
                         SONUÇ: düzgün hata → "Sayfa yüklenemedi" ekranı çıkar
```

Yani `preventDefault()` yüklemeyi **durdurmuyor**, **donduruyor**. Doğrusu
`callback(false)`. Not: bu olayın imzası **6 argümanlıdır**
`(olay, wc, adres, hata, sertifika, geriCagri)` — 5. argümanı callback sanmak
ilk denemede `cb is not a function` hatası verdi.

Ayrıca eski `guvenlik-test.js` içinde **yanlış davranışı kilitleyen** bir test vardı
(`'sertifika hatasında preventDefault var'`). O test ölçüme dayalı doğru davranışla
değiştirildi.

### 2) Bul sayacı

`findInPage()` bir **requestId sayısı** döndürür. Sayaç artık `found-in-page`
olayından geliyor. Gerçek ölçüm: 3 eşleşmeli bir sayfada olay
`{matches: 3, activeMatchOrdinal: 1}` verdi — daha önce arayüz hep `0/0` gösteriyordu.

### 3) Manifest tek okuma

`guncelleme_kaynagi_oku()` manifesti artık **bir kez** okuyor; imza doğrulaması ve
`JSON.parse` **aynı tamponu** kullanıyor.

### 4) Çerez kopyası süpürmesi

Açılışta artık Chrome, Chromium, Edge ve Brave profilleri de taranıyor
(`Cookies.arena-kopya`), Firefox (`cookies.sqlite.arena-kopya`) yanında.

### 5) `arena-disar-ac:` yalnız gerçek tıklamayla

İki işleyici var: yardım penceresi (zaten tıklamayla açılır) ve **ana pencere**.
Ana penceredeki işleyici artık `kullanici_girise_tikladi()` denetiminden geçiyor;
tıklama yoksa `sayac.hariciEngellendi++` ve günlüğe kayıt. Böylece arena.ai
sayfasındaki bir betik, bağlantıya tıklatmadan dış tarayıcı açtıramıyor.

### 6) `google_red_mi` — tam alan adı + yol öneki

| Adres | Eski | Yeni |
|---|---|---|
| `https://accounts.google.com/signin/rejected` | RED | RED ✔ |
| `https://saldirgan.net/accounts.google.com/rejected` | **RED (yanlış)** | değil ✔ |
| `https://accounts.google.com/v3/signin/challenge/rejected` | **RED (yanlış)** | değil ✔ |
| `...identifier?continue=...%2Frejected` | **RED (yanlış)** | değil ✔ |

Yanlış pozitifin gerçek zararı: masum bir Google giriş adresi sessizce engelleniyor
ve kullanıcı hiçbir şey göremiyordu.

### Kanıt: 6/6 negatif kontrol

`testler/denetim-duzeltme-test.js` (25 kontrol). Her düzeltme **bilerek geri alındı**
ve test kırmızı verdi:

```
KIRMIZI (doğru) | 1 certificate-error -> preventDefault geri | kırmızı=3
KIRMIZI (doğru) | 2 findInPage -> r.matches geri             | kırmızı=1
KIRMIZI (doğru) | 3 TOCTOU -> ikinci okuma geri              | kırmızı=2
KIRMIZI (doğru) | 4 çerez -> yalnız firefox                   | kırmızı=3
KIRMIZI (doğru) | 5 arena-disar-ac -> tıklama denetimi kaldır | kırmızı=2
KIRMIZI (doğru) | 6 google_red_mi -> alt dize geri            | kırmızı=3
```

### v3.59 durumu

```
./testler/hepsi.sh              -> 28 adım, TÜM TESTLER GEÇTİ, ÇIKIŞ=0
  guvenlik-test                 -> 46/46
  denetim-duzeltme-test         -> 25/25  (YENİ)
  paket-surum-test              -> 36/36
  çerez / tuzak / v350 / bozma  -> hepsi tam
--tani-menu                     -> 18 çalışan, 0 etkisiz, çıkış 0
--tani-pencere                  -> TEK PENCERE (doğru)
```

**Docker notu:** Bu ortamda Docker yok; gerçek AppImage derlemesi burada
koşturulamıyor. Testler Electron'u doğrudan (Xvfb + proot içinde) çalıştırır.

---

## v3.60 — v3.59 günlüğünde bulunan hata: `--appimage-info` BOŞ sayı basıyordu

v3.59 sizin makinenizde **sorunsuz derlendi** (AppImage üretildi, 152 kontrol geçti,
9 adım tamam). Ama günlükteki `--appimage-info` çıktısında bir satır bozuktu:

```
  selftest   : kodda  kontrol; calisma aninda en az  kosmali
                      ^^                                  ^^
```

**İki sayı boş.** Bu bir kozmetik hata değil, ölçüm hatası: kullanıcı "kaç kontrol var"
sorusunun cevabını okuyamıyor. Ayrıca `--appimage-info` bu projede tek doğrulama
aracı olduğu için boş sayı güveni sarsıyor.

### Kök neden: tırnaklı heredoc içinde `$DEGISKEN` genişlemez

AppRun şu satırla yazılıyor:

```sh
cat > "$APPDIR/AppRun" <<'APPRUN'      # <-- TIRNAKLI: hiçbir genişleme yok
```

v3.57'de "bayat sabit metin" (135/127) düzeltilirken yerine `$SELFTEST_KOD_SYN`
konmuş. Ama tırnaklı heredoc yüzünden bu, AppRun dosyasına **harfi harfine** yazılır;
AppRun çalışırken o değişken tanımlı olmadığı için metin **boş** basılır.

Üstelik atama AppRun yazıldıktan **sonra** yapılıyordu (sıra da yanlıştı).

### Düzeltme

1. Sayılar AppRun **yazılmadan önce** `main.js`'ten okunuyor (tek kaynak).
2. AppRun'a `__SELFTEST_KOD__` / `__SELFTEST_ESIK__` yer tutucuları yazılıyor
   (`__ARENA_URL__` ile aynı, zaten çalışan desen).
3. Yer tutucular `node` ile doldurulur; yer tutucu yoksa paketleme **durur**.
4. Ek denetimler: sayısal mı, eşik koddaki kontrolden büyük mü.

Ölçülen sonuç (AppRun gerçekten koşturuldu):

```
  site       : https://arena.ai
  selftest   : kodda 161 kontrol; calisma aninda en az 152 kosmali
```

### Bu hata sınıfı için kalıcı test

`testler/apprun-genisleme-test.js` (20 kontrol) — AppRun heredoc'unu betikten çıkarır,
**çalışma anında tanımsız kabuk değişkeni** arar:

```
✘ şüpheli değişken yok — tanımsız: SELFTEST_KOD_SYN, SELFTEST_ESIK_SYN
  (tırnaklı heredoc içinde genişlemez → metin boş kalır)
```

Dört negatif kontrol, dördü de kırmızı:

```
KIRMIZI (dogru) | A) AppRun'da eski $SELFTEST_KOD_SYN geri    | kirmizi=7
KIRMIZI (dogru) | B) atama tekrar AppRun'dan SONRA            | kirmizi=2
KIRMIZI (dogru) | C) __SELFTEST_KOD__ doldurma satiri silindi | kirmizi=1
KIRMIZI (dogru) | D) eksik yer tutucu denetimi silindi       | kirmizi=1
```

### Yan bulgu: iki test kendi kurulumundaki eksiği ürün hatası sanıyordu

`paketle-test.js` ve `paketle-kosu-test.js`, konteynerde `docker run -e` ile geçirilen
`SELFTEST_KOD_SYN`/`SELFTEST_ESIK_SYN` değişkenlerini ortama koymuyordu. Düzeltme
sonrası `set -u` altında `unbound variable` ile patladılar. Değerler artık `main.js`
beyanlarından okunup test ortamına da veriliyor — test düzeneği gerçek konteyneri
yansıtıyor.

### v3.60 durumu

```
./testler/hepsi.sh            -> 29 adım, TÜM TESTLER GEÇTİ, ÇIKIŞ=0
  apprun-genisleme-test       -> 20/20  (YENİ)
  denetim-duzeltme-test       -> 25/25
  paketle-test                -> 25/25  (düzeltildi)
  paketle-kosu-test           -> 19/19  (düzeltildi)
  guvenlik-test               -> 46/46
  gercek-selftest             -> 8/8   (GERÇEK Electron)
AppRun (gerçek koşu)          -> kodda 161 kontrol; en az 152 koşmalı
banner                        -> gömülü main.js: 218257 bayt (= gerçek dosya)
```

**Doğrulama notu:** Bu ortamda Docker yok; AppImage derlemesi burada koşturulamıyor.
AppRun'ı betikten çıkarıp gerçek yer tutucu doldurma mantığıyla üretip **çalıştırarak**
ölçtüm. Sizin makinenizdeki tam derleme hâlâ sizin tarafta doğrulanmalı.

---

## v3.61 — Güncelleme artık kendisi indiriyor (uzak ayna), elle dosya koymak yok

**Sizin sorunuz:** "neden kaynağından yerele indirmiyor da kendimiz yerleştirmeliyiz,
hepsi bir arada olmaz mı?" — Haklıydınız. v3.60'a kadar güncelleme **yalnız** yerel
klasöre bakıyordu; her sürümde dosyaları elle `~/.local/share/arena-ai/guncelleme`
içine koymanız gerekiyordu. Yarısı bitmiş bir akıştı.

### Önce ölçtüm: mevcut durum

```
Güncelleme kaynağı : ~/.local/share/arena-ai/guncelleme   (yalnız yerel)
Dış istek          : 0  (güncelleme denetimi ağa HİÇ çıkmıyor)
Electron sitesi    : yalnız DERLEME anında (github.com/electron/...), çalışma anında yok
--appimage-info    : güncelleme satırı HİÇ YOKTU
```

### Şimdi: iki kaynak, sıra belli

1. **Ayna (uzak)** — varsa önce oraya bakar, indirir.
2. **Yerel klasör** — ayna yoksa/erişilemezse ona düşer.

### Google Drive aynası — ölçülerek seçilen yol

Drive'ın iki farklı indirme yolu var; ikisini de ölçtüm:

```
googleapis.com/drive/v3/files/<id>?alt=media   -> HTTP 403  "missing a valid API key"
drive.google.com/uc?export=download&id=<id>    -> HTTP 200  doğru baytlar
```

Yani **API anahtarı gerekmiyor**, ama **listeleme yapılamıyor**. Bu yüzden tasarım:
manifest ve imzasının Drive kimlikleri derleme zamanında sabitlenir; **paketin**
kimlikleri ise **imzalı manifestin içinden** gelir (`paket_id`, `paket_imza_id`).

Bunun güvenlik anlamı: ayna ele geçse bile saldırgan paketi başka bir yere
çeviremez — manifest imzalı olduğu için kimliği değiştiremez, paket değişirse
sha256/imza tutmaz.

### Gerçek uçtan uca ölçüm (gerçek Drive klasörüne karşı)

```
AYNA_DURUM=indirildi
AYNA_SURUM=1.0.1 | INDIRILEN=28 bayt
ONBELLEK=ArenaAI-x86_64.AppImage, ArenaAI-x86_64.AppImage.minisig,
         guncelleme.json, guncelleme.json.minisig
ZINCIR=var
PAKET_DOGRULAMA=GECTI (28 bayt)
SONUC=AYNA UCTAN UCA CALISTI
```

### Saldırı testleri — ikisi de engellendi

| Senaryo | Sonuç |
|---|---|
| Aynadaki paket değiştirilmiş (sha256 tutmuyor) | `PAKET_KABUL=false — sha256 UYUŞMUYOR` |
| sha256 tutuyor ama imza sahte | `PAKET_KABUL=false — imza: imza dosyası eksik satır` |

**Ayna ele geçse bile imzasız paket kurulamaz.** Otorite ayna değil, `main.js`
içine gömülü minisign genel anahtarı.

### Yolda bulunan gerçek hatalar (hepsi ölçümle)

1. **Drive 303 ile yönlendiriyor**, `https.get` takip etmiyor → indirme sessizce
   başarısız oluyordu. Yönlendirme takibi eklendi (en fazla 5 adım, **yalnız https**e).
2. **Drive büyük dosyalarda HTML onay sayfası** döndürebiliyor → HTML gelirse
   sessizce kabul etmiyor, açık hata veriyor.
3. **Kendi elimin hatası:** ayna fonksiyonlarını eklerken bir blok silme işlemi
   fazla gitti ve `surum_coz`, `surum_karsilastir`, `guncelleme_karari`,
   `minisign_dogrula`, `manifest_dogrula` **tanımsız** kaldı.
   `node --check` sözdizimi temiz dedi (tanımsız fonksiyon sözdizimi hatası değildir),
   testler de "dosya var mı" diye baktığı için geçti. **Gerçek koşuda çıktı:**
   `[selftest] HATA istisna: manifest_dogrula is not defined` → `SONUÇ: BASARISIZ`.

   Bu yüzden **`testler/eksik-tanim-test.js`** eklendi: çağrılan ama tanımlı olmayan
   zorunlu fonksiyonları arar. Negatif kontrol: `manifest_dogrula` silindi →
   `✘ TANIMSIZ: manifest_dogrula`, `2 HATA`.

### Kullanım

```bash
# Ayna ile derle (iki Drive kimliği):
AYNA_MANIFEST_ID=<guncelleme.json kimliği> \
AYNA_MANIFEST_IMZA_ID=<guncelleme.json.minisig kimliği> \
./arena-ai-appimage.sh

# Aynasız (v3.60 gibi, yalnız yerel klasör):
./arena-ai-appimage.sh
```

Sürüm yayınlarken Drive klasörüne 4 dosya koyun:
`guncelleme.json`, `guncelleme.json.minisig`, `<paket>`, `<paket>.minisig`.
Manifeste `paket_id` ve `paket_imza_id` yazın.

### v3.61 durumu

```
./testler/hepsi.sh   -> 30 adım, TÜM TESTLER GEÇTİ, ÇIKIŞ=0
  eksik-tanim-test   -> 6/6   (YENİ)
  apprun-genisleme   -> 22/22 (güncelleme özeti satırı eklendi)
  env-test           -> 11/11 (node bloğu kapsama alındı)
  denetim-duzeltme   -> 25/25
  gercek-selftest    -> 8/8  (GERÇEK Electron, 152/152 kontrol)
--appimage-info      -> güncelleme satırı artık VAR (ayna açık/kapalı iki metin)
```

**Docker notu:** Bu ortamda Docker yok; AppImage derlemesini burada koşturmuyorum.
Ayna akışını gerçek Drive klasörüne karşı, gerçek Electron'da ölçtüm.
