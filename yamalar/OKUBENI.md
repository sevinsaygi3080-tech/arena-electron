# Yama seti — Arena AI (v3.98 tabanı)
```
cd /home/elma/arena-electron
for p in yamalar/0*.patch yamalar/1*.patch; do patch -p1 < "$p"; done
chmod +x yayinla.sh derle-kapisi.sh
```
Hiçbiri uygulanmadı; hepsi `patch -p1 --dry-run` ile doğrulandı.
**Sıra:** 02 önce; 11–15 onun ürettiği hâle göre yazıldı. **16 → 17 → 18** (17, 16'nın geri getirdiği GitHub bloğuna oturur; 18 de 17'nin bıraktığı hâle). 16–18 sonrası `node testler/kaynak-esitle.js` zorunlu.
## Yamalar
| # | Dosya | Ne yapar |
|---|-------|----------|
| 01 | `01-anahtar-hijyeni.patch` | `yayinla.sh`: kaynak arşivi üretir, gizli anahtarı yol ve İÇERİK olarak tarar. |
| 02 | `02-test-kosusu.patch` | `testler/hepsi.sh` ölçümsüz durumu TAMAM saymıyor; `bozma-test.sh` kendi bloğunda koşar. |
| 04 | `04-derleme-kapisi.patch` | `derle-kapisi.sh`: derler, `--selftest`'i xvfb altında açar, asılmayı ayırır. |
| 05 | `05-git-ci.patch` | `.gitignore` + Actions (push/PR test, `v*` etiketinde AppImage). |
| 06 | `06-uyumluluk-kanaryasi.patch` | `testler/canary.js` + günlük kontrol. |
| 08 | `08-surum-tekilligi.patch` | Sürüm tek kaynağa iner; CHANGELOG kayması uyarır. |
| 09 | `09-yayin-butunlugu.patch` | `.sha256` sidecar + varsa `.zsync`. |
| 10 | `10-electron-nobetcisi.patch` | `scripts/electron-surum.js` + haftalık kontrol. |
| 11 | `11-paketle-testi-tamiri.patch` | `paketle-test`: düzenek `SURUM`/`ELECTRON_VERSION` vermiyordu; Türkçe yerde `unbound variable` eşleşmiyordu. |
| 12 | `12-surum-testi-tekilligi.patch` | `surum-test` varsayılanı 3.97.0'a sabitlemişti; artık `BETIK_SURUM`'dan okur. |
| 13 | `13-menu-sahtesi-tamiri.patch` | `menu-test` sahtesinde `app.getVersion` yoktu. |
| 14 | `14-bozma-testi-tazeleme.patch` | Bozma betiği: eşik bozmaları sayıya bağımlı değil; indirme çakışması bozması `indirme-yonetici.js`'e taşındı. |
| 15 | `15-bozma-yardimcilari.patch` | Kayıp `testler/bozma/*.py` yardımcıları geri geldi; `pencere-test` kuyruk boşaltma çağrısını ölçüyor. |
| 16 | `16-derleyici-kaymasi.patch` | Derleyicideki `main.js` heredoc'u `app/main.js`'in 234 satır gerisindeydi: indirme klasörü ayarı ve GitHub denetimi yalnız `app/main.js`'te vardı, `kaynak-esitle` bunları sessizce siliyordu. |
| 17 | `17-zsync-deltasi.patch` | Güncelleme önce yayındaki `.zsync` deltasını dener (yalnız değişen bloklar); sonuç yine sha256 + minisign'dan geçer, delta olmazsa tam indirmeye düşer. |
| 18 | `18-electron-kaynak-zinciri.patch` | Electron kaynak zinciri: ağ (`SHASUMS256.txt`) → önbellek → klasördeki zip doğrulaması; `openPath` Promise hatası ve "kaynak yok" iletisi düzeltildi. |
| Yama | Nasıl sınandı | Sonuç |
|------|----------------|-------|
| 01 | temiz ağaç + gizli anahtar gömülü `notlar.txt` | temiz → 0; sızıntı → 1, arşiv silindi |
| 02 | kopyada tam koşu | sahte yeşil yok |
| 04 | sahte AppImage + `xvfb-run` vekili | 0 / 1 / 1 (zaman aşımı) |
| 06 | yerel sahte sunucu | bot duvarı → 1, temiz → 0 |
| 08 | kopyaya uygulandı | `bash -n` temiz, hunk'lar 26 ve 95 |
| 10 | gerçek ağ | 45.4.1 < 45.5.0 → 1 |
| 11 | `node testler/paketle-test.js` | 19/25 → **25/25** |
| 12 | 08'siz ve 08'li | **20/20** |
| 13 | `node testler/menu-test.js` | geçiyor |
| 14 | `bash testler/bozma-test.sh` | 8 kaçak → 5 |
| 15 | 02+11+12+13+14+15 birlikte | 5 kaçak → **0**; `BOZMA TESTİ DOĞRU (37/37)` |
| 16 | 16 uygulanmış kopyada `node testler/kaynak-test.js` | 1 HATA (10/11) → **KAYNAK EŞİT (11/11)** |
| 17 | 16+17 sonrası `guncelleme/testler/test-guncelleme.js` | 6/6 → **11/11** (sahte `zsync` ile, ağ yok) |
| 18 | 16+17+18 sonrası aynı test | 11/11 → **22/22** (ayrıştırma, önbellek, zip doğrulama, openPath) |
| 05, 09 | yalnız dry-run | Actions ve minisign yerelde yok |
| 23 | `23-electron-surum-sha.patch` | `ELECTRON_SURUM=45.5.0` verilince sha hâlâ 45.4.1 sabitiydi -> derleme "Electron SHA256 uyusmuyor" ile düşüyor, eski AppImage çalışıyordu. Artık sha sürümden türer (varsayılan gömülü, diğerleri SHASUMS256.txt); `testler/electron-sha-test.js` 11/11. |
| 24 | `24-github-surum-karari.patch` | GitHub kanalı release etiketini KURULU ELECTRON sürümüyle karşılaştırıyordu: kendi deponuza `v3.100.0` etiketi koyunca 3.100.0 < 45.4.1 olduğu için "eski" sayılıyor, HİÇ bildirim çıkmıyor ve paket indirme dalına hiç girilmiyordu. Artık karar `app.getVersion()` ile verilir; paket varlığı (`paketVar`) tek yerde hesaplanır; indirme başarılıysa akış DÖNER (önceden indirilen 109 MB, `bulunan = null` ile çöpe gidiyordu). `test-guncelleme` 28/28. |
| 25 | `25-yeniden-baslat.patch` | Kurulum sonrası bildirim artık tıklanabilir: `guncelleme_yeniden_baslat()` → `app.relaunch({ execPath: $APPIMAGE })` + `app.quit()` (çerez yazımı beklensin, `app.exit()` kullanılmaz). `$APPIMAGE` yoksa denenmez; bildirim desteklenmiyorsa eski metne düşer. `test-guncelleme` 33/33. |
| 26 | `26-e2e-guncelleme-testi.patch` | Uçtan uca güncelleme testi: gerçek üretim fonksiyonları + gerçek dosya sistemi, imzalı/bozuk/yanlış anahtarlı paketler, `.part`/`.bak`, üretim anahtarı kabul kanıtı ve paketlenmiş AppImage kontrolü. E2E: 77/77. |
| 27 | `27-yama-uygulayici.patch` | Yama seti için durum/uygulama aracı; dry-run, sırayla replay, kısmi uygulama ve yinelenen yama riskine karşı kontroller, imza alma/doğrulama. |
| 28 | `28-kapi-imza-denetimi.patch` | `derle-kapisi.sh`, doğrulanmış yama ağacının parmak izini derlemeden önce denetler; tek hunk silinirse derlemeyi durdurur. `testler/gercek-selftest.sh`: AppImage Electron'unun kaynak testinde yanlış yeşil üretmesini engeller, gerçek Electron zip'iyle selftest koşar ve kendi geçici süreçlerini temizler. |
| 29 | `29-bosta-devir-ve-calisma-zamani.patch` | Boşta devir (v3.104), AppImage içindeki read-only Electron yerine kullanıcı dizininde çalışma zamanı Electron (v3.105) ve ayrı Electron kanalı (v3.106). |
| 30 | `30-yerel-depo-ve-hizli-blake2b.patch` | Uzak depo yokken tek komutla yerel depo yayını (delta/zsyncmake/minisign gerekmez), minisign ikilisi olmadan Ed25519 imzalama (`guncelleme/imzala.js`), 114 MB özetini 7 dakikadan ~20 sn'ye indiren 32-bit BLAKE2b ve `ARENA_GITHUB_REPO=kapali` varsayılanı. |
| 31 | `31-elle-denetim-atomik.patch` | Elle "Güncellemeleri denetle" = "ben buradayım, bekliyorum" demek. Kurulum sorulmadan **60 sn BOŞTA BEKLEMEDEN** atomik yapılır; menüdeki "Güncelleme var: …" tıklaması da aynı yolu izler. `guncelleme_bildir_ve_sor(hemen)` parametresi + `GUNCELLEME_DURUM.kuruluyor` çift-tıklama koruması + `giris_penceresi`/`yardim_penceresi` engeli korunur (otomatik periyodik denetimde eski 60 sn davranış aynen aktiftir). Yeni `testler/elle-denetim-beklemesiz-test.js`: 14 kontrol. Diskriminasyon: eski ağaçta 4/14 KIRIK, yeni ağaçta 14/14 TAMAM. |
| 32 | `32-github-kanal-kaldirma.patch` | **GitHub UYGULAMA kanalı tamamen silindi** (v3.111.0). Kullanıcı: "ARENA_GITHUB_REPO diye bir şey yok, sadece electron resmî release var." Uzak arena deposu yoktu; kanal her denetimde boşuna `api.github.com` taraması + yanıltıcı "GitHub'de yeni sürüm var: 45.5.0 (yalnız sürüm bilgisi)" bildirimi üretiyordu. Silinen: `ARENA_GITHUB_REPO` (kabuk + `__ARENA_GITHUB_REPO__` yer tutucusu + docker -e + node yer tutucu bloğu), `github_acik_mi()`, `guncelleme_github_denetle()`, `guncelleme_github_indir()` (~130 satır; `app/main.js` −8.460 bayt). Kalan: **0) Electron çalışma zamanı** (resmî `electron/electron`, aynen durur) → 1) yerel imzalı depo → 2) Drive aynası. Betik sürümü 3.111.0. Kapsayan testler: `paketle-test` 30/30 (kaldırma kanıtları), `guncelleme-devir-zincir` 56/56, `test-guncelleme` 37/37, `electron-devir` 32/32 — hepsi eski ağaçta KIRILIR (diskriminatif). Canlı kanıt: izole HOME'da 3.111.0 açılışı → 06:02 devir → ayrı Electron kanalında 45.5.0 ağdan indirildi, kuruldu, devir → "uygulama başladı (3.111.0, Electron 45.5.0)"; günlükte GitHub UYGULAMA satırı YOK. Gerçek depo `~/.local/share/arena-ai/guncelleme/` 3.111.0 ile yayınlandı. **Kapanış (2026-12-01):** yama 7 → **9 dosya** (başlığın BONUS dediği `testler/electron-devir-gercek-test.sh` düzeltmesi + bayat `guncelleme/testler/e2e-guncelleme.js` v3.102 kontrolü — v3.111 kaldırma kanıtlarıyla değiştirildi — diff'leri de yamaya eklendi); ters dry-run temiz, `uygula.js --durum` UYGULANMIS, forward replay **9/9 bayt-bayt aynı**. **E2E:** `ARENA_E2E=1 ARENA_E2E_AYIKLA=1 bash testler/hepsi.sh` → **TÜM TESTLER GEÇTİ** (electron-devir-gercek 6/6, electron-canli 11/11, gunc-e2e 83/83, gercek-selftest 8/8; kanıt: `.test-out-hepsi-v3111-e2e-final.log`). |

## Doğrulama (ölçülen)
## Uçtan uca son durum (2026-11-30)
Tam takım, AppImage çıkarımı ve doğrulanmış Electron 45.5.0 zip'i ile:
```
ARENA_ELECTRON=/tmp/edist/electron ARENA_E2E=1 ARENA_E2E_AYIKLA=1 bash testler/hepsi.sh
TÜM TESTLER GEÇTİ
```
- `gunc-e2e` → **77/77** (1 bilgi notu: üretim imza anahtarı depoda; aşağıdaki madde 1 kanıtı).
- `gercek-selftest` → **GERÇEK ELECTRON KOŞUSU DOĞRU (8/8)**, iç selftest 152/152.
- `bozma-test` → 37 bozmanın **37'si** yakalanıyor.
- E2E mutasyon denetimi: sha256, paket imzası, manifest imzası ve atomik rename bozulmaları test tarafından yakalanıyor.
- İmza-kapısı denetimi: sağlam ağaç geçer; 24'ün kritik dönüş bloğu silinince `derle-kapisi.sh` derlemeyi reddeder.
- Test süreç temizliği: testin kendi HTTP sunucusu ve Xvfb PID ile kapatılır.

## Yama 01 — ölçülmüş anahtar riski
E2E testi depodaki `anahtarlar/arena-ai.key`'nin parolasız olduğunu, `arena-ai.pub` ile
aynı çift olduğunu ve gizli anahtarla imzalanan güncellemenin uygulamaya gömülü genel
anahtar tarafından kabul edildiğini ölçtü. Bu, yayın imza anahtarının kaynak ağacında
bulunmasının gerçek bir tedarik zinciri riski olduğunu kanıtlar; anahtar offline
imzalama ortamına taşınmalı, fakat bu yama seti otomatik olarak anahtarı silmez.
Yol boyunca bulunan gerçek kusurlar (hepsi kapandı):
1. Koşucu, ölçüm yapmayan üç durumu TAMAM sayıyordu (02).
2. `bozma-test` adı `.js` sanılıyordu; betik `.sh` ve hiç koşmuyordu (02).
3. `paketle-test` düzeneği eksik değişkenle koşuyordu; ayrıca bash iletisi
   yerele bağlı olduğu için `unbound variable` hiç eşleşmiyordu (11).
4. `surum-test` varsayılanı 3.97.0'a sabitlemişti (12).
5. `menu-test` sahtesinde `getVersion` yoktu (13).
6. Bozma betiğinin iki eşik deseni sayıya bağlıydı, indirme deseni ölü bir
   fonksiyonu hedefliyordu, `testler/bozma/` dizini kayıptı (14, 15).
7. Kanca kuyruğunun boşaltıldığını hiçbir test ölçmüyordu (15).
## Bulunan yan sorunlar (yamaya dahil DEĞİL)
- `arena-ai-appimage.sh.orig` proje kökünde duruyor (324 KB kopya) — silinmeli.
- `app/main.js` içinde `benzersiz_indirme_yolu` tanımlı ama hiç çağrılmıyor;
  koruma `app/indirme-yonetici.js` içindeki `benzersizYol` ile yapılıyor.
  `v350-test` fonksiyonu tek başına sınıyor, indirmeye bağlı olduğunu değil.
## Bilmeniz gerekenler
- `patch` çalıştırma bitini taşımaz: `chmod +x yayinla.sh derle-kapisi.sh`.
- 08 hemen uyarır: CHANGELOG 3.97.0, derlenen sürüm 3.99.0.
- 01–23, 25–28 yamaları bu ağaçta uygulanmış durumda. **24 (`24-github-surum-karari.patch`) yeniden üretildi:** taban = 24 ve 25 geri alınmış hal; yama bu tabanda bayt bayt doğru uygulanıyor. Canlı ağaçta 24, 25'in üstünde olduğu için düz ters dry-run tek başına yetmez: önce 25 geri alınır, sonra 24 ters uygulanır. `uygula.js --durum` 24'ü hâlâ KAPALI gösterir (üst üste binme sınıflaması kısıtlı); bu bir kod hatası değil, aracın bilinen sınırlamasıdır. Yamaların üst üste bindiği yerlerde salt `patch --dry-run` güvenilir sınıflandırma değildir. `node yamalar/uygula.js --durum` ve imza-kapısı kullanın; yamaları ikinci kez elle uygulamayın.
- 17 zsync'i çalışırken `zsync` ikilisini arar; yoksa tam indirme yolu izlenir (davranış eskisiyle aynı).
- 05 ve 09 yerelde koşturulamadı (Actions, minisign).
- 15, `testler/bozma/` dizinini oluşturur; `python3` gerektirir (yerelde var,
  üretim imajında yok — bozma testi zaten yalnız geliştirme aracı).
## v3.104–v3.106 — boşta devir, çalışma zamanı Electron, ayrı kanal (yama 29)
- **29-bosta-devir-ve-calisma-zamani.patch** (2851 satır, 15 dosya): taban = bu
  yığından sonraki ağaç (`arena-ai-appimage.sh` 357.716 bayt,
  md5 `9e1c8c815e155d5897dbc0fee0af5cb0`). Uygulandıktan sonra dosyalar canlı
  ağaçla **bayt bayt aynı** (kopya tabanda `patch -p1` + `cmp` ile doğrulandı).
- **v3.104 boşta devir:** güncelleme arka planda kurulur; uygulama 60 sn boşta
  kalınca (ve giriş/yardım penceresi kapalıyken) yeni sürüme geçilir. Yeni süreç,
  eski süreç çıkana kadar başlatılmaz; çerezler önce diske yazılır.
- **v3.105 çalışma zamanı Electron:** GitHub'dan sürüm + `SHASUMS256.txt` sha256 →
  zip `~/.local/share/arena-ai/guncelleme/electron/<sürüm>/` altına doğrulanıp
  açılır → AppImage'ın uygulama dizini oraya kopyalanır → `KULLAN` işareti →
  devirde `<dizin>/electron <dizin>/app` çalışır. AppRun `KULLAN`'ı okur;
  işaret paket içindekinden yeni değilse ya da ikili açılmıyorsa paket içi
  Electron'a düşer. **Yeniden derleme gerekmez.**
- **v3.106 ayrı kanal:** Electron sürümü artık `ARENA_ELECTRON_REPO` (varsayılan
  `electron/electron`) üzerinden okunur. Önceden uygulama deposunun etiketi
  kullanılıyordu: kendi deponuza `v3.100.0` koyunca 45.4.1'den eski sayılıyor ve
  çalışma zamanı yükseltmesi hiç tetiklenmiyordu. Kapatmak için
  `ARENA_ELECTRON_REPO=kapali`. `--appimage-info` çıktısı `e-kanal` satırını verir.
- Yeni testler: `electron-sha-test` (11), `electron-devir-test` (32),
  `electron-devir-gercek` (6), `electron-canli-guncelleme` (11),
  `guncelleme-devir-zincir-test` (37; kanal ayrımı ölçümleri dahil).
  Canlı test indirme + doğrulama + kurulum + devir zincirini gerçek Electron'la ölçer.
- FUSE'suz ortam (konteyner/sandbox): gerçek testler AppImage'ı
  `--appimage-extract` ile açar ve `AppRun` üzerinden koşar (`APPIMAGE` o yola
  verilir). FUSE varken eskisi gibi doğrudan çalışır.
- **`DURUM.json` güncellenmedi:** 29 elle üretildi; `uygula.js --durum`
  `arena-ai-appimage.sh` için sapma gösterebilir — beklenen durum, bozulma değil.

## v3.107 — yerel depo kanalı, minisign'siz imzalama, hızlı BLAKE2b (yama 30)
- **30-yerel-depo-ve-hizli-blake2b.patch** (~2.2 bin satır, 14 dosya): taban =
  01–29 uygulanmış ağaç (`arena-ai-appimage.sh` 382.276 bayt). Uygulandıktan
  sonra dosyalar canlı ağaçla **bayt bayt aynı** (`patch -p1` + `cmp` ile
  doğrulandı). Yeni dosyalar: `guncelleme/imzala.js`,
  `testler/yerel-yayin-test.sh`.
- **Neden:** bu ortamda **uzak (GitHub) arena deposu YOK**; güncelleme yalnız
  yerel klasörden (`~/.local/share/arena-ai/guncelleme`) dağıtılıyor. Ama
  yayın betiği zsyncmake + minisign istiyor, `--taban` zorunlu tutuyordu:
  tek komutla paket üretmek imkânsızdı.
- **`guncelleme-yayinla.sh` iki kip:** `--taban URL` = uzak (delta + zsyncmake
  zorunlu); `--taban` YOK = **yerel depo** (delta yok, zsyncmake/minisign
  gerekmez, `--depo[=DIR]` verilmezse varsayılan klasör). Uzak kipte zsyncmake
  yoksa açık hata: "yerel depo yeterliyse --taban VERMEYİN".
- **minisign ikilisi olmadan imza:** `guncelleme/imzala.js` minisign uyumlu
  Ed25519 imzalayıcı/doğrulayıcı (saf Node). Anahtar kimliği **ortak anahtar**
  blob'undan alınır (`pub[2..10]`); gizli anahtarın 2..10 baytları keyid
  DEĞİLDİR (ilk denemede "anahtar kimliği uyuşmuyor" hatası bundandı).
  `guncelleme-imzala.sh` minisign varsa onu, yoksa Node imzalayıcıyı kullanır.
- **BLAKE2b hızı (asıl kullanıcı acısı):** 114 MB AppImage'ın özeti BigInt
  uygulamasıyla **~7 dakika** sürüyordu (0.27 MB/s) — güncelleme donmuş
  görünüyordu. Yeni uygulama 32-bit lo/hi ile **~5 MB/s** (aynı dosya ~20 sn);
  düz Node'da yerleşik `blake2b512` varsa o kullanılır (Electron'da yok,
  BoringSSL). Tek kaynak `guncelleme/blake2b.js`; `cekirdek.js` ve
  `app/main.js` oradan beslenir. `ARENA_BLAKE2B_SAF=1` saf yolu zorlar.
- **`ARENA_GITHUB_REPO` varsayılanı `kapali`:** uzak arena deposu olmadığı
  için GitHub kanalı kapalı doğar; güncelleme yerel depodan okunur. Açmak için
  `ARENA_GITHUB_REPO=owner/repo` ile derleyin.
- **Kanıt (elle, gerçek ikili):** 3.107.0 kurulu + depoda imzalı 3.108.0 →
  günlük `mevcut=3.107.0 yerel=3.108.0 karar=yeni` → **12,6 sn** içinde
  `3.108.0 yerleştirildi … yedek: AppRun.bak` → "60 sn boşta devredilecek" →
  yerleştirilen dosyanın sha256'sı derleme sha256'sıyla **aynı** → çıkarılan
  yeni dosya `surum: 3.108.0`. (Eski 3.106.0 ile aynı akış 200 sn'de
  bitmiyordu: BigInt özeti.)
- **Yeni test `yerel-yayin-test.sh`** (hepsi.sh'a kayıtlı): minisign/zsyncmake
  olmadan 1 MB sahte paket üretir; 5 dosya + .zsync YOK + manifest electron
  alanı; Node tarafında `akis.js` ile depo kabul / kurcalanmış manifest ret;
  uzak kipte zsyncmake yoksa açık hata. `yayin-test.js` 9/9 (yerel kip ölçümü
  dahil), `electron-canli` 11/11 (kanal ayrımı sonrası günlük deseni).
- **DURUM.json yine güncellenmedi:** 30 elle üretildi.

## v3.109–v3.111 — devir sağlamlaştırma + elle-denetim + kanal kaldırma (yamalar 31/32)
- **v3.109 (31'in tabanına gömülü, ayrı yama yok — derleme+test ile kanıtlı):**
  `dialog` içe aktarımı eksikliğinin ölçülmüş çökmesi düzeltildi; gizli/küçültülmüş
  pencerede 60 sn eşiği atlanır (anında devir) ve pencere durumu
  (`devir-durum.json`) devirle taşınır; `--yayinla` bayrağı derlemeye bağlandı
  (kopuk döngü kapandı). Derleme 3.109.0 (109 MB) + depo yayın kanıtlı.
- **v3.110 — yama 31:** Elle "Güncellemeleri denetle" beklemesiz atomik kurulum
  (`elle-denetim-beklemesiz-test.js` 14/14; eski ağaçta 4/14 KIRIK).
- **v3.111 — yama 32:** GitHub uygulama kanalı silindi (32). Canlı kanıt:
  izole HOME'da açılış → Electron 45.5.0 ağdan indirildi/kuruldu → devir
  ("uygulama başladı (3.111.0, Electron 45.5.0)"); günlükte GitHub uygulama
  satırı yok. Gerçek depo 3.111.0 ile yayınlandı.
- **`electron-devir-gercek-test.sh` düzeltildi (yama 32 kapsamı):** ana süreç
  filtresi `resources/app` ölçütü DeepAI'ın kendi `deepai-code` sürecini
  eşleştiriyordu (ölçüldü: `/tmp/.mount_DeepAI…/deepai-code …/app.asar/…`);
  ölçü artık izole kullanıcı dizinindeki `$HEDEF/electron` binary'si + `--type=`
  yokluğu. **6/6.**

## Kapsam dışı
03, 07, 11–16 numaralı tasarım maddeleri: `TASARIM.md`.

## Drive aynası (yama 32 sonrası kanal 2 — bilinçli erteleme, gerekçesiyle)
İndirme tarafı uygulanmış (`ayna_indir_url`, `AYNA_MANIFEST_ID=...` derleme
zamanı); yükleme tarafı yok: yayın yalnız `guncelleme-yayinla.sh` ile YEREL
depoya yazılıyor. Drive'a yükleme kullanıcı kimliği (gdrive/rclone + `ayna`
cihaz onayı) gerektirir; kimliksiz kod "ölçümsüz yeşil" üretirdi (v3.98 kuralı).
Manuelizz yol (kanıtlı değil, adımlar): `guncelleme-yayinla.sh --depo`
çıktısını Drive klasörüne yükle; uygulama `YEREL`'den okur, Drive yalnız
`Kanıt` iken ikinci kaynaktır → Drive'a kopyalama atlanırsa kullanıcı kaybolmaz
(yerel depo ana kanal). Otomasyon için Drive OAuth kimliği temin edilince
`yamalar/33-drive-ayna-yayinla.patch` gerekir (yükleme + doğrulama + testle).
