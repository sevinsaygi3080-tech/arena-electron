#!/usr/bin/env bash
# =============================================================================
#  Arena AI — DERLEME KAPISI
#
#  arena-ai-appimage.sh'ı çalıştırır ve ürettiği AppImage'ın GERÇEKTEN açıldığını
#  ölçer. NEDEN: v3.86'dan beri xvfb UI testi kapalı; derleme 109 MB'lık bir
#  dosya üretip 'başarılı' diyor ama uygulamanın açıldığını kimse sınamıyor.
#
#  Kullanım:
#    ./derle-kapisi.sh                 derle + AppImage UI selftest
#    ./derle-kapisi.sh --atla-derleme  yalnız mevcut AppImage'ı test et
#    ./derle-kapisi.sh --denetle       kaynak eşitliği + .rej (hızlı)
#    ./derle-kapisi.sh --on-kontrol    yayın/derleme öncesi hızlı kapı (Docker yok)
#    ./derle-kapisi.sh --yayin-kontrol imzalama + depo doğrulaması (GİZLİ ANAHTAR gerekir)
#    ./derle-kapisi.sh --smoke-liste   temiz makine/AppImage elle duman listesi
#
#  --on-kontrol SIR GEREKTİRMEZ (CI'da çalışır): kaynak eşitliği, sürüm kilidi,
#  ön-kapı, yama imzası, .rej yokluğu.
#  --yayin-kontrol GİZLİ İMZALAMA ANAHTARI ister (offline, repo dışı) — CI'da
#  çalıştırılamaz; yayın öncesi elle çalıştırılır. İkisi birlikte verilirse
#  tam kapı çalışır.
#  Çıkış   : 0 = geçti; ≠0 = kapı kapandı
# =============================================================================
set -uo pipefail
cd "$(dirname "$0")" || exit 1

bilgi() { printf '\033[36m==>\033[0m %s\n' "$*"; }
uyari() { printf '\033[33m[UYARI]\033[0m %s\n' "$*"; }
hata()  { printf '\033[31m[HATA]\033[0m %s\n' "$*" >&2; }

APPIMAGE="output/ArenaAI-x86_64.AppImage"
ZAMAN_ASIMI="${ZAMAN_ASIMI:-180}"

_on_kontrol_adimi() {
    local ad="$1"; shift
    bilgi "$ad"
    if "$@"; then
        printf '\033[32m  OK\033[0m %s\n' "$ad"
    else
        hata "ön kontrol başarısız: $ad"
        exit 1
    fi
}

# --smoke-liste: temiz makine / yayımlanmış AppImage için elle duman kontrolü.
if [ "${1:-}" = "--smoke-liste" ]; then
    cat <<'LISTE'
TEMİZ MAKİNE / AppImage DUMAN LİSTESİ
  [ ] sha256sum -c SHA256SUMS.txt
  [ ] chmod +x ArenaAI-x86_64.AppImage && ./ArenaAI-x86_64.AppImage --surum
  [ ] xvfb-run -a ./ArenaAI-x86_64.AppImage --no-sandbox --selftest
  [ ] ./ArenaAI-x86_64.AppImage --tani   (tray/ortam tanısı; GUI gerekir)
  [ ] İlk açılış: pencere açılıyor, tray görünüyor (GNOME: AppIndicator)
  [ ] Giriş/kapat/aç: oturum korunuyor
  [ ] Yardım > Destek bilgilerini kopyala / Güncellemeleri denetle
  [ ] Çıkış sonrası süreç kalmıyor (pgrep -af arena-ai)
  [ ] Wayland gerekiyorsa: ARENA_WAYLAND=1 ...  |  GPU sorunu: varsayılan zaten kapalı
  Not: FUSE yoksa AppImage mount öncesi başarısız olur; libfuse2/AppImage runtime kurulu olmalı.
LISTE
    exit 0
fi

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

# --on-kontrol / --yayin-kontrol: yayın öncesi kapılar.
#
# v3.113 — ÖLÇÜLEN AYRIM: --on-kontrol, CI'da (GitHub Actions) çalışıyor ama
# "yerel yayın + depo doğrulaması" adımı GİZLİ İMZALAMA ANAHTARI istiyor;
# anahtar tasarım gereği offline ve repoda YOK → CI koşusu kırmızıydı
# (ölçüm: "imzalama minisign olmadan geçti ✘ ... 3/15 geçti").
# Ayrım: --on-kontrol SIR GEREKTİRMEZ (CI'ya uygun), --yayin-kontrol anahtarı
# ister (yayın öncesi elle). İkisi birlikte: tam kapı.
YAYIN_KONTROL=0
for _a in "$@"; do
    case "$_a" in
        --on-kontrol) ON_KONTROL=1 ;;
        --yayin-kontrol) YAYIN_KONTROL=1 ;;
    esac
done

if [ "${ON_KONTROL:-0}" = "1" ] || [ "$YAYIN_KONTROL" = "1" ]; then
    bilgi "yayın ön kontrolü — Docker/AppImage derlemesi YOK"
    _on_kontrol_adimi "kabuk sözdizimi" bash -n arena-ai-appimage.sh guncelleme-yayinla.sh yayinla.sh derle-kapisi.sh testler/hepsi.sh testler/bozma-test.sh
    _on_kontrol_adimi "kaynak eşitliği" node testler/kaynak-test.js
    _on_kontrol_adimi "sürüm kilidi" node testler/surum-test.js
    _on_kontrol_adimi "ön-kapı (sızıntı/sürüklenme)" node testler/on-kapi-test.js
    _on_kontrol_adimi "yama imzası" node yamalar/uygula.js --dogrula
    if ! ls *.rej >/dev/null 2>&1; then bilgi ".rej yok (kısmi uygulama izi yok)"; else
        hata ".rej dosyaları var: $(ls *.rej) — kısmi uygulanmış yama"; exit 1; fi
    if [ "$YAYIN_KONTROL" = "1" ]; then
        # Gizli anahtar yoksa BURADA kırmızı olmak doğrudur: bu kapı yayın
        # öncesi elle çalıştırılır ve imzalama olmadan yayın yapılmaz.
        _on_kontrol_adimi "yerel yayın + temiz depo doğrulaması" bash testler/yerel-yayin-test.sh
        printf '\033[32mTAM KAPI GEÇTİ\033[0m — yayın öncesi tüm ölçümler temiz\n'
    else
        printf '\033[32mÖN KONTROL GEÇTİ\033[0m — yayın/derleme öncesi hızlı kapı temiz\n'
        printf '  (imzalama + depo doğrulaması AYRI çalıştırılır: %s --yayin-kontrol)\n' "$0"
    fi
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
