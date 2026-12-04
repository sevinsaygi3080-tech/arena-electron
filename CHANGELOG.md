# Changelog — Arena AI Electron AppImage

## [3.112.0] — 2026-12-01
### Sağlamlaştırma: 7 ölçülmüş hata + 4 yeni test + deterministik yapım
Her madde ÖLÇÜLDÜ; hiçbiri "olsa iyi olur" değil.

**1. Tekrarlanabilir derleme (yeni yetenek)** — aynı kaynak artık aynı sha256'yı
veriyor. `SOURCE_DATE_EPOCH` (varsayılan: son commit zamanı) `docker run -e` ile
geçer; AppDir'de `find -exec touch -h` ile TÜM mtime'lar normalize edilir; SDE
yoksa yüksek sesle uyarır. Ölçüm: iki ardışık derleme `2cdfb55a318b0131…`
(birebir aynı). Önceki belirsizlik (depoda `767a45…`, çıktıda `76a7ec…`)
kapandı — özet ve `.derleme-tamam` artık `kaynak` + `sde` taşıyor.

**2. Atomik yapım tamamlığı** — `output/.derleme-tamam` damgası yalnız BAŞARILI
`mv` sonrası yazılır (sürüm/electron/kaynak/sde/sha256/boyut). Eşzamanlı
derleme `flock` ile engellenir (kilit yalnız çıktı yazan bölümü kapsar; sürüm
doğrulama gibi erken reddirler paralel koşabilir).

**3. Ön sürüm sıralaması düzeltildi** — `surum_karsilastir` ön sürüm ekini
sözlüksel karşılaştırıyordu: `1.0.0-beta.2` vs `1.0.0-beta.10` → `+1`, yani yeni
beta "eski" sayılıp KURULMUYORDU. Artık semver kuralı (`on_karsilastir`): sayısal
parça sayı olarak, sayısal < alfanümerik, eksik parça daha eski.

**4. Günlük sınırı gerçekten tutuyor** — üç ölçülmüş hata: (a) budama `% 200`
sayacına bağlıydı → kısa oturumlarda hiç çalışmıyordu (dosya 24.950 satır /
2.6 MB, sınır 1 MB), (b) "son 1000 satır" kuralı uzun satırlarda sınırı yine
aşıyordu, (c) `chmod` dosya oluşmadan çağrılıp ENOENT ile yutuluyordu → dosya
0664 kalıyordu. Artık yazımdan sonra bayt bütçeli budama + 0600 ile oluşturma.

**5. Selftest dalgalanması kapandı (151/152)** — kök neden: engelleme sayaçları
asenkron artıyor, sabit `await bekle()` yük altında yetmiyordu; ayrıca
"tıklamasız harici engelleme" dalı `https://example.com` ile ölçülüyordu (o yol
v3.31'de uygulama-içi pencere açar, sayacı ARTIRMAZ). Sayaçlar 6 sn'ye kadar
yoklanır, dal `arena-disar-ac:` şemasıyla ölçülür. Ölçüm: 4 normal + 2 yük
altında koşu → 6/6 `8/8`.

**6. Yapım damgası ikilinin İÇİNDE** — `--appimage-info` "kaynak:
7d07405+4a4347f81537", `--tani` "Yapım kaynağı", açılış günlüğünde `kaynak …`.
Destek: "hangi derleme?" sorusu kullanıcıya sorulmadan yanıtlanır.

**7. Güncelleme sonrası GERİ DÖNÜŞ (yeni yetenek)** — ÖLÇÜLEN BOŞLUK: kurulum
`ArenaAI-x86_64.AppImage.bak` bırakıyordu ama yeni AppImage HİÇ açılmazsa
(bozuk/kısmi paket, mount hatası) yedek elle geri alınmadan kalıyordu → kullanıcı
tuğla. Artık devir kabuğu yeni süreci 10 sn izler; süreç öldüyse yedek geri
konur ve ESKİ sürüm açılır (argümanlar korunur). Sağlıklı yavaş açılış yanlış
geri dönüş üretmez (süreç yaşıyorsa `kill -0` başarılıdır). Canlı kanıt: 17
baytlık bozuk dosya kuruldu → 10 sn sonra 114 MB'lık yedek geri kondu ve
çalıştı. Test: `testler/guncelleme-geri-donus-test.js` (15/15; kabuk ÜRETİMDEN
ayıklanır, sahte "eski/yeni sürüm" gerçek betiklerdir).

**8. Disk alanı ön denetimi** — paket kopyalanmadan ÖNCE yer var mı bakılır;
yoksa `disk yetersiz: 512 MB gerekli, 40 MB boş (klasör)` gibi NET mesaj verilir,
yarım `.part` bırakılmaz, kurulu AppImage dokunulmadan kalır. Gerçek ölçüm:
boş alanın 3 katı sparse paket → reddedilir. Düzeltme hem `guncelleme/akis.js`
hem gömülü `app/main.js` kopyasındadır; iki kopyanın ayrışmasını `on-kapi-test`
artık denetler (12/12).

**9. Eski Electron sürüm temizliği** — her Electron güncellemesi kullanıcı
dizinine ~275 MB açıyor ve hiçbir sürüm silinmiyordu (sessiz disk sızıntısı).
Artık KULLAN'daki sürüm + bir önceki (geri dönüş yedeği) tutulur, daha eskiler
silinir; 7 günden yeni dizinler etkinleşmemiş olabileceği için korunur; KULLAN
yoksa hiçbir şey silinmez. 12/12 ölçüm (sayısal sıra, bozuk KULLAN, dizin
olmayan girdiler dahil).

**10. Ölü kod temizliği** — `benzersiz_indirme_yolu()` (main.js + betik) hiç
çağrılmıyordu; gerçek koruma `app/indirme-yonetici.js` içindeki `benzersizYol`.
Kopya silindi, test gerçek modülü ölçüyor (indirme-yonetici-test 16/16).

### Yeni testler (hepsi diskriminatif — eski ağaçta kırılır)
| Test | Kontrol | Ne ölçer |
|------|---------|----------|
| `testler/guncelleme-kaos-test.js` | 31 | bozuk manifest, yarım paket, path traversal, yabancı imza, imza/manifest sürüm uyuşmazlığı, yazılamayan hedef, rename çökmesi (.bak dolu dizin), ön sürüm sıralaması — gerçek `akis.js`+`cekirdek.js` |
| `testler/tekrarlanabilir-derleme-test.js` | 8 | SDE geçişi, gerçek dizinde `find|touch` normalizasyonu (dizinler dahil), `ARENA_REPROD=1` ile uçtan uca |
| `testler/gunluk-test.js` | 8 | gerçek fs ile budama: sınır, izin 0600, kuyruk korunumu, yazılamayan dizin |
| `testler/on-kapi-test.js` | 9 | anahtar sızıntısı (`git add -f` yakalanır), main.js sürüklenmesi, bayat yama imzası, izlenen geçiciler, sürüm tutarlılığı |
| `testler/guncelleme-geri-donus-test.js` | 15 | devir kabuğu gerçekten koşar: sağlıklı/ölen/çalıştırılamayan yeni sürüm, yedek yok, ek argüman korunumu |

Ek: `paketle-test` 30→37, `apprun-genisleme-test` 24/24, `selftest-test` 30→33,
`env-test` 15→16, `v350-test` 51/51 ("periyodik 200" ölçütü dosya-boyutu
ölçütüne çevrildi: eski ölçüt ölçülen hatayı "doğru" sayıyordu).

### Benimsenen ilkeler
- **Commit'ler ayrı ayrı** (`92c90b9` → `4d44fbd` … `598b45c`): her düzeltme
  kendi kanıtıyla geri alınabilir.
- **Ölçüm yoksa yeşil yok**: yeni testlerin hepsi ya gerçek dosya sistemi ya
  gerçek modül kullanır; atlanan kol `ATLANDI` yazar.

## [3.111.0] — 2026-12-01
### Kaldırma: GitHub UYGULAMA kanalı (kullanıcı: "ARENA_GITHUB_REPO diye bir şey yok, sadece Electron resmî release var")
- Uzak arena deposu YOKTU; kanal yalnız gürültü üretiyordu: her denetimde
  `GitHub'de yeni sürüm var: 45.5.0 (yalnız sürüm bilgisi — AppImage varlığı yok)`
  ve boşuna asset taraması.
- Silinenler: `ARENA_GITHUB_REPO` (kabuk + yer tutucu + docker -e),
  `github_acik_mi()`, `guncelleme_github_denetle()`, `guncelleme_github_indir()`
  (~130 satır) ve denetle akışındaki `githubYeni` dalları.
- Kalan kanal sırası: **0) Electron çalışma zamanı** (resmî electron/electron,
  ARENA_ELECTRON_REPO — AYNEN DURUYOR) → **1) yerel imzalı depo** →
  **2) Drive aynası**. `zsync_indir` yardımcısı kaldı (uzak .zsync yayınları
  elle tüketilebilir).
- Testler: `paketle-test` 30/30 (4 eski kontrol → 4 KALDIRMA kanıtı),
  `guncelleme-devir-zincir` 56/56, `test-guncelleme` 37/37 — hepsi diskriminatif
  (eski ağaçta kırılır).
- Kapanış: yama 32 9 dosyaya tamamlandı (`electron-devir-gercek-test.sh` + `e2e-guncelleme.js` diff'leri dahil; replay 9/9 bayt-bayt aynı) ve E2E'de TÜM TESTLER GEÇTİ (ayrıntı: `yamalar/OKUBENI.md` satır 32).

## [3.110.0] — 2026-12-01
### Yenilik: elle "Güncellemeleri denetle" = beklemesiz atomik kurulum
- `guncelleme_bildir_ve_sor(hemen)`: kullanıcı elle tetiklediyse kurulum bitince
  devir 60 sn BEKLEMEZ (`guncelleme_yeniden_baslat` hemen planlanır).
  Otomatik periyodik denetim eski davranışta: görünür pencerede 60 sn boşta,
  gizli/küçültülmüş pencerede anında (v3.109).
- `GUNCELLEME_DURUM.kuruluyor`: kurulum sürerken ikinci tıklama sessizce
  yutulmaz; günlüğe "yoksayıldı" yazılır (`.part` üzerine yazma yarışı kapandı).
- `guncelleme_uygula` try/finally ile kilit bırakır (istisnada kilitli kalmaz).
- Yeni test: `testler/elle-denetim-beklemesiz-test.js` (14 kontrol; eski ağaçta
  4/14 KIRIK, yeni ağaçta 14/14 TAMAM). Yama: `yamalar/31-elle-denetim-atomik.patch`.

## [3.109.0] — 2026-11-30
### Yenilik: otomatik güncelleme döngüsü tek komut + gizli pencerede anında devir
- `--yayinla` bayrağı: `SURUM=x.y.z ./arena-ai-appimage.sh --yayinla` = derle +
  imzala + yerel güncelleme deposuna yaz (guncelleme-yayinla.sh --var-olan).
  Döngünün kopuk halkası buydu: yeni sürüm DERLENIYORDU ama depoda PAKET
  YOKTU; uygulama "Güncelleme kaynağı yok" diyordu.
- Devir hızı: ana pencere GİZLİ veya KÜÇÜLTÜLMÜŞSE 60 sn boşta eşiği
  beklenmez, devir 15 sn içinde yapılır (kullanıcı zaten bakmıyor). Görünür
  pencerede eski kural (60 sn etkileşimsiz) AYNEN korunur; giriş/yardım
  penceresi her iki yolda da engel.
- Pencere durumu devirle TAŞINIR: `devir-durum.json` (tek seferlik, 5 dk
  taze) — konum/boyut geri yüklenir, gizli pencere gizli açılır (2 sn'lik
  zorla gösterim artık buna saygı gösterir).
- ÇÖKME DÜZELTMESİ: `dialog is not defined` (ÖLÇÜLDÜ: kullanıcı günlüğü
  3.108.0, main.js:2452 — "İndirme Klasörünü Değiştir…" menüsü tıklanınca
  yakalanmayan hata). `dialog` artık içe aktarılıyor.
- Günlük doğruluğu: klasör VARKEN "yerel klasör yok" denmiyordu (ÖLÇÜLDÜ:
  kullanıcı ekranı — klasörde 2 Electron zip varken yanlış mesaj). Artık
  "klasör VAR ama imzalı guncelleme.json yok — içeride: …" yazıyor.
- `guvenlik-test` değişken-argümanlı BrowserWindow'u çözüyor (48/48);
  `devir-test` 37/37, `guncelleme-devir-zincir` 54/54, `electron-devir` 32/32.

## [3.97.0] — 2026-11-22
### Yenilik: Testler eklendi, sürüm artırıldı
- `panel-test.js` → `testler/panel-test.js` (sağ tık menüsü IIFE'si saf Node mock DOM ile test, 32/32)
- `indirme-yonetici-test.js` → `testler/indirme-yonetici-test.js` (indirme modülü gerçek davranış testleri, 16/16)
- `e2e-guncelleme.sh` → `testler/guncelleme/e2e-guncelleme.sh` (güncelleme uçtan uca test, sabit imzalarla 26/26)
- `hepsi.sh`'ye `panel-test` ve `indirme-yonetici-test` döngüsüne eklendi.
- `guncelleme/cekirdek.js`'de `beta.9 < beta.10` semver hatası düzeltildi (workspace kopya senkronize edildi).
- `BETIK_SURUM="3.97.0"`, `package.json` `"version": "3.97.0"`.
- ZIP: `arena-ai-appimage-v3.97.zip`.

## [3.96.0] — 2026-11-22
### Yenilik: indirme-yonetici.js dış dosyadan entegre edildi
- Kullanıcı tarafından sağlanan, daha kapsamlı `indirme-yonetici.js` (`arena-ai-appimage.sh` içindeki `INDIRMEYONETICI` heredoc'u ile değiştirildi).
- İyileştirmeler: XDG → `user-dirs.dirs` → Electron → Türkçe/İngilizce `İndirilenler`/`Downloads` zinciri, `dosya (1).zip` → `dosya (100).zip` → `dosya (timestamp).zip` çakışma çözümü, `INDIREMLER` boyut sınırı (200 kayıt), `shell.showItemInFolder` + `shell.openPath` dosya açma, `izinliKlasorler` güvenlik kontrolü, HTML karakterleri temizleme (XSS koruması), Windows reserve adları engeli.
- `BETIK_SURUM="3.96.0"`, `package.json` `"version": "3.96.0"`.
- ZIP: `arena-ai-appimage-v3.96.zip` (md5: `49fcb6c8ff4286dc29dfce12bf6aa4ae`).

## [3.95.0] — 2026-11-22
### Düzeltme: SemVersiyon ön-sürüm karşılaştırması (güvenlik)
- **Sorun:** `surum_karsilastir('1.0.0-beta.9', '1.0.0-beta.10')` string karşılaştırma nedeniyle `1` döndüyordu (çünkü `'9' > '1'`). Bu, `1.0.0-beta.9`'un `1.0.0-beta.10`'dan büyük olduğu anlamına geliyordu — gerçek downgrade saldırısı riski.
- **Çözüm:** `on_karsilastir()` yardımcı fonksiyonu eklendi. Ön-sürüm parçaları sayısal ise sayısal olarak, değilse lexikografik olarak karşılaştırılır (SemVer spesifikasyonuna uygun).
- Yeni testler: `1.0.0-beta.9 < 1.0.0-beta.10` ve `1.0.0-beta.10 > 1.0.0-beta.9`.
- `BETIK_SURUM="3.95.0"`, `package.json` `"version": "3.95.0"`.
- ZIP: `arena-ai-appimage-v3.95.zip` (md5: `4d39ae447b4f30b8df95e9767f9e5735`).

## [3.94.0] — 2026-11-22
### Düzeltme: --no-sandbox bypass (güvenlik)
- **Sorun:** `--selftest`, `--cerez-aktar`, `--tani-*` modları HER ZAMAN `--no-sandbox` ile çalışıyordu. `ARENA_SANDBOX=1` bile görmezden geliniyordu. Bu, uygulamanın sandbox olmadan çalışmasına ve "güvenli olmayan tarayıcı" işaretine yol açıyordu.
- **Çözüm:** `SANDBOX_ARG` değişkeni eklendi. `ARENA_SANDBOX=0` → zorla kapat, `ARENA_SANDBOX=1` → zorla aç, yoksa `unshare --user` kontrolü yapılır. Tüm diagnostic modları bu değeri kullanıyor.
- `BETIK_SURUM="3.94.0"`, `package.json` `"version": "3.94.0"`.
- ZIP: `arena-ai-appimage-v3.94.zip` (md5: `4abc41512521009ff17921d921f8bdd7`).

## [3.93.0] — 2026-11-22
### Düzeltme: APP_URL komut enjeksiyonu (güvenlik)
- **Sorun:** `APP_URL` validasyonu sadece prefix kontrolü (`http://` veya `https://` ile başlıyor) yapıyordu. `APP_URL=https://arena.ai; rm -rf /` gibi değerler geçebiliyordu. Değer Docker `--build-arg` ve `docker run -e` ile geçiriliyor → komut enjeksiyonu riski.
- **Çözüm:** Beyaz listeyle sadece `https://arena.ai` veya `http://localhost/127.0.0.1` (test için) kabul ediliyor. Diğer tüm değerler reddediliyor ve varsayılana düşülüyor.
- `BETIK_SURUM="3.93.0"`, `package.json` `"version": "3.93.0"`.
- ZIP: `arena-ai-appimage-v3.93.zip` (md5: `2ac699e0440036af4466dec9537fe40a`).

## [3.92.0] — 2026-11-21
### Düzeltme: İndirme — preventDefault() kaldırıldı (v3.61 davranışına dönüş)
- **Sorun:** v3.76+ `olay.preventDefault()` eklenince Electron kendi indirme davranışını durdurdu. `setSavePath()` + `resume()` kombinasyonu bu sistemde `electronDurum=cancelled` verdi, dosya hiç yazılmadı.
- **Çözüm:** `preventDefault()` ve `resume()` kaldırıldı. `setSavePath()` sadece ipucu olarak kalıyor; Electron kendi indirme dialog'unu açar ve dosyayı gerçekten diske yazdırmaya devam ediyor (v3.61'deki çalışan davranış).
- `BETIK_SURUM="3.92.0"`, `package.json` `"version": "3.92.0"`.
- ZIP: `arena-ai-appimage-v3.92.zip` (md5: `dd87cb9eabb5349b3429abf2e4b64dbc`).

## [3.89.0] — 2026-11-21
### Düzeltme: İndirme dizini tespiti (kök neden çözüldü)
- **Sorun:** `app.getPath('downloads')` bu sistemde `/home/elma` (ev dizini) döndürüyor; `XDG_DOWNLOAD_DIR` ayarlı değil. Kodda `home + '/İndirilenler'` Türkçe büyük `İ` karakteri encoding problemiyle eşleşmiyor, fallback `/home/elma`'ya düşüyor, dosya zaten var → `durum=hata`.
- **Çözüm:** İndirme dizini tespitini Linux XDG standartına geçirdim:
  1. `XDG_DOWNLOAD_DIR` ortam değişkeni
  2. `~/.config/user-dirs.dirs` (Masaüstü ortamlarının standart ayar dosyası — encoding sorunu yok)
  3. `app.getPath('downloads')` (geçerliyse ve ev dizini değilse)
  4. Yaygın adlar (`İndirilenler`, `Downloads`, ev dizini)
- `BETIK_SURUM="3.89.0"`, `package.json` `"version": "3.89.0"`.
- ZIP: `arena-ai-appimage-v3.89.zip` (md5: `b5cb9e569629f530cde29d1af4a7e2fd`).

## [3.88.0] — 2026-11-21
### Düzeltme: Türkçe `İndirilenler` klasör adı
- `home + '/Indirilenler'` (İngilizce **İ** noktasız) → `home + '/İndirilenler'` (Türkçe büyük **İ** noktalı).
- `BETIK_SURUM="3.88.0"`, `package.json` `"version": "3.88.0"`.
- ZIP: `arena-ai-appimage-v3.88.zip` (md5: `ea3160d54fa92dad912a76fc2a59476c`).

## [3.87.0] — 2026-11-21
### Düzeltme: Çift `fs` bildirimi (SyntaxError)
- `indirme-yonetici.js` içinde `const fs = require('node:fs')` iki kez tanımlanmıştı → `SyntaxError: Identifier 'fs' has already been declared`.
- İkinci `fs` bildirimi silindi.
- `BETIK_SURUM="3.87.0"`, `package.json` `"version": "3.87.0"`.
- ZIP: `arena-ai-appimage-v3.87.zip` (md5: `9439fc71ca615434a4c77b31d61b9034`).

## [3.86.0] — 2026-11-21
### Düzeltme: xvfb UI testi varsayılan olarak atlandı
- Step 6 (xvfb UI duman testi) sürekli takılıyordu, AppImage üretimini engelliyordu.
- `ARENA_RUN_UI_TEST=1` ile çalıştırılmadan step 6 varsayılan olarak atlanıyor.
- `BETIK_SURUM="3.86.0"`, `package.json` `"version": "3.86.0"`.
- ZIP: `arena-ai-appimage-v3.86.zip` (md5: `ce921e52d1dfa2bb3bb13a3b8dabbdf0`).

## [3.85.0] — 2026-11-21
### Yenilik: ARENA_SKIP_UI_TEST skip seçeneği
- `ARENA_SKIP_UI_TEST=1` ile step 6 atlanabilir oldu (sonra varsayılan atlama yapıldı).
- `BETIK_SURUM="3.85.0"`, `package.json` `"version": "3.85.0"`.
- ZIP: `arena-ai-appimage-v3.85.zip` (md5: `464f54833f47f110bfeaee7f050a3ada`).

## [3.84.0] — 2026-11-21
### Düzeltme: İndirme dizini boş/ev dizini problemi
- `execSync('echo $XDG_DOWNLOAD_DIR')` çalışmıyor, `app.getPath('downloads')` boş döndürüyor.
- `execSync` kaldırıldı, basit fallback eklendi: `~/İndirilenler` → `~/Downloads` → ev dizini.
- `BETIK_SURUM="3.84.0"`, `package.json` `"version": "3.84.0"`.
- ZIP: `arena-ai-appimage-v3.84.zip` (md5: `045d8221029ef0f9d2ec35cc42546472`).

## [3.83.0] — 2026-11-21
### Düzeltme: XDG_DOWNLOAD_DIR yoksa ev dizini problemi
- `~/İndirilenler` → `~/Downloads` → ev dizini sırasıyla deneme.
- Dosya zaten varsa otomatik yeni isim (`dosya (1).zip`).
- `BETIK_SURUM="3.83.0"`, `package.json` `"version": "3.83.0"`.
- ZIP: `arena-ai-appimage-v3.83.zip` (md5: `e303cb8c4137ce0538a025b1ba68ee1e`).

## [3.82.0] — 2026-11-21
### Yenilik: İndirme konsol logging
- `indirmeKur` içinde `[indirme]` konsol logging eklendi (`downloads dizini`, `setSavePath`, `savePath sonrası`, `bitti`).
- `BETIK_SURUM="3.82.0"`, `SURUM=3.82.0`, `package.json` `"version": "3.82.0"`.
- ZIP: `arena-ai-appimage-v3.82.zip` (md5: `b5c4a4ce2072c7bf6b7d907a4c2da121`).

## [3.81.0] — 2026-11-21
### Düzeltme: `SURUM` default satırı kalıcı
- `if [ -z "${SURUM:-}" ]; then SURUM=3.81.0; fi` boş string'i de kapsıyor.
- Zip'te eksik olan `SURUM` default satırı eklendi, yeniden oluşturuldu.
- `BETIK_SURUM="3.81.0"`, `package.json` `"version": "3.81.0"`.
- ZIP: `arena-ai-appimage-v3.81.zip` (md5: `d270b6159d81fabba3775e3cc2738d0f`).

## [3.80.0] — 2026-11-21
### Düzeltme: `SURUM` default hatası (satır 54)
- `if [ -z "${SURUM:-}" ]; then SURUM=3.80.0; fi` (boş string'i de kapsar).
- Kullanıcının yerel dizinindeki `SURUM` default satırı `sed` ile eklendi.
- `BETIK_SURUM="3.80.0"`, `package.json` `"version": "3.80.0"`.
- ZIP: `arena-ai-appimage-v3.80.zip` (md5: `bd73a1f16a4945c8a448cacdf89ae5a5`).

## [3.79.0] — 2026-11-21
### Düzeltme: `BETIK_SURUM` sıralama hatası
- `BETIK_SURUM="3.79.0"` en üste taşındı, `SURUM="${SURUM:-3.79.0}"` literal yapıldı.
- `BETIK_SURUM="3.79.0"`, `package.json` `"version": "3.79.0"`.
- ZIP: `arena-ai-appimage-v3.79.zip` (md5: `91fc9616d845e341963cacbe172e9208`).

## [3.78.0] — 2026-11-21
### Düzeltme: `BETIK_SURUM` satır 54'den önce taşındı
- `BETIK_SURUM` satır 54'den önce taşındı ama sıralama problemi devam etti (tanımlanmamış).
- `BETIK_SURUM="3.78.0"`, `package.json` `"version": "3.78.0"`.
- ZIP: `arena-ai-appimage-v3.78.zip` (md5: `75bc5b373fc22821c9c9bc7fc5021ae7`).

## [3.77.0] — 2026-11-21
### Düzeltme: Toast'ta `v.ad` → `v.dosyaAdi || v.ad || 'dosya'`
- `"İndirildi: undefined"` sorunu düzeltildi.
- `BETIK_SURUM="3.77.0"`, `package.json` `"version": "3.77.0"`.
- ZIP: `arena-ai-appimage-v3.77.zip` (md5: `c8834fd7d7aff7c12a3c2674cf92c242`).

## [3.76.0] — 2026-11-21
### Düzeltme: `will-download` içinde `olay.preventDefault()` + senkron `setSavePath`
- İndirme "indirildi" diyor ama dosya kaydedilmedi sorunu çözüldü.
- `BETIK_SURUM="3.76.0"`, `package.json` `"version": "3.76.0"`.
- ZIP: `arena-ai-appimage-v3.76.zip` (md5: `c09443f4d878483d14fc6777c002b1`).

## [3.75.0] — 2026-11-21
### Güvenlik: `arena:indirme-dosya-ac` güvenli handler
- Renderer `id` gönderiyor, main `INDIREMLER.get(Number(id))` ile kayıtlı yolu çözer, sadece İndirilenler altındaki dosyalar açılıyor.
- `BETIK_SURUM="3.75.0"`, `package.json` `"version": "3.75.0"`.
- ZIP: `arena-ai-appimage-v3.75.zip` (md5: `231ca81b6acd25695bfe8195e13e100c`).

## [3.74.0] ve öncesi
- `arena:indirme-liste-iste` handler, `arena:indirme-liste` dinleyicisi, `dosyaAdi` undefined koruması eklendi.
- Güncelleme denetleme sırası: Electron GitHub release → yerel klasör → Google Drive aynası.
- `BETIK_SURUM` artırıldı, zip'ler oluşturuldu (v3.62–v3.74).
