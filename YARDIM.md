# Yardım ve sorun giderme

Bu belge Arena AI AppImage'inin kullanımı ve kaynak depodan derlenmesi içindir.

## Uygulama kullanımı

Uygulamayı AppImage dosyasını çalıştırarak açın. Pencereyi kapatma düğmesi
uygulamayı kapatmak yerine sistem tepsisine gizler. Tepsi simgesinden **Göster**
veya **Gizle** seçeneklerini kullanın; tamamen kapatmak için **Çıkış**'ı seçin.

Uygulama menüsünde:

- **Düzen**: geri al/yinele, kes/kopyala/yapıştır ve tümünü seç
- **Görünüm**: sayfada bul, yenile, gezinme, yakınlaştırma ve tam ekran
- **Yardım → Güncellemeleri denetle**: güncelleme durumunu elle kontrol eder
- **Yardım → Güncelleme klasörünü aç**: yerel güncelleme paketlerinin
  klasörünü açar
- **Yardım → İndirme Klasörünü Değiştir…**: varsayılan indirme konumunu seçer
- **Yardım → Arena.ai sitesini aç**: siteyi varsayılan tarayıcıda açar

Bağlantı alanında sağ tıklamak, sayfa ve seçili metin için ek işlemler sunar.

## AppImage derleme komutları

Depo kök dizininde:

```bash
./arena-ai-appimage.sh                 # AppImage derle
./arena-ai-appimage.sh --yeniden-derle # yeniden derle
./arena-ai-appimage.sh --yardim        # betiğin kısa yardımını göster
./arena-ai-appimage.sh --temizle       # Docker derleme imajını ve build bağlamını sil
```

Derleme çıktısı `output/ArenaAI-x86_64.AppImage`, derleme günlükleri
`output/logs/` altındadır. Derleme Docker gerektirir. `--temizle`, uygulamanın
kurulumunu değil, derleme için kullanılan Docker imajını ve `output/build`
bağlamını temizler.

`--yayinla` seçeneği derleme sonrasında imzalama ve yerel güncelleme deposuna
yayınlama akışını da çalıştırır. Bu, sürüm yayımlama iş akışıdır; gerekli
imzalama anahtarı olmadan kullanılamaz. Gizli anahtarı depoya eklemeyin.

## Testler

Node.js 22 ile depo kökünde test paketini çalıştırın:

```bash
./testler/hepsi.sh
```

Test betiği başarısız testleri ve atlanan ortam testlerini ayrı raporlar.
Gerçek AppImage/Electron gerektiren testler ortam koşullarına bağlı olabilir.

## Ortam ayarları

AppImage'i ortam değişkenleriyle başlatabilirsiniz:

```bash
ARENA_GPU=1 ./output/ArenaAI-x86_64.AppImage
ARENA_WAYLAND=1 ./output/ArenaAI-x86_64.AppImage
ARENA_SANDBOX=1 ./output/ArenaAI-x86_64.AppImage
```

- `ARENA_GPU=1`: varsayılan olarak kapalı olan GPU hızlandırmasını açar.
- `ARENA_WAYLAND=1`: Wayland arka ucunu seçmeye zorlar. Varsayılan seçim,
  mevcut görüntüleme oturumuna göre yapılır.
- `ARENA_SANDBOX=1`: Chromium sandbox'ını zorla açar.
- `ARENA_SANDBOX=0`: sandbox'ı devre dışı bırakır; güvenlik etkisini
  anlamadan bu seçeneği kullanmayın. Değişken ayarlanmamışsa başlatıcı
  kullanılabilir kullanıcı ad alanını denetleyerek karar verir.
- `ARENA_URL`: uygulamanın açacağı web adresi; yalnız HTTP ve HTTPS kabul edilir,
  geçersiz değerler reddedilir. Varsayılan `https://arena.ai`'dir.
- `ARENA_DEBUG=1`: tanılama iletilerini terminale yazar.

`ARENA_URL` örneği:

```bash
ARENA_URL=https://arena.ai ./output/ArenaAI-x86_64.AppImage
```

## Dosyalar ve günlükler

- İndirme klasörü, uygulama menüsünden değiştirilebilir. İlk varsayılan
  belirlenirken `XDG_DOWNLOAD_DIR` ve masaüstü ortamının indirme klasörü
  ayarları kullanılır.
- Güncelleme klasörü varsayılan olarak
  `${XDG_DATA_HOME:-~/.local/share}/arena-ai/guncelleme` konumundadır.
  `ARENA_GUNCELLEME_KLASORU` ile farklı bir yol belirlenebilir.
- Günlük varsayılan olarak
  `${XDG_STATE_HOME:-~/.local/state}/arena-ai/uygulama.log` konumundadır.

Uygulama hatasında önce sistem tepsisinde çalışmaya devam edip etmediğini
kontrol edin. Günlük dosyası varsa sorunu araştırırken hata zamanına yakın
satırları inceleyin; günlükler oturumla ilgili bilgi içerebilir, paylaşmadan
önce gözden geçirin.

## Güncelleme hakkında

**Yardım → Güncellemeleri denetle** seçeneği güncellemeyi elle denetler.
Kurulacak uygulama güncellemesi yerel veya yapılandırılmış ayna kaynağından
gelmeli ve imza doğrulamasından geçmelidir. Yalnızca Electron çalışma zamanı
bilgisinin bulunması, kurulabilir uygulama güncellemesi olduğu anlamına gelmez.
Güncelleme kaynağı yoksa uygulama menüsünde güncel durum veya hata nedeni
görünür.

## Sorun giderme

- **Pencere görünmüyor:** uygulamanın sistem tepsisine gizlenip gizlenmediğini
  kontrol edin. Linux masaüstü oturumu ve sistem tepsisi desteği gerekir.
- **Wayland'de pencere açılmıyor:** varsayılan seçim genellikle X11/XWayland
  kullanır. Wayland arka ucunu denemek için `ARENA_WAYLAND=1` ile başlatın;
  uyumluluk masaüstü ortamına bağlıdır.
- **Grafik hatası veya yavaşlık:** varsayılan GPU hızlandırması kapalıdır.
  `ARENA_GPU=1` ile açarak deneyin.
- **Derleme hatası:** Docker daemon'ın çalıştığını doğrulayın. Ayrıntılar için
  `output/logs/` altındaki günlükleri inceleyin; eski derleme bağlamından
  şüpheleniyorsanız `--yeniden-derle` seçeneğini deneyin.
- **Güncelleme bulunamadı:** uygulama sürümünün yanı sıra imzalı paket ve
  kullanılabilir güncelleme kaynağı da gerekir. **Yardım → Güncelleme klasörünü
  aç** seçeneği yerel klasörü gösterir.
