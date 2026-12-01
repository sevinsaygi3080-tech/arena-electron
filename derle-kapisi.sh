#!/usr/bin/env bash
# =============================================================================
#  Arena AI — DERLEME KAPISI
#
#  arena-ai-appimage.sh'ı çalıştırır ve ürettiği AppImage'ın GERÇEKTEN açıldığını
#  ölçer. NEDEN: v3.86'dan beri xvfb UI testi kapalı; derleme 109 MB'lık bir
#  dosya üretip 'başarılı' diyor ama uygulamanın açıldığını kimse sınamıyor.
#
#  Kullanım: ./derle-kapisi.sh [--atla-derleme]
#  Çıkış   : 0 = AppImage üretildi ve açıldı; ≠0 = kapı kapandı
# =============================================================================
set -uo pipefail
cd "$(dirname "$0")" || exit 1

bilgi() { printf '\033[36m==>\033[0m %s\n' "$*"; }
uyari() { printf '\033[33m[UYARI]\033[0m %s\n' "$*"; }
hata()  { printf '\033[31m[HATA]\033[0m %s\n' "$*" >&2; }

APPIMAGE="output/ArenaAI-x86_64.AppImage"
ZAMAN_ASIMI="${ZAMAN_ASIMI:-180}"

# --denetle: yalnız kaynak eşitliği/.rej denetimini koş ve çık (derleme yapma).
if [ "${1:-}" = "--denetle" ]; then
    bilgi "yalnız denetim modu — derleme YAPILMAYACAK"
    if [ -f testler/kaynak-test.js ] && command -v node >/dev/null 2>&1; then
        node testler/kaynak-test.js | tail -1
        node testler/kaynak-test.js >/dev/null 2>&1 || { hata "kaynak eşitliği bozuk"; exit 1; }
    fi
    if ! ls *.rej >/dev/null 2>&1; then bilgi ".rej yok (kısmi uygulama izi yok)"; else
        hata ".rej dosyaları var: $(ls *.rej) — kısmi uygulanmış yama"; exit 1; fi
    yesillik(){ printf '\033[32m%s\033[0m\n' "$*"; }
    yesillik "KAPI DENETİMİ GEÇTİ — ağaç derlemeye hazır"
    exit 0
fi

if [ "${1:-}" != "--atla-derleme" ]; then
    bilgi "derleme başlıyor (arena-ai-appimage.sh)"
    ./arena-ai-appimage.sh || { hata "derleme başarısız"; exit 1; }
else
    bilgi "derleme atlandı (--atla-derleme) — mevcut AppImage ölçülecek"
fi

if [ ! -s "$APPIMAGE" ]; then
    hata "AppImage yok: $APPIMAGE"
    exit 1
fi
bilgi "sha256: $(sha256sum "$APPIMAGE" | cut -d' ' -f1)"

if ! command -v xvfb-run >/dev/null 2>&1; then
    hata "xvfb-run yok — başsız UI testi koşturulamaz (apt install xvfb)"
    exit 1
fi

bilgi "AppImage açılıyor ve --selftest koşuyor (en fazla ${ZAMAN_ASIMI}s)"
CIKTI="$(mktemp)"
trap 'rm -f "$CIKTI"' EXIT

timeout "$ZAMAN_ASIMI" xvfb-run -a "$APPIMAGE" --no-sandbox --selftest > "$CIKTI" 2>&1
KOD=$?

if [ "$KOD" -eq 124 ]; then
    hata "UI testi ${ZAMAN_ASIMI}s içinde bitmedi (asılma) — v3.86'daki durum"
    tail -20 "$CIKTI"
    exit 1
fi
if [ "$KOD" -ne 0 ]; then
    hata "UI testi başarısız (çıkış $KOD)"
    tail -30 "$CIKTI"
    exit 1
fi

bilgi "UI testi geçti:"
grep -Ei 'selftest|kontrol|düğme|buton' "$CIKTI" | tail -5
echo
printf '\033[32mKAPI AÇIK\033[0m — AppImage açılıyor: %s\n' "$APPIMAGE"
