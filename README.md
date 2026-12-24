# Arena AI — Electron AppImage

Arena AI web uygulamasını masaüstüne taşıyan, tek dosyalık (AppImage) Electron istemcisi.
Çekmece (tray) ikonu, ayrı giriş penceresi, pano menüsü, imzalı yerel güncelleme deposu ve
otomatik güncelleme bildirimi içerir.

## Güncelleme kaynağı

Güncellemeler **GitHub repo + Release** üzerinden gelir. Uygulama önce yerel
güncelleme klasöründeki imzalı manifeste bakar; kurulu sürümden eski manifestler
yok sayılıp temizlenir. Ardından GitHub'daki `releases/latest` kaydı okunur:
daha yeni bir sürüm varsa `ArenaAI-x86_64.AppImage` asset'i indirilir, release
digest'indeki sha256 ile doğrulanır ve çalışırken tıklanabilir bildirim gösterilir;
tıklanınca atomik devir yapılır. Güncel sürümdeyken Yardım menüsü "Güncelleme yok"
gösterir.

## Sürüm yükseltme

`app/package.json`, `arena-ai-appimage.sh` (`BETIK_SURUM`), `CHANGELOG.md` ve
`yamalar/DURUM.json` hashlerini birlikte güncellemek için:

```bash
node scripts/surum-yukselt.js 3.137.0 "kısa açıklama"
```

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