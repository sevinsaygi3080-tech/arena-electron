# Arena AI

Arena AI, `https://arena.ai` sitesini Linux masaüstünde ayrı bir Electron
uygulaması olarak açar. Pencere, sistem tepsisi (tray), indirme yönetimi ve
klavye/kısayol menüleri sağlar. Uygulama tek bir x86_64 AppImage olarak
paketlenir.

## Kullanım

Hazır `ArenaAI-x86_64.AppImage` dosyasını çalıştırılabilir yapıp başlatın:

```bash
chmod +x ArenaAI-x86_64.AppImage
./ArenaAI-x86_64.AppImage
```

Pencereyi kapatmak uygulamayı sonlandırmaz; uygulama sistem tepsisine gizlenir.
Pencereyi tepsi simgesinden yeniden gösterin. Tamamen çıkmak için tepsi
menüsündeki **Çıkış** seçeneğini veya pencere menüsündeki **Dosya → Çıkış**'ı
kullanın.

## Kaynaktan derleme

Derleme Linux x86_64 için Docker kullanır. Docker kurulu ve çalışır durumda
olmalıdır; Docker yetkileri için dağıtımınızın güvenlik önerilerini izleyin.

```bash
./arena-ai-appimage.sh
```

Üretilen dosya `output/ArenaAI-x86_64.AppImage` konumundadır. Derleme
seçenekleri ve test komutu için [Yardım ve sorun giderme](YARDIM.md) belgesine
bakın.

## Özellikler

- Arena AI web uygulaması için Electron pencereleri; yeni pencere ve sayfa
  gezintisi
- Sistem tepsisinden gösterme, gizleme ve çıkış
- Kopyalama, kesme, yapıştırma ve seçme kısayolları
- İndirmeler için klasör seçimi ve dosya yönetimi
- Güncelleme denetimi; yerel veya yapılandırılmış ayna kaynaklarından gelen
  paketler imza denetiminden geçirilir

Bu depo kaynak kodu ve derleme betiklerini içerir; GitHub depo sürümleri
uygulama içi güncelleme kaynağı değildir. Güncelleme paketleri uygulamanın
imza denetiminden geçmelidir.

## Geliştirme ve belgeler

- Test paketi: `./testler/hepsi.sh` (Node.js 22; Docker ve Electron gerektirmez)
- [Yardım, ayarlar ve sorun giderme](YARDIM.md)
- [Sürüm geçmişi](CHANGELOG.md)
- [Teknik notlar](OKUBENI.md)
