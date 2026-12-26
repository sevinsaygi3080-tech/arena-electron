# Changelog — Arena AI Electron AppImage

## [3.139.0] — 2026-12-26
### Sürüm artıriyor (v3.139.0)

## [3.138.0] — 2026-12-25
### Sürüm artıriyor (v3.138.0)

## [3.137.2] — 2026-12-24
### Test uyumu ve güncelleme teşhisi düzeltmeleri

## [3.137.1] — 2026-12-24
### Kaynak eşitleme düzeltmesi

## [3.137.0] — 2026-12-24
### Güncelleme teşhisi ve bayat kaynak temizliği

## [3.136.0] — 2026-12-24
### Eski yerel güncelleme kaynağı GitHub kanalını engellemiyor

Kurulu sürümden eski yerel `guncelleme.json` artık hata sayılmıyor; yok sayılıp GitHub Release kanalına bakılıyor.

## [3.135.0] — 2026-12-24
### Güncelleme: güncel sürüm "Güncelleme sorunu" sayılmıyor, durum izleniyor

## [3.133.0] — 2026-12-24
### Temizlik: ayna kalıntıları ve ölü kod kaldırıldı

## [3.132.0] — 2026-12-23
### AYNA kalıntıları tamamen kaldırıldı (yer tutucular, fonksiyon adı indir_url)

## [3.131.0] — 2026-12-23
### Rollback E2E dışında devre dışı (false positive önlendi)

## [3.130.0] — 2026-12-23
### Kod sadeleştirme tamamlandı (ayna kalıntıları kaldırıldı, on-kapı temiz)

## [3.129.0] — 2026-12-23
### Kod sadeleştirme (ayna kalıntıları kaldırıldı)

Drive aynası kod blokları (ayna_acik_mi, ayna_indir, guncelleme_ayna_hazirla,
AYNA_INDIR_UC, Drive ayna denetim dalı) kaldırıldı. Kaynak yalnız GitHub + yerel klasör.

## [3.128.0] — 2026-12-23
### GitHub kanalı retry/backoff

Ağ kesintisinde false negative önlendi: 3 deneme, artan bekleme.

## [3.127.0] — 2026-12-23
### Otomatik rollback (boot counter)

Ardışık 3 başarısız açılışta .bak yedeğine dönülür ve yeniden başlatılır;
başarılı açılışta sayaç sıfırlanır. "Süreç çökerse nöbetçi çalışmaz" sınırını kapatır.

## [3.126.0] — 2026-12-23
### GitHub Release uygulama kanalı geri eklendi

Drive aynası ve yerel klasör yetersiz kaldığında uygulama güncellemesi
GitHub Release asset’inden (sha256 digest doğrulamalı) çekilir. Güncelleme
denetleme işlevi yeniden işlevsel.

## [3.125.0] — 2026-12-23
### Yardım menüsü sadeleştirildi, sürüm bilgisi eklendi

Yardım menüsünden gereksiz teknik öğeler (güncelleme/indirme klasörü) kaldırıldı;
menünün üstünde uygulama sürümü ve Electron sürümü gösteriliyor.

## [3.124.0] — 2026-12-11
### Drive aynası ve yerel depo yayını kullanımdan kaldırıldı

Güncelleme kaynağı artık yalnız GitHub repo + Release. Ayna (Drive) akışı
`ARENA_AYNA_ACIK=false` ile kalıcı olarak kapatıldı; CI'da ayna env'i ve
ayna/yerel-depo testleri kaldırıldı. Kod kalıntısı geri dönüş için bırakıldı.

## [3.123.0] — 2026-12-11
### Çerez aktarımı Firefox WAL'ını da okur (sessiz boş aktarım giderildi)

Ölçülen sürtünme: Firefox çerez veritabanı kilitliyse uygulama yalnız
`cookies.sqlite` dosyasını kopyalıyordu. Aktif profilde güncel çerezler
**`-wal` dosyasında** birikir — canlı ölçüm: bir profilde ana dosya **0 satır**,
ana+wal kopyası **8 satır** dönüyordu. Yani tarayıcı açıkken yapılan aktarım
sessizce boş (ya da bayat) sonuç veriyordu.

Artık kopyaya `-wal` ve `-shm` de girer; SIGKILL artıkları için açılış
süpürmesi bu varyantları da temizler, kopyalar `finally`'de üçüyle birlikte
silinir.

Ölçüm: `cerez-test` WAL bölümüyle genişletildi (sahte WAL'lu profil: arena +
clerk bulundu, alakasız host alınmadı, kopya artığı kalmadı) — Electron
node'uyla **63/63** (sistem node20'de sqlite yoksa bölüm ATLANDI, CI node22'de koşar).

## [3.122.0] — 2026-12-11
### Disk politikası zip'leri de kapsar; Drive aynası manifesti üretilebilir; tag'den otomatik release

Ölçülen boşluklar:
- **Electron zip'leri hiç silinmiyordu** (vault ölçümü: 4 x 119 MB). Disk
  politikası yalnız kurulu kopyaları (electron/<sürüm>/) siliyordu; indirilen
  `electron-v*.zip` dosyaları kalıcı birikti. Artık zip'ler de aynı kurala
  girer: KULLAN sürümü + bir önceki (geri dönüş yedeği) tutulur, daha eskiler
  7-gün kuralıyla silinir.
- **Drive aynası manifesti üretilemiyordu**: ayna `paket_id`/`paket_imza_id`
  şart koşuyordu ama hiçbir araç yazmıyordu (elle JSON + imza gerekiyordu);
  ayna bayat kaldı. Artık `PAKET_ID`/`PAKET_IMZA_ID` ile imzalama üretiyor;
  yarım/geçersiz kimlik reddediliyor. `guncelleme-yayinla.sh --ayna` Drive
  adımlarını yazar.
- Yerel depo **3.111.0 manifestinde takılıydı**; 3.121.0'a tazelenip
  uygulamanın kendi doğrulayıcısıyla sınandı.
- Release elle adımlarla (artifact indir → release aç → asset yükle → digest
  doğrula) yapılıyordu; artık CI tag koşusu bunu otomatik yapıyor
  (idempotent, digest denetimiyle). AYNA kimlikleri repo `vars` ile
  derlemeye gömülebilir (verilmezse ayna kapalı — mevcut davranış).

Ölçüm: `ayna-paket-test` 10/10 · `disk-politika-test` zip kurallarıyla genişletildi · imzalı yerel paketle uçtan uca (bildirim → HEMEN devir → geometri → döngü koruması).

## [3.121.0] — 2026-12-10/11
### Çalışırken "Güncelleme var" uyarısı; tıklayınca sessiz güncelleme + pencere yeniden açılır

Ölçülen boşluk (kullanıcı gözlemi): "diğer uygulamalarda çalışırken sadece bir
güncelleme var uyarısı veriyor; seçince/tıklayınca sessizce güncelliyor, sonra
uygulama penceresi kısa süreliğine kapanıp açılıyor". Bizde:
- masaüstünde "güncelleme var" uyarısı **yoktu**; bildirim yalnız kurulum
  bittikten sonra çıkıyordu,
- tıklama `guncelleme_yeniden_baslat()`'ı çağırıyordu → pencere **geometrisi
  (konum/boyut) korunmadan** açılıyordu,
- Electron çalışma zamanı kanalında tıklanabilir bildirim hiç yoktu.

v3.121.0:
1. **Tek, tıklanabilir "Güncelleme var: sürüm X" bildirimi** — kurulumdan
   *önce* çıkar (yerel klasör, Drive aynası ve Electron kanalı).
2. **Tıklama → kurulum tamamlanır → hemen devir**: 60 sn boşta bekleme olmaz;
   yeni süreç penceresi eski geometriyle açılır ve `.bak` geri dönüşü korunur.
3. **Periyodik denetim** (30 dk): uygulama çalışırken yeni sürüm varsa uyarı
   çıkar (eskiden yalnız açılışta denetleniyordu).
4. **Tekrar kurulum koruması**: periyodik denetim aynı sürümü her seferinde
   yeniden kurmasın (her kurulumda 100+ MB yeniden yazma).

### Canlı ölçüm sırasında bulunan ve düzeltilen iki ürün hatası

**A. Yeniden başlatma döngüsü.** Paket sürümü çalışan sürümle uyuşmazsa
kur → devir → aynı sürüm → kur → devir… sonsuz döngü. Ölçüldü (canlı deneme):
paket 3.122.0, çalışan 3.121.0 → her açılışta yeniden kurma. Artık kalıcı
kurulum işareti (`~/.local/state/arena-ai/guncelleme-kuruldu.json`) tutulur;
uyuşmazsa döngü engellenir ve kullanıcıya sebep yazılır.

**B. Devir sonrası yeni örnek sessizce ölüyordu.** Ölçüldü: devir sonrası yeni
örnek "çekmece oluşturuldu" logundan sonra ~6 sn içinde kayboluyordu; stderr
`/dev/null` olduğu için sebep görünmüyordu. İki düzeltme:
- devir sonrası stdout/stderr artık `~/.local/state/arena-ai/devir-sonrasi.log`
  dosyasına yazılır (kör nokta kapandı),
- **tek-örnek kilidi**: yeni örnek eski örnek kilidi bırakmadan başlarsa
  sessizce çıkıyordu → "yeni sürüm açılmadı" → geri dönüş → güncelleme
  uygulanmıyordu. Artık devir yolunda kilit alınamazsa 20 sn bekleniyor.
  Ölçüm: "tek örnek: devir sonrası kilit 10 sn sonra alındı".

Ölçümler: yeni `guncelleme-bildirim-test` **42/42** · canlı uçtan uca deneme
(gerçek AppImage, imzalı 3.122.0 paketi): bildirim kurulumdan önce çıktı, tek
bildirim çıktı, tıklama → "HEMEN devir (boşta bekleme yok)" → yeni süreç →
"devir: pencere durumu geri yüklendi (1280x696)" (geometri korundu) · döngü
koruması çalıştı · tek-örnek beklemesi çalıştı · `--tani-guncelleme` teşhis
bayrağıyla tıklama programatik olarak ölçülebiliyor.

## [3.120.0] — 2026-12-10
### Beyaz pencere nöbetçisi: görünür ama içerik çizilemezse otomatik XWayland düşüşü

Ölçülen hata (kullanıcı makinesi, KDE+Wayland, Intel HD 3000 + AMD HD 6400M):
v3.119.0'da pencere görünür oluyor, sayfa yükleniyor (günlükte yükleme hatası
yok) ama içerik **beyaz** kalıyordu. Aynı uygulama Xvfb/X11 altında arena.ai'yi
tam yüklüyor (başlık ölçüldü), `ARENA_XWAYLAND=1` ile de açılıyor. CDP ölçümü:
sayfa başlığı geldi ama `Page.captureScreenshot` 100+ sn yanıt vermedi.

Mevcut arka uç düşüşü yalnız "pencere hiç görünmezse" bakıyordu — bu sınıfı
kaçırıyordu. v3.120.0 bunu genişletir:
- İlk yükleme bitince (+2,5 sn) iç yüzey `capturePage` ile yakalanır (4 sn
  zaman aşımı). Yakalama zaman aşımı **veya** bitmap ≥ %99,9 beyazsa düşüş
  tetiklenir; ölçülemeyen bitmap tek başına tetiklemez.
- Düşüş kalıcı işaret yazar (`~/.local/state/arena-ai/arka-uc-xwayland.isaret`);
  sonraki açılışlar doğrudan X11 kullanır. `ARENA_WAYLAND=1` işareti ezer.

Ölçüm: `arka-uc-test` **40/40** (yeni beyaz-ölçüm denetimleriyle).

## [3.119.0] — 2026-12-10
### Electron sabiti 45.6.1 → 45.7.0; sürüm nöbetçisi ürünle aynı kaynağı okuyor

**1. Gömülü Electron güncellendi: 45.6.1 → 45.7.0** (resmi `SHASUMS256.txt`:
`12d485d7…e768d`). Derleme bu sha'yı `sha256sum -c` ile doğrular; uymazsa durur.

**2. Nöbetçi artık GitHub'ı okuyor (ölçülen kaynak ayrılığı).** `scripts/electron-surum.js`
yalnız npm `latest` okuyordu; uygulamanın çalışma zamanı kanalı ise GitHub
`releases/latest` okuyor. İkisi ayrışınca nöbetçi "GÜNCEL" derken ürün kanalda
yeni sürüm görüyordu (ölçüldü: npm=45.6.1, GitHub=45.6.2). Artık:
- karar kaynağı **GitHub** (ürünle aynı); npm yalnız bilgi amaçlı basılır,
- GitHub ölçülemiyorsa **"GÜNCEL" denmez** (çıkış 2 — ölçülemedi ≠ güncel);
  npm daha yeniyse çıkış 1 ile eskime kanıtı verilir,
- `--guncelle` resmi `SHASUMS256.txt`'ten sha'yı doğrulayıp sürüm+sha çiftini
  yazar; sha doğrulanamazsa hiçbir dosya değişmez.

**3. Çürümüş Dockerfile varsayılanları düzeltildi.** `ARG ELECTRON_VERSION=45.4.1`
(sha ise 45.6.1'indi) aylardır uyumsuzdu; build-arg verilmezse derleme yanlış
çiftle düşerdi. Artık dördü tek kaynaktan güncelleniyor ve test kilitliyor.

Ölçüm: `electron-surum-test` **24/24** (pin güncellemeden önce tam 1 kırmızı:
"Dockerfile sürüm varsayılanı sabitle AYNI — docker=45.4.1 sabit=45.6.1";
güncellemeden sonra 24/24). Nöbetçi güncel pinle: `github son: 45.7.0 / GÜNCEL`
(çıkış 0). `electron-sha-test` **14/14**.

## [3.118.0] — 2026-12-08
### Test altyapısı: iki gerçek E2E testi artık ÜRÜNÜ ölçüyor (ölçüldü)

Uygulama davranışı DEĞİŞMEDİ — bu sürüm, testlerin ölçtüğünü kanıtlamasını
sağlar. Üç test bu makinede ya kırmızıydı ya da hiç koşmuyordu:

| Test | Önce | Sonra |
|---|---|---|
| `electron-devir-gercek` | 3/6 (kırmızı) | **6/6** |
| `electron-canli` | 0/7 + çıkış 124 (zaman aşımı) | **11/11** |
| `gercek-selftest` | `ATLANDI` (hiç ölçmüyordu) | **8/8** (152 kontrol) |

**1. Sürüm sürüklenmesi (asıl hata).** İki E2E testi hedef Electron sürümünü
SABİT `45.5.0` yazıyordu. Paket içi Electron v3.116'da `45.6.1` olunca:
- `electron-devir-gercek`: `KULLAN=45.5.0` < paket `45.6.1` → AppRun **doğru**
  davranıp PAKET Electron'unu kullandı; test bunu "kırık" sandı.
- `electron-canli`: kurulu `45.6.1` == kanaldaki `45.6.1` → kanal "yeni sürüm
  yok" dedi, zincir hiç başlamadı; test kendi sabitini bekleyip zaman aşımına düştü.
Yani testler ÜRÜNÜ değil kendi sabitini ölçüyordu. Sürümler artık ÖLÇÜLEREK
türetilir (`testler/e2e-yardimci.sh`): kasadaki zip'ler + kanalın (npm) okuduğu sürüm.

**2. Ölçüm yönü fixture ile kuruluyor.** Bugün paket içi Electron kanaldaki en
yeni sürüme EŞİT; "kullanıcı katmanı daha yeni" yönü gerçek binary'lerle
ölçülemez. Bu yüzden test **eski Electron'lu fixture AppImage** ister (güncel
kaynaktan, `ELECTRON_SURUM=45.6.0`): `output/eski-appimage/ArenaAI-x86_64.AppImage`
ya da `ARENA_ESKI_APPIMAGE`. Fixture yoksa test sessizce yeşile DÖNMEZ; eksik
ön koşulu ve üretim komutunu yazıp çıkış 1 verir.

**3. `gercek-selftest` gerçekten koşuyor.** Test yıllarca `ATLANDI` diyordu
(electron aranmıyordu). Electron adaylarına çalışma zamanı kurulumu eklendi
(`~/.local/share/arena-ai/guncelleme/electron/<sürüm>/electron`). Koşunca iki
gizli hata ortaya çıktı:
- uygulama `require('./guncelleme-cekirdek.js')` ediyor ama test bu modülleri
  kopyalamıyordu → uygulama DAHA YÜKLENİRKEN düşüyordu; stderr `/dev/null`
  olduğu için sebep görünmüyordu ("kanıt koşusu düştü"). Modüller artık her
  koşuda kopyalanıyor, stderr hata anında basılıyor.
- sha256 bozma hedefi `main.js`'te değil, v3.105'te taşındığı
  `guncelleme-io.js`'te; test "hedef bulunamadı" ile kırmızıydı. Bozma artık
  hedef dosya seçebiliyor (`BOZMA_HEDEF`).

**4. E2E bütçesi.** `hepsi.sh` E2E testlerine 300 sn veriyordu; canlı güncelleme
(doğrula + kur + 60 sn boşta devir) 124 ile düşüyordu. E2E için
`ARENA_E2E_TIMEOUT` (varsayılan 900 sn).

**5. `app/indirme-yonetici.js` üründe ESKİ kopyaydı (ölçülen ürün hatası).**
Paketleme, modülü `arena-ai-appimage.sh` içindeki `INDIRMEYONETICI` heredoc'undan
üretir; depodaki `app/` kopyası ise testlerin okuduğu dosyadır. İki kaynak
sürüklendi:

| Dosya | Bayt | "menüden seçilen indirme klasörü" bloğu |
|---|---|---|
| betik heredoc'u (PAKETLENEN) | 12142 | **YOK** |
| `app/indirme-yonetici.js` (test edilen) | 12600 | var |

Sonuç: kullanıcı menüden indirme klasörünü seçiyor, `main.js` ayarı
`~/.local/share/arena-ai/indirme-klasoru.json` dosyasına yazıyor, ama indirme
yöneticisi bu dosyayı **hiç okumuyordu** → indirmeler seçilen klasöre değil
XDG/İndirilenler'e gidiyordu. `indirme-yonetici-test` 16/16 yeşildi, çünkü
paketlenmeyen kopyayı ölçüyordu.

Düzeltme: `app/indirme-yonetici.js` de artık **üretilen** dosya
(`testler/kaynak-esitle.js` heredoc'tan üretir); `kaynak-test` bayt farkı
kalırsa kırmızı; C2 (paket birebirlik) artık **paketlenen tüm JS dosyalarını**
kaynakla karşılaştırıyor. Yeni davranış testleri: seçilen klasör XDG'yi
geçersiz kılıyor, bozuk ayar dosyası ve var olmayan klasör sessizce yok
sayılıyor (`indirme-yonetici-test` 16 → **19/19**).

**6. Canlı güncelleme testi ile ürün FARKLI KAYNAKTAN okuyordu (ölçüldü).**
`electron-canli` hedefi `npm view electron version` (npm `latest` etiketi) ile
seçiyordu; ürün ise GitHub `api/repos/electron/electron/releases/latest`
adresini okuyor. İkisi ayrıştığında test, ürünün hiç hedeflemediği sürümü
beklediği için YANLIŞ KIRMIZI veriyordu.

| Kaynak | Sürüm |
|---|---|
| npm `latest` (testin okuduğu) | 45.6.1 |
| GitHub releases/latest (ÜRÜNÜN okuduğu) | 45.6.2 |

Ölçüm: aynı geçici dizinde uygulama günlüğü "Electron 45.6.2 kullanıcı
dizinine kuruldu" → "boşta devir — yeni sürüm başlatıldı" → yeni süreç
`Electron 45.6.2` ile açıldı. Yani zincir ÇALIŞIYORDU, test 3/11 diyordu.
Artık test ürünle AYNI kaynaktan okuyor (`e2e_kanal_electron_surumu`; npm
yalnız yedek) → **11/11** (hedef 45.6.2).

Ayrıca bir iddia ölçümle gevşetildi: "kanal yeni sürümü gördü" satırı,
önbellek isabetinde tekrar yazılmıyor (ürün kurulmuşken günlükte yoktu).
İddia artık "görüldü **ya da** kuruldu" — zayıflatılmış değil, ürünün
gerçek davranışına uydurulmuş; geri kalan 10 ölçüm zinciri uçtan uca sınıyor.
**Kırma ölçümü (yeni):**
- Ayar bloğu heredoc'tan çıkarıldı → üretilen dosya + `indirme-yonetici-test`
  **18/19** (yalnız öncelik testi kırmızı, doğru davranış).
- `app/indirme-yonetici.js`'e tek bayt eklendi → `kaynak-test` **14/15**
  ("app 12609 bayt, kaynak 12599") — sürüklenme bir daha sessiz kalamaz.
- C2, düzeltme öncesi derlemeye karşı: **93/94** — tek kırmızı
  "paketlenen indirme-yonetici.js kaynakla BİREBİR AYNI — 12599 vs 12142".
**Kırma ölçümü** (testlerin gerçekten ölçtüğünün kanıtı):
- Sahte kasa: `electron-v45.6.2-linux-x64.zip` adıyla **45.4.1** zip'i kondu →
  `electron-devir-gercek` **3/6**: günlük "Electron 45.4.1" diyor, beklenen
  45.6.2 → sürüm iddiası totoloji değil.
- Fixture yerine gerçek sürüm verildi → devir testi "kasadan YENİ zip yok"
  deyip çıkış 1; canlı test "yükseltme yolu YOK" deyip ATLANDI (sessiz yeşil yok).
- Selftest bozma kanıtı: `pencere oluştu` bozması yakalandı + güncelleme
  sha256 bozması yakalandı (8/8).

Ölçüm: `ARENA_E2E=1 bash testler/hepsi.sh` → **53/53 yeşil** (E2E dahil).
## [3.117.0] — 2026-12-07
### Bakım sürümü: varsayılan arka uç yerel Wayland (ölçüldü)

**1. Varsayılan pencere arka ucu: XWayland → YEREL WAYLAND** — eski varsayılan
Wayland oturumlarında bile XWayland'i (X11) zorluyordu; gerekçe "KDE'de
pencere açılmadan süreç kapanıyor" gözlemiydi (güncel olmayan Electron'dan).

ÖLÇÜM (bu makine, KDE+Wayland, Electron 45.6.1):

| Ölçüm | XWayland | Yerel Wayland |
|---|---|---|
| Probe (pencere+çekmece), 12 sn | yaşadı, açıldı | yaşadı, açıldı |
| Pencere yüzeyi | X11 (xwininfo'da var) | **Wayland** (X11 ağacında YOK) |
| Çekmece (SNI) | kayıt oldu | kayıt oldu |
| Gerçek uygulama, izole profil, 30+ sn | — | yaşadı, çökme yok |
| --selftest | 152/152 | 152/152 |

Eski gözlem YENİDEN ÜRETİLEMİYOR. Varsayılan artık yerel Wayland (ölçekleme,
XWayland kusurları yok). Korumalar:
- **ARENA_XWAYLAND=1** → eski XWayland kipine kaçış (her şeyin üstünde).
- **ARENA_WAYLAND=1** → Wayland zorla (eski davranış korundu).
- **Düşüş nöbetçisi**: pencere 10 sn içinde HİÇ görünmezse tek seferlik
  XWayland düşüşü (`yeni_sureci_baslat` kalıbı; çocuk süreçte ARENA_XWAYLAND=1
  kurulur → döngü yok). Kapsam sınırı: süreç ÇÖKERSE bu nöbetçi çalışamaz
  (XWayland varsayılanında da aynıydı — regresyon değil).
- Tek karar noktası `arka_uc_karari()` (SAF fonksiyon); `--tani` arka ucu
  merkezi karardan gösterir.

Ölçüm: `arka-uc-test` **25/25** — karar matrisi (Wayland/X11/ne X ne
Wayland/kaçış önceliği) + düşüş kararları + kaynak sözleşmesi. Ayırt
edicilik: 3 kırma ölçümünde test kırmızı.
ÖLÇÜLEN YANLIŞ POZİTİF (ilk derleme): pencere 2,5 sn'de görünürdü ama 'show'
olayı dinleyici bağlanmadan kaçtı → nöbetçi yanlış ateşlenip XWayland'e
döndü. Görünürlük yoklamayla (1 sn) + karar anında `isVisible()` ile izlenir;
gerçek koşuda yeniden doğrulandı (pencere görünür, düşüş yok).

## [3.116.0] — 2026-12-07
### Bakım sürümü: Electron nöbetçisi artık ölçüyor, varsayılan dal güncel

**1. Electron sürüm nöbetçisi BOZUKTU (ölçülen hata)** — nöbetçinin regex'i
`ELECTRON_SURUM="${ELECTRON_SURUM:-<sabit>}"` biçimini arıyordu; betik artık
varsayılanı ayrı bir değişkende tutuyor (`ELECTRON_SURUM_VARSAYILAN="45.4.1"`)
→ regex **değişken adını** yakalıyor, karşılaştırma yapılamıyor, nöbetçi HER
koşuda "ölçülemedi" (çıkış 2) diye **yanlış alarm** veriyordu. Amaç ise
"güvenlik yaması sessizce beklemez" idi.
Ölçüm: yerel koşu "sabit: $ELECTRON_SURUM_VARSAYILAN … karşılaştırma yapılamadı"
(çıkış 2) → düzeltme sonrası "sabit: 45.4.1 (ELECTRON_SURUM_VARSAYILAN) npm son:
45.6.1 / ESKİ — 45.6.1 mevcut" (çıkış 1 = gerçek bulgu).

**2. Electron sabiti 45.4.1 → 45.6.1** — nöbetçinin bildirdiği bulgu
**uygulandı** (resmi `SHASUMS256.txt`'ten: `c0970f34…f6a3c`). Artık:
- gömülü Electron, çalışma zamanı güncellemesinin kullandığı 45.6.1 ile
  **tutarlı** (daha önce uygulama 45.4.1 gömülü, güncelleme 45.6.1 idi),
- nöbetçi "GÜNCEL — yapılacak bir şey yok" diyor (çıkış 0) → döngü kapandı.

**3. `electron-sha-test` artık sabitlenmiş sürümü değil MEKANİZMAYI ölçüyor** —
sürüm ve sha betikten okunuyor; pin güncellenince test kendiliğinden yeni
sabiti ölçüyor (eskiden "45.4.1" metnine bakardı). Ölçüm: 14/14.

**4. Deponun varsayılan dalı `main` yapıldı** — ÖLÇÜLEN BOŞLUK: varsayılan dal
`sevinsaygi3080-tech-push-arena-electron` (eski, cc499f37) idi → **zamanlanmış**
işler (günlük kanarya, haftalık Electron nöbetçisi) **eski kod** üzerinde
koşuyordu; sürüm sayfasındaki "Source code" bağlantısı da eski dalı gösteriyordu.
Ölçüm: nöbetçi koşusu `head_sha=cc499f37` (main değil) → düzeltildi.

## [3.115.0] — 2026-12-07
### Bakım sürümü: Google girişinin ölü ucunda bırakılmıyor — çalışan yol uygulama içinden

**1. Google girişi ölçüldü (üç kip) ve ÇALIŞAN yol bulundu**
- Varsayılan (KİMLİKSİZ), `ARENA_CHROME_TAKLIDI=1` ve `ARENA_SADE=1` kipleri:
  üçünde de Google **RED** → "Couldn't sign you in" (gömülü tarayıcı politikası).
- arena.ai'ye erişim: her iki UA kipinde **sorunsuz** (bot duvarı YOK).
- Clerk modalı **"Continue with Google"** ve **"Continue with email"**
  düğmelerini **İKİSİNİ** birden içeriyor → **e-posta yolu çalışıyor**.
- Doğrudan URL **yok**: `/sign-in`, `/sign-up`, `?sign-in=true`, `?modal=sign-in`
  → dördü de ölü sayfa. Modal yalnız "Log In" düğmesine tıklanınca açılıyor.

**2. "E-posta ile giriş" eylemi** — kullanıcıyı Google'ın ölü ucuna
sürüklemek yerine çalışan yol uygulama içinden açılıyor:
- `email_giris_ac()`: "Log In" → (Clerk modalı) → "Continue with email" → e-posta
  formu. Bulunamazsa **açıkça** bildirilir (sessiz hata yok).
- Erişim noktaları: çekmece menüsü, Yardım menüsü, rehber sayfasındaki düğme
  (`arena-yardim:eposta`).
- Google reddi anında kullanıcıya **bildirim** veriliyor: "çalışan yol: e-posta".

Ölçüm: `giris-yolu-test` **25/25** — düğme seçimi **sahte DOM üzerinde gerçek
tıklama** ile ölçülüyor (metin taraması değil); akış sırası ölçülüyor; menü
erişilebilirliği ölçülüyor. Ayırt edicilik: 3 kırma ölçümünde test kırmızı
(yanlış düğme / e-posta adımı atlanmış / menü öğesi devre dışı).

**Uçtan uca (canlı site, uygulamanın gerçek kodu):**
| | görünür e-posta alanı | Clerk modalı |
|---|---|---|
| akıştan önce | 0 | yok |
| akıştan sonra | **1** | **var** ("Continue with Google OR … Continue with email") |

**3. Kaynak kaybı kapatıldı** — ÖLÇÜLEN OLAY: `app/main.js` **üretilen** bir
dosyadır (kaynak = `arena-ai-appimage.sh` heredoc'u). app/main.js üzerinde
yapılan düzenlemeler `kaynak-esitle.js` çalıştırınca **siliniyordu**; v3.115
geliştirmesinde altı düzenleme bu yüzden kayboldu (ölçüm: test "kaynaktan
tik_betigi/email_giris_ac ayıklanamadı" diye kırmızı verdi — kayıp sessiz
kalmadı). Yeni araç: **`testler/kaynak-geri-yaz.js`** (app/main.js →
heredoc). Artık düzenleme kalıcıdır.

**4. `kaynak-yardimci.js` hatası düzeltildi** — `islev()` ayıklarken
`async` anahtarını düşürüyordu → sandbox'a konan async işlev "await is only
valid in async functions" ile çöküyordu. Ölçüldü ve düzeltildi.

## [3.114.0] — 2026-12-07
### Bakım sürümü: görünmez çekmece artık "başarılı" sayılmıyor

**1. Çekmece GÖRÜNÜRLÜĞÜ ölçülüyor** — ÖLÇÜLEN BOŞLUK: Electron'da
`new Tray()` **hata atmasa bile** çekmece masaüstünde **görünmeyebilir**.
Linux'ta çekmece, masaüstünün StatusNotifier (SNI) sunucusuna kayıt olur;
sunucu yoksa (GNOME'da AppIndicator eklentisi yok, tepsi kapalı DE'ler)
kayıt olamaz.

ÖLÇÜM (bu makine, Electron 45.6.1, `dbus-run-session` ile izole oturum):

| Oturum | `new Tray()` | Kayıt | Simge |
|---|---|---|---|
| SNI sunucusu VAR (KDE) | oluştu | var | **görünür** |
| SNI sunucusu YOK (izole) | **hata atmadı** | yok | **yok** |

Sonuç: eski kodda ikinci halde `cekmece` nesnesi VAR sayılıyordu → pencere
kapatılınca gizleniyordu → çekmece zaten görünmediği için kullanıcı
**uygulamaya ulaşamıyordu** (sessiz + geri dönüşsüz erişilemezlik).

DÜZELTME (ölçüm kararı dinliyor):
- `sni_sunucu_var_mi()` **saf** fonksiyon → ağ/oturum olmadan birim testi.
- DBus SNI sunucusu yoksa → çekmece "görünmez" sayılır:
  - pencere kapatılınca **gizlenmez** (normal kapanış),
  - "Gizle" komutu **gizlemez**, bunun yerine bildirim gösterir,
  - kullanıcıya çekmece ipucu bildirimi gösterilir.
- **Ölçülemezse** (dbus-send yok / oturum yok) → mevcut davranış korunur ve
  durum günlükte "ölçülemedi" diye yazılır (sessiz yeşil yok).
- `--tani` ve `--destek-bilgisi` çıktısına **"Çekmece görünürlüğü"** satırı
  eklendi (SNI sunucusu var / yok / ölçülemedi).

Ölçüm: `cekmece-test` **19/19** — saf karar (KDE/freedesktop/LXQt/yok/boş/
ölçülemedi) + **gerçek izole oturum ölçümü** (`dbus-run-session` altında SNI
sunucusu yoktur → karar "yok") + kaynak sözleşmesi (guard'lar yerinde).

**2. İki ölçüm hatası düzeltildi** — `sni_sunucu_var_mi` ilk yazımda modül
düzeyindeki `SNI_SUNUCU_DESENI` sabitine bağlıydı; testteki sandbox'a sabit
eklenmeden "ReferenceError" ile **kırmızı** verdi (uygulama hatası değil,
test kendi hatasını gösterdi). Ayrıca heredoc → `app/main.js` üretiminde
son boş satır kaybolunca dosya 1 bayt eksik kapanıyordu; kaynak-eşitlik
ölçümü bunu yakaladı (`kaynak-test` 11/11).

## [3.113.0] — 2026-12-06
### Bakım sürümü: tek kaynak sürüm kilidi, modüler çekirdek, tek disk politikası
Bu sürüm yeni özellik eklemiyor: **sürüklenme (drift) ve sızıntı** kaynaklarını
kapatıyor. Her madde ölçümle doğrulandı; hiçbiri "olsa iyi olur" değil.

**1. Sürüm tek-kaynak kilidi** — ÖLÇÜLEN SÜRÜKLENME: `BETIK_SURUM` ve
`CHANGELOG` 3.112.0 iken `app/package.json` **3.99.0** kalmıştı (10 sürüm geri).
Artık üçü birebir eşit olmak zorunda; `surum-test` §1b bunu ölçer ve
karşılaştırma **sözlüksel değil semver** (`beta.10 > beta.2` tuzağı kapalı).
Diskriminatif kanıt: `app/package.json` geçici olarak 3.99.0 yapıldığında 22/23
(`✘ app/package.json sürümü BETIK_SURUM ile eşit (3.112.0) app=3.99.0`),
geri alındığında 23/23. `on-kapi-test` de sözlüksel karşılaştırmadan semver'e
geçti.

**2. Önceden BOZUK üç test düzeltildi** (temiz HEAD'de `git stash` ile
doğrulandı — bunlar bu sürümün ürünü değil, gizli kalmış kapı arızalarıydı):
- `guncelleme-geri-donus-test` üretim kabuğundaki `mv` + `exec` **komşuluğunu**
  arıyordu; üretim `.geri-donus` işaretini araya yazdığı için kalıcı kırmızıydı
  → **anlamsal sıra** denetimine çevrildi (mv var, exec var, mv önce).
- `devir-test` / `guncelleme-devir-zincir-test` kabuğu **3 argümanla** çağırıyor,
  üretim ise 4 (`<pid> <hedef> <yedek> <isaret>`) bekliyordu → `isaret` argümanı
  eklendi. Sonuç: 19/19, 37/37, 56/56.

**3. Kapı sağlamlaştırma** — `testler/hepsi.sh` her teste **zaman aşımı**
uygular (`ARENA_TEST_TIMEOUT`, varsayılan 300 s; asılma artık "sessiz yeşil"
değil `BAŞARISIZ (zaman aşımı)`). CI'a `timeout-minutes: 20`, kabuk sözdizimi
adımı ve **`derle-kapisi.sh --on-kontrol`** eklendi (Docker'sız hızlı kapı:
kabuk sözdizimi + kaynak eşitliği + sürüm kilidi + ön-kapı + yerel yayın + yama
imzası + `.rej`). Yeni `--smoke-liste` temiz makine/AppImage elle duman listesi
verir. Kapı ilk koşuda **gerçek** bir bayat yama imzası yakaladı.

**4. Destek/duman yüzeyi** — menüye **"Destek bilgilerini kopyala"** ve yeni
`--destek-bilgisi` CLI'ı eklendi: sürüm, Electron/Chrome, platform, masaüstü/
oturum, DISPLAY/WAYLAND, AppImage yolu, `ARENA_KAYNAK_ID`, userData, günlük yolu,
güncelleme durumu ve **disk özeti**. Sır/çerez/token içermez. Ayrıca **`--surum`**:
pencere açmadan sürüm + yapım kaynağı yazar (`whenReady`/`BrowserWindow` yok) —
temiz makine duman testinin ilk adımı, Xorg gerektirmez. `--yardim` aralığı artık
sabit satır numarasına bağlı değil (başlığa satır eklenince kesiliyordu;
`awk` ile ilk boş yorumda durur).

**5. Disk kotası kullanıcıya AÇILDI (menü)** — politika ölçülüyordu ama
kullanıcı göremiyordu. Yardım menüsüne ve çekmece menüsüne iki öğe:
**"Disk kullanımı"** (özet panoya + bildirim: günlük / güncelleme / önbellek /
toplam / kota) ve **"Diski şimdi temizle"** (bayat `.part` + eski Electron
sürümleri + kota aşan önbellek; sonuç "X MB boşaltıldı" diye söylenir, sessiz
kalmaz). Oturum/çerez verisi, imzalı manifest ve kurulu AppImage korunur.
Ölçüm: `disk-politika-test` 26 → **42** (gerçek dizinlerde temizlik akışı;
KULLAN + bir önceki sürüm korunur, üçüncü sürüm silinir, taze `.part` kalır,
ikinci çalıştırma 0 kazanır = idempotent); `menu-test` 23 → **25** ve artık
özet sayacı **gerçek** (sabit "23/23" yazıyordu — yalan ölçüm).

**6. Tek disk kotası/retention politikası (yeni)** — ÖLÇÜLEN EKSİK: günlük
(1 MB), eski Electron sürümleri (7 gün), bayat `.part` (2 saat) ve Chromium
önbellekleri **ayrı ayrı**, birbirinden habersiz kurallarla sınırlanıyordu;
kullanıcı ne kadar yer kapladığını göremiyordu. Artık tek nesne:
`DISK_POLITIKASI` (günlük 1 MB · `.part` 2 saat · sürüm koruması 7 gün ·
önbellek 512 MB). Bütün eşikler buradan türetilir. Yeni işlevler: `diski_tart`
(symlink döngü güvenli), `disk_kullanim_raporu`, `onbellek_kotasini_uygula`
(kota aşılırsa **yalnız** yeniden üretilebilir önbellekler boşalır; `Local
Storage`, `IndexedDB`, `Cookies`, `Session Storage`, `Service Worker`,
`Preferences` **korunur** → kullanıcı yeniden giriş yapmaz).

**7. Çekmece ipucu genelleştirildi** — eskiden yalnız GNOME'da, yalnız GNOME
mesajıyla çıkıyordu; artık her Linux masaüstünde bir kez, masaüstüne uygun
mesajla (AppIndicator paketi + "Destek bilgilerini kopyala" yönlendirmesi).
`SELFTEST/TANI*` kipleri sessiz kalır.

**8. Güncelleme G/Ç katmanı ayrıldı (ince kabuk + çekirdek)** — ÖLÇÜLEN
SORUN: aynı üç işlevin (`kaynagi_oku` / `paketi_hazirla` / `atomik_yerlestir`)
**üç kopyası** vardı ve kopyalar sapmıştı: `guncelleme/akis.js` manifest imzasını
HİÇ denetlemiyordu (üretim denetliyordu) — yani testler üretimden **daha gevşek**
bir akışı ölçüyordu. Artık gövde tek yerde: **`app/guncelleme-io.js`** (yalnız
`fs`/`path`/`crypto`; Electron yok). `guncelleme/akis.js` ince kabuk (ad uyumu),
`app/main.js` aynı modülü kullanır ve gömülü anahtarı açıkça geçirir
(`genel_anahtar_ayarla`). Yan kazanç: kopyalama hatası artık `kopyalanamadı:`
diye ayrı raporlanır (izin/disk sorunu "bozuk paket" gibi görünmüyordu).
Ölçüm: `on-kapi` "disk ön denetimi kopyalanmamış (tek uygulama)" — kaynağa
ikinci bir kopya eklendiğinde 15 → 14 (kırmızı), geri alındığında yeşil.
**Ayrıca düzeltilen sessiz bozukluk:** `guncelleme/testler/e2e-guncelleme.js`
(E2E) v3.107'deki blake2b yeniden yazımından beri **bayattı** — eski adları
(`blakeDurum`, `blakeEkle`…) ayıklamaya çalışıyordu ve yalnız `ARENA_E2E=1` ile
koştuğu için kimse görmüyordu. Artık paketlenen TÜM kaynaklardan ayıklıyor
(`testler/kaynak-yardimci.js`); E2E **56/76 → 76/76**.

**9. Donan pencere kurtarması (yeni)** — ÖLÇÜLEN BOŞLUK: `render-process-gone`
(süreç ÖLDÜ) ele alınıyordu, `unresponsive` (süreç YAŞIYOR, arayüz dondu — ağır
sayfa, kilitlenmiş JS) hiç dinlenmiyordu. Kullanıcı donmuş pencereye bakıp
uygulamayı öldürüyordu ve günlükte tek satır iz kalmıyordu. Artık: donma
bildirilir (kullanıcı formu dolduruyor olabilir, hemen yenilenmez), **30 sn**
sonra hâlâ donuksa **bir kez** otomatik yenilenir; pencere zamanında yanıt
verirse zamanlayıcı **iptal** edilir (gereksiz yenileme yok). Sonsuz döngü
koruması çökme kurtarmasıyla **ortak** bütçeyi kullanır (60 sn / 3). Ana
pencere ve ayrı giriş penceresi izlenir. Ölçüm: `yanitsiz-pencere-test` **22/22**
(gerçek EventEmitter + gerçek zamanlayıcı; mükerrer olay, zamanında yanıt,
bütçe tükenmesi, kapanan pencere, bozuk pencere nesnesi).

**10. Pencere kotası DAVRANIŞ ölçümü (yeni)** — v3.35'te "pencere sayısı
kontrolden çıkıyor" düzeltildi ama ölçüm yalnızca existence-check'e düşüyordu:
gerçekte yeni pencere açılıyor mu, kota doluysa aynı pencereye düşüp düşmediği,
hız sınırı çürüdüğünde açma devam ediyor mu — hiçbir şey doğrulanmıyordu.
`pencere-kotasi-test` işlevleri **GERÇEK kaynaktan ayırır ve sahte BrowserWindow
üzerinde koşturur** (16 kontrol): 6 yaşayan pencere → kota dolu, yıkılmış pencereler
sayılmaz, hız sınırı 10 sn içinde 4'ü sonrası doldurur ve çürümüş kayıtlar aday
sayılmaz, kota doluyken `yeni_pencere_ac` YENİ pencere oluşturmaz ve adresi mevcut
pencerede açar, hız doluyken de aynı davranış, yeni pencere `alt_pencereler` setine
eklendi ve kapanınca setten çıkarıldı. Diskriminatiflik: kota eşiğini bozunca 3
rapor, hız- sınır korumasını kaldırınca 3 rapor.

**11. Derleme/çalıştırma sağlamlığı (yeni)** — ölçüldü:
* **Docker katman önbelleği:** `ENV KAYNAK_ID=$KAYNAK_ID` pahalı katmanların
  (apt/Electron/appimagetool) ÖNCESİNDE duruyordu; kaynak değişikliği her
  koşuda tam yeniden derlemeye yol açıyordu. Arg/ENV now EN ALTTA (COPY/node
  katmanlarının ardında): apt/Electron/appimagetool önbellekten, derleme
  145 sn → ~15 sn.
* **AppRun ELECTRON_RUN_AS_NODE sızıntısı:** harness/CI ortamları dışarıdan
  bu bayrağı taşıyordu; ikili NODE moduna düşer (`--version` Node sürümünü
  basar, `--ozone-platform` "bad option"). Uygulamanın tek işi Electron
  GUI'dir; bayrak AppRun GİRİŞİNDE temizlenir (main.js doğrulamasıyla
  aynı kural). Ölçüm: sızıntı ortamda `--surum` hata verdi; düzeltme sonrası
  3.113.0 doğru basıldı.
* **AppRun KULLAN doğrulaması sıkılaştı:** ikili `--version` çıkış 0 verince
  "çalışıyor" sayılıyordu — Node düşmüş ikiliyi de kabul ediyordu, bozuk
  işaret paket Electron'ı geçersiz kılabiliyordu. Artık ikilinin raporladığı
  sürüm dizesinin işarete uyuşması ZORUNLU (main.js ile aynı kural); uymazsa
  paket Electron'ına düşülür ve kullanıcı uyarı alır.
Ölçüm: `electron-devir-test` 33 → **37** (unset temizliği, sürüm dizesinden
okuma, işaretle uyuşma, uyuşmadığında fallback); diskriminatiflik: unset'i
kaldırınca 1 kırmızı, sürüm kolunu bozunca 1 kırmızı.

**12. CI kırılmaları düzeltildi (ölçüldü)** — GitHub Actions'taki iki kırmızı
koşu incelendi (log indirildi, adım adım):
* **"Permission denied" (çıkış 126):** `./testler/hepsi.sh` çalıştırılabilir
  değildi (git ağacında 100644) → test paketi HİÇ çalışmadan CI düşüyordu
  (2026-12-04 koşusu). `testler/hepsi.sh`, `derle-kapisi.sh`, `yayinla.sh`,
  `testler/bozma-test.sh` artık 100755; CI ayrıca `bash testler/hepsi.sh`
  çağırıyor (exec bit taşınsa bile çalışır).
* **"Gizli anahtar yok" (3/15 geçti):** eklenen `--on-kontrol` adımı imzalama
  ölçümünü de içeriyordu; anahtar tasarım gereği offline ve repoda YOK → CI'da
  imkânsız. Kapı ayrıldı: `--on-kontrol` SIR GEREKTİRMEZ (CI'ya uygun),
  `--yayin-kontrol` imzalama + depo doğrulaması (yayın öncesi elle).
  `testler/yerel-yayin-test.sh` anahtar yoksa **ATLANDI** der (görünür atlama,
  hepsi.sh atlananları sayar) — sessiz yeşil yok.
* **Anahtar çözümleme tutarsızlığı (gerçek üretim hatası):**
  `guncelleme-yayinla.sh` anahtarı yalnız offline yolda arıyor, repo yedeğini
  kullanmıyor ve eksik yolu imzalayıcıya DIŞARI aktarıyordu; imzalayıcının
  kendi çözümlemesiyle (GIZLI_ANAHTAR → XDG offline → repo yolu) uyuşmuyordu.
  Artık İKİ betik aynı sırayı kullanır. Ölçüm: CI benzeri ortamda (offline
  anahtar yok) `yayin-test` 1/9 → **9/9**.
* **Yerel ölçüm korundu:** anahtar VARSA `yerel-yayin-test.sh` tam olarak
  koşar ("YEREL DEPO YAYINI DOĞRU"); `--on-kontrol --yayin-kontrol` birlikte
  "TAM KAPI GEÇTİ" verir.

**13. İki CI-özel test kırılması düzeltildi (ölçüldü)** — CI'da test paketi
ilk kez gerçekten koşunca iki ortam-bağımlı kırılma göründü:
* **`output/build/paketle.sh` CI'da yok** (derleme çıktısı, gitignored) →
  `ui-test-koruma-test` "No such file or directory" ile 8/10'a düşüyordu.
  Artık: dosya varsa birebir eşitlik (asıl ölçüm); yoksa **üretici kaynak**
  denetlenir (betik heredoc'u tam olarak `$BUILD_CTX/paketle.sh` yoluna
  yazıyor mu + heredoc sözdizimi) — "henüz derlenmemiş" sessiz geçiş değil.
* **CI runner'da `zsyncmake` kurulu** → "zsyncmake yoksa durur" testi yanlış
  varsayıyordu (8/9). Artık zsyncmake'in **erişilemez** olduğu kısa bir PATH
  kurulur (/usr/bin + /bin ikilileri symlink edilir, zsyncmake dışarıda) →
  ölçüm ortamdan bağımsız.

**14. Kanarya: "ölçülemedi" artık "uyumsuz" DEĞİLDİ (ölçüldü)** — zamanlanmış
kanarya iş akışı her gün **kırmızıydı** ve bunu "kanarya sustu (UYUMSUZ)"
diye bildiriyordu; yani **site bozuldu** sinyali üretiyordu. Gerçek ölçüm:
GitHub runner IP'si arena.ai'den **403 + "just a moment"** (Cloudflare bot
duvarı) alıyor — **ölçüm yapılamıyor**, site ise sağlam. Üçüncü bir durum
eklendi:
* `uyumlu` (0): 2xx + beklenen boyut + bot duvarı yok.
* `uyumsuz` (1): ölçüm yapıldı ve sayfa beklenenden farklı → **GERÇEK** sinyal.
* `ÖLÇÜLEMEDİ` (78): bot duvarı / 429 / 5xx / ağ hatası → site hakkında
  **bilgi yok**; "uyumlu" da "uyumsuz" da denmez.
Kanarya 3 kez deneyip engel varsa tekrar dener. Karar mantığı **betiğin
içinde**: üç çıkış kodu (0 uyumlu / 1 uyumsuz / 78 ölçülemedi) + logda
`::warning::`. İş akışı tek adım; GitHub'a özel çıktı/özet üretme ve YAML'da
karar verme mekaniği yok.
Ölçüm: `canary-test` **18/18** — sınıflandırma **saf bir fonksiyon**
(`siniflandir`) olduğu için test ağsız, sunucusuz ve çocuk süreçsiz,
0.3 saniyede koşar (duvar / küçük sayfa / 429 / 5xx / ağ hatası senaryoları
+ "engelli girdi asla 'uyumsuz' dönmez" güvencesi).

**15. Basitleştirme: iki gereksiz katman kaldırıldı (taze göz)** —
* **derle-kapisi.sh: `--yayin-kontrol` bayrağı GEREKSİZDİ.** İmzalama + depo
  doğrulaması zaten test paketinde (`hepsi.sh` → `yerel-yayin-test.sh`) ve
  anahtar yoksa **görünür** ATLANDI veriyor; üstelik anahtar olmadan yayın
  zaten mümkün değil. İkinci bir kapı yerine tek kapı + ölçümün mevcut yerinde
  kalması: `-51` satır.
* **Kanarya: sınıflandırma SAF fonksiyona ayrıldı.** Ağ mantığı ile
  karar mantığı ayrılınca test, yerel HTTP sunucusu + çocuk süreç yerine
  doğrudan birim testi oldu (0.3 sn, ortamdan bağımsız). GitHub'a özel
  `GITHUB_OUTPUT`/`GITHUB_STEP_SUMMARY`/YAML `case`/`continue-on-error`
  mekanizması tamamen kalktı: durum çıkış koduyla taşınıyor, gerekçe logda
  (`::warning::`). `canary.yml` 40 → 26 satır, `canary-test.js` 133 → 88.
Net: 4 dosyada **-92 satır**.

**16. Çekirdek modülerleşti (saf dilim)** — `main.js` içindeki **çift kopyalar**
paketlenen tek kaynağa taşındı: `app/surum.js` (semver + manifest + güncelleme
kararı), `app/blake2b.js`, `app/guncelleme-cekirdek.js` (minisign doğrulama).
`guncelleme/cekirdek.js` ve `guncelleme/blake2b.js` artık ince re-export'tur —
dış API değişmedi. `app/main.js` ~292 KB → ~286 KB. Paketleme kablosu (Dockerfile
`COPY` + `node --check`, `paketle.sh` kopyası, BUILD_CTX üretimi) güncellendi;
eksik modülde derleme **açık hatayla** durur.

### Yeni/değişen testler
| Test | Durum | Ne ölçer |
|------|-------|----------|
| `testler/canary-test.js` | **yeni (18)** | saf sınıflandırıcının birim testi (ağsız): uyumlu / uyumsuz / ÖLÇÜLEMEDİ; engelli girdi asla "uyumsuz" dönmüyor |
| `testler/pencere-kotasi-test.js` | **yeni (16)** | kota doluysa yeni pencere YOK, mevcut pencerede açılıyor, hız sınırı çürümesi, yıkık sayılmaz |
| `testler/yanitsiz-pencere-test.js` | **yeni (22)** | donma bildirimi, 30 sn sonra tek kurtarma, zamanında yanıtta iptal, mükerrer olay, bütçe tükenmesi (en çok 3), kapanan pencereye yenileme yok, bozuk nesne çökertmez |
| `testler/electron-devir-test.js` | 33 → **37** | AppRun: ELECTRON_RUN_AS_NODE temizliği, KULLAN sürüm doğrulaması, fallback kolları |
| `testler/kaynak-yardimci.js` | **yeni (yardımcı)** | paketlenen TÜM JS kaynaklarını (main + modüller) tek listede sunar; işlev/sabit ayıklama dosya kapsamlı (`v`, `G` gibi kısa adlar çakışmaz) |
| `testler/disk-politika-test.js` | **yeni (42)** | politika tek kaynak mı (sabitler ondan türetiliyor mu), `diski_tart` iç içe toplama/symlink döngüsü, kota altı silmez, kota aşımı önbelleği boşaltır **oturum verisini korur**, rapor kalemleri, boş kökte çökmez |
| `testler/eksik-tanim-test.js` | 6/6 | destructured `require(...)` bağlaması tanımlı sembol sayılır + disk ve yanıtsız-pencere işlevleri zorunlu listede |
| `testler/paketle-kosu-test.js` | 19/19 | sahte derleme bağlamına `surum.js`, `blake2b.js`, `guncelleme-cekirdek.js` eklendi — paket gerçekten bu dosyaları taşıyor |
| `testler/electron-eski-surum-test.js` | 17/17 | eşikler `DISK_POLITIKASI`'ndan; `.part` taze/bayat ayrımı |
| `testler/v350-test.js` | 52/52 | "1 MB sabiti" ölçütü **değerin tek yerde tanımlı olması**nı arıyor (literal veya politikadan türetme) |
| `testler/surum-test.js` | 30/30 | §1b üçlü kilit + semver tuzak + `--surum` CLI yüzeyi |

### Benimsenen ilkeler
- **Ölçüm yoksa yeşil yok**: yeni testler gerçek dosya sistemi ve gerçek modül
  kullanır; ölçülemeyen kol `ATLANDI` yazar. Diskriminatiflik her yeni ölçüt
  için ayrıca kanıtlandı (boz → kırmızı → geri al → yeşil).
- **Testi zayıflatma, yapıya uydur**: modülerleşme sonrası testler yeni kaynağı
  ayıklayacak şekilde güncellendi; ölçülen **davranış** aynı kaldı.
- **Tek dosya kuralı korunur**: `arena-ai-appimage.sh` hâlâ tek üretim betiği;
  `app/main.js` ondan üretilir (`node testler/kaynak-esitle.js`), `kaynak-test`
  birebir eşitliği denetler.

## [3.112.0] — 2026-12-01
### Sağlamlaştırma: 7 ölçülmüş hata + 4 yeni test + deterministik yapım
Her madde ÖLÇÜLDÜ; hiçbiri "olsa iyi olur" değil.
