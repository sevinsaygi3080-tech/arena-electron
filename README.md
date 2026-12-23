# Arena AI — Electron AppImage

Arena AI web uygulamasını masaüstüne taşıyan, tek dosyalık (AppImage) Electron istemcisi.
Çekmece (tray) ikonu, ayrı giriş penceresi, pano menüsü, imzalı yerel güncelleme deposu ve
otomatik güncelleme bildirimi içerir.

## Güncelleme kaynağı

Güncellemeler **yalnız GitHub repo + Release** üzerinden gelir. Uygulama açılışta
`releases/latest` manifestini (minisign imzalı) çeker; yeni sürüm varsa çalışırken
tıklanabilir bildirim gösterir, tıklanınca atomik devir yapar.

## Derleme

```bash
./arena-ai-appimage.sh
```

Çıktı: `output/ArenaAI-x86_64.AppImage`

## Testler

```bash
bash testler/hepsi.sh          # tam paket
bash derle-kapisi.sh --smoke output/ArenaAI-x86_64.AppImage
```

## Sürüm

`BETIK_SURUM` (arena-ai-appimage.sh) ve `app/package.json` senkron tutulur;
`CHANGELOG.md` üst bölümü betik sürümünden küçük olamaz (ön-kapı denetimi).

## Lisans

Tüm hakları saklıdır.