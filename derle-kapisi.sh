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
#    ./derle-kapisi.sh --smoke-liste   duman listesi (otomatik + elle maddeler)
#    ./derle-kapisi.sh --smoke [AppImage]  yayımlanmış AppImage'ın duman ölçümü
#
#  --on-kontrol SIR GEREKTİRMEZ (CI'da da çalışır): kabuk sözdizimi, kaynak
#  eşitliği, sürüm kilidi, ön-kapı, yama imzası, .rej yokluğu.
#  İmzalama + depo doğrulaması BURADA değil, test paketindedir
#  (testler/hepsi.sh → yerel-yayin-test.sh): anahtar yoksa ölçüm görünür
#  biçimde ATLANDI olur. Anahtar olmadan yayın zaten mümkün değildir.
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

# --smoke-liste: temiz makine / yayımlanmış AppImage duman listesi.
# Ölçülebilir maddeler --smoke ile OTOMATİK koşar; burada yalnız elle
# bakılacaklar kalır (liste, otomasyonun yapamadığını dürüstçe söyler).
if [ "${1:-}" = "--smoke-liste" ]; then
    cat <<'LISTE'
TEMİZ MAKİNE / AppImage DUMAN LİSTESİ
  Otomatik ölçüm:  ./derle-kapisi.sh --smoke [AppImageYolu]
    sha256sum -c · --surum · --selftest (Xvfb) · --tani: çekmece ÇALIŞIYOR
    GUI açılış (pencere+çekmece logu) · temiz kapanış · kalıntı süreç yok
  Elle bakılacaklar (otomatik ölçülemiyor — yeşil sayılmaz):
  [ ] Gerçek masaüstünde tray simgesi görünüyor mu (GNOME: AppIndicator vb.)
  [ ] Giriş yap → kapat → aç: oturum korunuyor mu
  [ ] Yardım > Destek bilgilerini kopyala / Güncellemeleri denetle
  [ ] arena.ai sayfası gerçekten yüklendi mi (çevrimdışı desteklenmiyor)
  [ ] Wayland gerekiyorsa: ARENA_WAYLAND=1 ...  |  GPU sorunu: varsayılan zaten kapalı
  Not: FUSE yoksa AppImage mount öncesi başarısız olur; libfuse2/AppImage runtime kurulu olmalı.
LISTE
    exit 0
fi

# --smoke [AppImage]: yayımlanmış/indirilen AppImage'ın temiz-makine duman
# ÖLÇÜMÜ. Eski liste elle bakılan bir listeydi; bu, ölçülebilir maddeleri
# gerçekten koşar. Ölçülemeyen madde yeşil SAYILMAZ (ATLANDI ayrı basılır);
# FAIL varsa çıkış ≠0; Xvfb yoksa çekirdek ölçüm yapılamaz → çıkış 2.
# İzole HOME/profil kullanılır: kullanıcının çalışan örneğiyle çakışmaz,
# gerçek verisine dokunmaz. Güncelleme kanalları kapatılır (o zincirler
# kendi E2E testlerinde ölçülüyor; burada konu "dosya açılıyor mu").
if [ "${1:-}" = "--smoke" ]; then
    SMOKE_APP="${2:-}"
    if [ -z "$SMOKE_APP" ]; then
        if [ -s "$APPIMAGE" ]; then SMOKE_APP="$APPIMAGE"
        elif [ -s "./ArenaAI-x86_64.AppImage" ]; then SMOKE_APP="./ArenaAI-x86_64.AppImage"
        else hata "--smoke: AppImage bulunamadı (argüman verin ya da output/ altına derleyin)"; exit 1; fi
    fi
    [ -f "$SMOKE_APP" ] || { hata "--smoke: dosya yok: $SMOKE_APP"; exit 1; }
    SMOKE_APP_DIR="$(cd "$(dirname "$SMOKE_APP")" && pwd)"
    SMOKE_GECICI="$(mktemp -d /tmp/arena-duman-XXXXXX)"
    trap 'rm -rf "$SMOKE_GECICI"' EXIT
    S_GECTI=0; S_KALDI=0; S_ATLANDI=0
    s_olc() {
        if [ "$2" = "1" ]; then printf '\033[32m  OK\033[0m %s\n' "$1"; S_GECTI=$((S_GECTI+1))
        else printf '\033[31m  ✘\033[0m %s\n' "$1"; S_KALDI=$((S_KALDI+1)); fi
    }
    s_atla() { printf '\033[33m  ATLANDI\033[0m %s (%s)\n' "$1" "$2"; S_ATLANDI=$((S_ATLANDI+1)); }
    bilgi "DUMAN ÖLÇÜMÜ: $SMOKE_APP"

    # İzole ev dizini: gerçek kullanıcı verisi/profiliyle çakışma yok.
    export HOME="$SMOKE_GECICI/home"
    export XDG_DATA_HOME="$HOME/.local/share" XDG_CONFIG_HOME="$HOME/.config"
    export XDG_CACHE_HOME="$HOME/.cache" XDG_STATE_HOME="$HOME/.local/state"
    mkdir -p "$XDG_DATA_HOME" "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME" "$XDG_STATE_HOME"
    unset WAYLAND_DISPLAY ELECTRON_RUN_AS_NODE NODE_OPTIONS
    SMOKE_PROFIL="$SMOKE_GECICI/profil"

    # 1) Dosya + çalıştırılabilirlik (indirilen kopya +x olmayabilir).
    [ -x "$SMOKE_APP" ] || chmod +x "$SMOKE_APP" 2>/dev/null || true
    s_olc "dosya var ve çalıştırılabilir" "$([ -x "$SMOKE_APP" ] && echo 1 || echo 0)"

    # 2) Bütünlük: SHA256SUMS.txt aynı dizindeyse doğrula; yoksa ATLANDI.
    if [ -f "$SMOKE_APP_DIR/SHA256SUMS.txt" ]; then
        if (cd "$SMOKE_APP_DIR" && sha256sum -c SHA256SUMS.txt >"$SMOKE_GECICI/sha.log" 2>&1); then
            s_olc "sha256sum -c SHA256SUMS.txt" 1
        else
            s_olc "sha256sum -c SHA256SUMS.txt" 0
            tail -5 "$SMOKE_GECICI/sha.log" | sed 's/^/      /'
        fi
    else
        s_atla "sha256sum -c" "SHA256SUMS.txt yok — bütünlük ölçülemedi"
    fi

    # 3) --surum: çıkış 0 + sürüm biçimi; beklenirse eşitlik de ölçülür.
    S_SURUM_CIKTI="$(timeout 60 "$SMOKE_APP" --surum 2>/dev/null)"; S_KOD=$?
    S_SURUM="$(printf '%s\n' "$S_SURUM_CIKTI" | sed -n 's/^arena-ai \([0-9][0-9.]*\).*/\1/p' | head -1)"
    s_olc "--surum çalışıyor (sürüm: ${S_SURUM:-?})" "$([ "$S_KOD" -eq 0 ] && [ -n "$S_SURUM" ] && echo 1 || echo 0)"
    S_BEKLENEN="${ARENA_SMOKE_SURUM:-}"
    if [ -z "$S_BEKLENEN" ] && [ -f "$SMOKE_APP_DIR/.derleme-tamam" ]; then
        S_BEKLENEN="$(sed -n 's/^surum *:[[:space:]]*//p' "$SMOKE_APP_DIR/.derleme-tamam" | head -1)"
        [ "$S_BEKLENEN" = "bilinmiyor" ] && S_BEKLENEN=""
    fi
    if [ -n "$S_BEKLENEN" ]; then
        s_olc "--surum beklenen sürümle aynı ($S_BEKLENEN)" "$([ "$S_SURUM" = "$S_BEKLENEN" ] && echo 1 || echo 0)"
    else
        s_atla "--surum sürüm eşitliği" "beklenen sürüm bilinmiyor (ARENA_SMOKE_SURUM ya da .derleme-tamam gerekir)"
    fi

    # 4-6) Xvfb isteyen çekirdek maddeler.
    if ! command -v xvfb-run >/dev/null 2>&1; then
        s_atla "--selftest (Xvfb)" "xvfb-run yok"
        s_atla "--tani (Xvfb)" "xvfb-run yok"
        s_atla "GUI açılış + temiz kapanış" "xvfb-run yok"
        printf 'SONUÇ: DUMAN ÖLÇÜLEMEDİ (geçen=%s kalan=%s atlanan=%s) — xvfb-run gerekli\n' "$S_GECTI" "$S_KALDI" "$S_ATLANDI"
        exit 2
    fi

    timeout 240 xvfb-run -a "$SMOKE_APP" --no-sandbox --selftest --user-data-dir="$SMOKE_PROFIL" >"$SMOKE_GECICI/selftest.log" 2>&1
    S_KOD=$?
    s_olc "--selftest (Xvfb, çıkış 0)" "$([ "$S_KOD" -eq 0 ] && echo 1 || echo 0)"
    [ "$S_KOD" -eq 0 ] || tail -10 "$SMOKE_GECICI/selftest.log" | sed 's/^/      /'

    S_TANI_CIKTI="$(timeout 120 xvfb-run -a "$SMOKE_APP" --user-data-dir="$SMOKE_PROFIL" --tani 2>&1)"; S_KOD=$?
    if [ "$S_KOD" -eq 0 ] && printf '%s' "$S_TANI_CIKTI" | grep -q 'ÇALIŞIYOR'; then
        s_olc "--tani: çekmece ÇALIŞIYOR" 1
    else
        s_olc "--tani: çekmece ÇALIŞIYOR" 0
        printf '%s\n' "$S_TANI_CIKTI" | tail -8 | sed 's/^/      /'
    fi

    # GUI açılış/kapanış: gerçek AppImage, izole profil; logdan ölçülür.
    SMOKE_GUNLUK="$XDG_STATE_HOME/arena-ai/uygulama.log"
    SMOKE_SONUC="$SMOKE_GECICI/sonuc.txt"
    export SMOKE_APP SMOKE_PROFIL SMOKE_GUNLUK SMOKE_SONUC SMOKE_GECICI
    : >"$SMOKE_SONUC"
    timeout 150 xvfb-run -a env ARENA_ELECTRON_KAPALI=1 ARENA_AYNA_KAPALI=1 bash -c '
        setsid "$SMOKE_APP" --user-data-dir="$SMOKE_PROFIL" >"$SMOKE_GECICI/run.log" 2>&1 &
        PGID=$!
        ok=0
        for _i in $(seq 1 90); do
            if grep -q "çekmece oluşturuldu" "$SMOKE_GUNLUK" 2>/dev/null \
               && grep -q "pencere durumu: görünür=true" "$SMOKE_GUNLUK" 2>/dev/null; then ok=1; break; fi
            sleep 1
        done
        [ "$ok" = "1" ] && echo ACIYOR_OK >>"$SMOKE_SONUC" || echo ACIYOR_YOK >>"$SMOKE_SONUC"
        kill -TERM -- "-$PGID" 2>/dev/null || kill -TERM "$PGID" 2>/dev/null
        for _i in $(seq 1 15); do kill -0 "$PGID" 2>/dev/null || break; sleep 1; done
        if kill -0 "$PGID" 2>/dev/null; then
            kill -KILL -- "-$PGID" 2>/dev/null; echo KAPANIS_ZORLU >>"$SMOKE_SONUC"
        else
            echo KAPANIS_TEMIZ >>"$SMOKE_SONUC"
        fi
    ' >/dev/null 2>&1 || true
    s_olc "GUI açılış: pencere görünür + çekmece logu" "$(grep -q '^ACIYOR_OK$' "$SMOKE_SONUC" 2>/dev/null && echo 1 || echo 0)"
    s_olc "temiz kapanış (SIGTERM grubuna uydu)" "$(grep -q '^KAPANIS_TEMIZ$' "$SMOKE_SONUC" 2>/dev/null && echo 1 || echo 0)"
    sleep 2
    if pgrep -f "$SMOKE_PROFIL" >/dev/null 2>&1; then
        s_olc "çıkış sonrası süreç kalmadı" 0
        pkill -KILL -f "$SMOKE_PROFIL" 2>/dev/null || true
    else
        s_olc "çıkış sonrası süreç kalmadı" 1
    fi

    bilgi "elle bakılacaklar (yukarıda; yeşil sayılmaz)"
    printf 'SONUÇ: DUMAN (geçen=%s kalan=%s atlanan=%s)\n' "$S_GECTI" "$S_KALDI" "$S_ATLANDI"
    [ "$S_KALDI" -eq 0 ] && exit 0 || exit 1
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

# --on-kontrol: yayın/derleme öncesi hızlı kapı (Docker yok, SIR GEREKTİRMEZ).
#
# v3.113 — ÖLÇÜLEN AYRIM: kapı, CI'da (GitHub Actions) çalışıyor ama içine
# "yerel yayın + depo doğrulaması" adımı alınmıştı; o adım GİZLİ İMZALAMA
# ANAHTARI istiyor, anahtar tasarım gereği offline ve repoda YOK → CI koşusu
# kırmızıydı (ölçüm: "imzalama minisign olmadan geçti ✘ ... 3/15 geçti").
#
# v3.113 (ikinci tur) — BASİTLEŞTİRME: ayrı bir "--yayin-kontrol" bayrağı
# eklendi, sonra anlaşıldı ki GEREK DEĞİL: imzalama + depo doğrulaması
# zaten test paketinde (testler/hepsi.sh → yerel-yayin-test.sh) ve anahtar
# yoksa GÖRÜNÜR biçimde ATLANDI veriyor. Ayrıca anahtar olmadan yayın zaten
# mümkün değil. Bu yüzden ikinci bir kapı yerine tek kapı + ölçümün mevcut
# yerinde kalması tercih edildi (daha az makine, aynı kapsam).
if [ "${1:-}" = "--on-kontrol" ]; then
    bilgi "yayın ön kontrolü — Docker/AppImage derlemesi YOK"
    _on_kontrol_adimi "kabuk sözdizimi" bash -n arena-ai-appimage.sh guncelleme-yayinla.sh yayinla.sh derle-kapisi.sh testler/hepsi.sh testler/bozma-test.sh
    _on_kontrol_adimi "kaynak eşitliği" node testler/kaynak-test.js
    _on_kontrol_adimi "sürüm kilidi" node testler/surum-test.js
    _on_kontrol_adimi "ön-kapı (sızıntı/sürüklenme)" node testler/on-kapi-test.js
    _on_kontrol_adimi "yama imzası" node yamalar/uygula.js --dogrula
    if ! ls *.rej >/dev/null 2>&1; then bilgi ".rej yok (kısmi uygulama izi yok)"; else
        hata ".rej dosyaları var: $(ls *.rej) — kısmi uygulanmış yama"; exit 1; fi
    printf '\033[32mÖN KONTROL GEÇTİ\033[0m — yayın/derleme öncesi hızlı kapı temiz\n'
    printf '  (imzalama + depo doğrulaması test paketinde: bash testler/hepsi.sh)\n'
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
