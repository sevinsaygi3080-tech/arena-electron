#!/usr/bin/env bash
# =============================================================================
#  Arena AI — güncelleme paketi imzalama aracı
#
#  KULLANIM (kullanıcının makinesinde):
#     ./guncelleme-imzala.sh ArenaAI-x86_64.AppImage 1.0.1
#
#  Ürettiği dosyalar (güncelleme klasörüne kopyalanır):
#     ArenaAI-x86_64.AppImage
#     ArenaAI-x86_64.AppImage.minisig
#     guncelleme.json
#     guncelleme.json.minisig
#
#  Gizli anahtar: GIZLI_ANAHTAR ortam değişkeni →
#              ~/.local/share/arena-ai/anahtar/arena-ai.key (OFFLINE, repo DIŞINDA)
#              → anahtarlar/arena-ai.key (yalnız eski düzenek; uyarıyla).
#  KİMSEYE VERİLMEZ. Genel anahtar uygulamaya GÖMÜLÜDÜR; ayrıca dağıtılmaz.
#
#  NOT: `minisign` ikilisi ARTIK ZORUNLU DEĞİL. v3.107: ikili yoksa imza
#       guncelleme/imzala.js ile (Node crypto + saf JS BLAKE2b) aynı biçimde
#       üretilir ve doğrulanır. Uygulamanın kendisi de imzayı Node ile doğrular;
#       kullanıcı makinesinde minisign KURULU OLMAK ZORUNDA DEĞİLDİR.
# =============================================================================
set -euo pipefail

BETIK_SURUM="1.0.0"

bilgi() { printf '\033[36m==>\033[0m %s\n' "$*"; }
hata()  { printf '\033[31m[HATA]\033[0m %s\n' "$*" >&2; }

if [ $# -lt 2 ]; then
    echo "Kullanım: $0 <AppImage dosyası> <sürüm> [çıktı klasörü]"
    echo "Örnek   : $0 ArenaAI-x86_64.AppImage 1.0.1"
    exit 1
fi

PAKET="$1"
SURUM="$2"
CIKTI="${3:-$(cd "$(dirname "$0")" && pwd)/guncelleme-paketi}"
BETIK_DIZINI="$(cd "$(dirname "$0")" && pwd)"
# Gizli anahtar OFFLINE konumda aranır (v3.111 sonrası: repo ağacı dışında).
# Sıra: GIZLI_ANAHTAR → XDG offline yolu → repo yolu (eskisi, uyarıyla).
if [ -z "${GIZLI_ANAHTAR:-}" ]; then
  GIZLI_ANAHTAR="${XDG_DATA_HOME:-$HOME/.local/share}/arena-ai/anahtar/arena-ai.key"
  if [ ! -f "$GIZLI_ANAHTAR" ] && [ -f "$BETIK_DIZINI/anahtarlar/arena-ai.key" ]; then
    GIZLI_ANAHTAR="$BETIK_DIZINI/anahtarlar/arena-ai.key"
    bilgi "UYARI: gizli anahtar repo içinde ($GIZLI_ANAHTAR) — offline konuma taşıyın"
  fi
fi

if [ ! -f "$PAKET" ]; then
    hata "Paket dosyası yok: $PAKET"
    exit 1
fi
if [ ! -f "$GIZLI_ANAHTAR" ]; then
    hata "Gizli anahtar yok: $GIZLI_ANAHTAR"
    hata "Tek seferlik: anahtarı OFFLINE konuma kopyalayın (repo dışına):"
    hata "  mkdir -p ~/.local/share/arena-ai/anahtar && chmod 700 ~/.local/share/arena-ai/anahtar"
    hata "  cp anahtarlar/arena-ai.key ~/.local/share/arena-ai/anahtar/ && chmod 600 ~/.local/share/arena-ai/anahtar/arena-ai.key"
    exit 1
fi
MINISIGN=1
command -v minisign > /dev/null 2>&1 || MINISIGN=0
if [ "$MINISIGN" -eq 0 ]; then
    command -v node > /dev/null 2>&1 || { hata "ne minisign ne node var — imza üretilemez"; exit 1; }
    bilgi "minisign yok — yerleşik imzalayıcı kullanılacak (guncelleme/imzala.js)"
fi

# İmzalama/doğrulama: minisign varsa o, yoksa Node yolu. Biçim AYNI (Ed/ED).
imzala_dosya() {  # $1 = dosya, $2 = yorum
    if [ "$MINISIGN" -eq 1 ]; then
        rm -f "$1.minisig"
        minisign -S -s "$GIZLI_ANAHTAR" -m "$1" -t "$2" > /dev/null
    else
        node "$BETIK_DIZINI/guncelleme/imzala.js" "$1" --yorum "$2" \
            --cikti "$1.minisig" --anahtar "$GIZLI_ANAHTAR" > /dev/null
    fi
}

dogrula_dosya() {  # $1 = dosya
    if [ "$MINISIGN" -eq 1 ]; then
        minisign -V -P "$(sed -n '2p' "$BETIK_DIZINI/anahtarlar/arena-ai.pub")" -m "$1" > /dev/null
    else
        node "$BETIK_DIZINI/guncelleme/imzala.js" --dogrula "$1" "$1.minisig" \
            --genel "$BETIK_DIZINI/anahtarlar/arena-ai.pub" > /dev/null
    fi
}

case "$SURUM" in
    v*) SURUM="${SURUM#v}" ;;
esac
case "$SURUM" in
    *[!0-9A-Za-z.+-]*|'') hata "Sürüm geçersiz: '$SURUM'"; exit 1 ;;
    [0-9]*.[0-9]*.[0-9]*) : ;;
    *) hata "Sürüm biçimi 1.2.3 olmalı: '$SURUM'"; exit 1 ;;
esac

mkdir -p "$CIKTI"
PAKET_ADI="$(basename "$PAKET")"
cp -f "$PAKET" "$CIKTI/$PAKET_ADI"
chmod 755 "$CIKTI/$PAKET_ADI"

# sha256 (minisign'dan AYRI ikinci katman)
SHA256="$(sha256sum "$CIKTI/$PAKET_ADI" | cut -d' ' -f1)"
bilgi "sha256 = $SHA256"

# v3.99 — ayrı sha256 dosyası (minisign'dan bağımsız ikinci katman)
printf '%s  %s\n' "$SHA256" "$PAKET_ADI" > "$CIKTI/$PAKET_ADI.sha256"

# DELTA (.zsync) yalnız ZSYNC_URL verilmişse üretilir — yani uzak yayın kipinde.
# v3.107: adres yoksa .zsync ÜRETİLMEZ. Önceden zsyncmake varsa adressiz bir
# .zsync yazılıyordu; istemci dosyayı nereden çekeceğini bilemediği için bu
# sessizce tam indirmeye düşen ölü bir dosyaydı. Yerel depo kipinde (adres yok)
# delta zaten gereksiz: dosya diskten kopyalanıyor.
if [ -n "${ZSYNC_URL:-}" ]; then
    command -v zsyncmake >/dev/null 2>&1 || {
        hata "zsyncmake kurulu değil (uzak delta için gerekli): apt install zsync"; exit 1; }
    zsyncmake -u "$ZSYNC_URL" -o "$CIKTI/$PAKET_ADI.zsync" "$CIKTI/$PAKET_ADI" >/dev/null
fi

# 1) paketi imzala
bilgi "paket imzalanıyor…"
imzala_dosya "$CIKTI/$PAKET_ADI" "surum:$SURUM"

MANIFEST="$CIKTI/guncelleme.json"
# AYNA (Drive) — paket kimlikleri İMZALI manifestin içinde söylenir; ayna
# bunları ŞART koşar (yoksa "imzalı manifestte paket_id / paket_imza_id yok"
# hatası). Eskiden bu alanlar hiçbir araçla üretilemiyordu; ayna manifesti
# elle JSON düzenleyip imzalamak gerekiyordu. Artık:
#   PAKET_ID=... PAKET_IMZA_ID=... ./guncelleme-imzala.sh ...
# İkisi birlikte verilir, Drive kimlik alfabesi [A-Za-z0-9_-] denetlenir.
# İkisi de verilmezse manifest eskisi gibi (yerel depo biçimi) üretilir.
AYNA_ALAN=""
if [ -n "${PAKET_ID:-}" ] || [ -n "${PAKET_IMZA_ID:-}" ]; then
    if [ -z "${PAKET_ID:-}" ] || [ -z "${PAKET_IMZA_ID:-}" ]; then
        hata "PAKET_ID ve PAKET_IMZA_ID birlikte verilmeli (ayna ikisini de ister)"; exit 1
    fi
    case "$PAKET_ID" in *[!A-Za-z0-9_-]*) hata "PAKET_ID geçersiz karakter içeriyor: $PAKET_ID"; exit 1;; esac
    case "$PAKET_IMZA_ID" in *[!A-Za-z0-9_-]*) hata "PAKET_IMZA_ID geçersiz karakter içeriyor: $PAKET_IMZA_ID"; exit 1;; esac
    AYNA_ALAN=$(printf ',\n  "paket_id": "%s",\n  "paket_imza_id": "%s"' "$PAKET_ID" "$PAKET_IMZA_ID")
fi
# ELECTRON_SURUM verilirse manifest hangi Electron ile derlendiğini de söyler:
# istemci "sürüm aynı, Electron farklı" durumunu ayırt edebilsin.
if [ -n "${ELECTRON_SURUM:-}" ]; then
    printf '{\n  "surum": "%s",\n  "dosya": "%s",\n  "sha256": "%s",\n  "electron": "%s"%s\n}\n' \
        "$SURUM" "$PAKET_ADI" "$SHA256" "$ELECTRON_SURUM" "$AYNA_ALAN" > "$MANIFEST"
else
    printf '{\n  "surum": "%s",\n  "dosya": "%s",\n  "sha256": "%s"%s\n}\n' \
        "$SURUM" "$PAKET_ADI" "$SHA256" "$AYNA_ALAN" > "$MANIFEST"
fi

# 3) manifesti de imzala (manifest ile oynanamaz)
bilgi "manifest imzalanıyor…"
imzala_dosya "$MANIFEST" "surum:$SURUM"

# 4) imzaları KENDİ ÜRETTİĞİMİZ doğrulayıcıyla sına (minisign -V yeterli değil:
#    uygulama Node crypto kullanıyor ve Electron'da blake2b512 yok — saf JS yolu).
if [ "$MINISIGN" -eq 1 ]; then
    bilgi "imzalar doğrulanıyor (minisign -V)…"
else
    bilgi "imzalar doğrulanıyor (yerleşik doğrulayıcı)…"
fi
dogrula_dosya "$CIKTI/$PAKET_ADI" || { hata "paket imzası doğrulanamadı"; exit 1; }
dogrula_dosya "$MANIFEST" || { hata "manifest imzası doğrulanamadı"; exit 1; }

echo
printf '\033[32mHAZIR\033[0m — güncelleme paketi: %s\n' "$CIKTI"
echo "  $PAKET_ADI"
echo "  $PAKET_ADI.minisig"
echo "  guncelleme.json"
echo "  guncelleme.json.minisig"
echo
echo "Kurulum: bu dört dosyayı şu klasöre kopyalayın:"
echo "  ${XDG_DATA_HOME:-$HOME/.local/share}/arena-ai/guncelleme/"
echo
echo "Sonra uygulamada: Yardım → Güncellemeleri denetle"
