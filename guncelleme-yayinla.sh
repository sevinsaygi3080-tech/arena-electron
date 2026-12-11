#!/usr/bin/env bash
# =============================================================================
#  Arena AI — GÜNCELLEME YAYINI
#
#  İKİ KİP VAR:
#   1) YEREL DEPO (uzak repo GEREKMEZ)
#        ./guncelleme-yayinla.sh 3.107.0 --electron 45.4.1 --depo
#      Paket imzalanır ve doğrudan ~/.local/share/arena-ai/guncelleme içine
#      kopyalanır. Delta (.zsync) YOKTUR: dosya yerel diskten kopyalandığı için
#      zaten hızlıdır. minisign/zsyncmake KURULU OLMAK ZORUNDA DEĞİL (imza
#      guncelleme/imzala.js ile Node üzerinden üretilir).
#
#   2) UZAK YAYIN (HTTP/HTTPS + delta)
#        ./guncelleme-yayinla.sh 3.107.0 --electron 45.4.1 \
#            --taban https://ornek/arena/
#      .zsync üretilir (zsyncmake zorunlu) ve dosyalar bir URL tabanına yüklenir.
#
#  SEÇENEKLER
#    --electron <sürüm>   paket içi Electron sürümü (zorunlu)
#    --taban <URL>        uzak yayın tabanı; verilmezse yerel depo kipi
#    --depo[=DIR]         üretilen dosyaları depoya kopyala
#                         (varsayılan: ${XDG_DATA_HOME:-$HOME/.local/share}/arena-ai/guncelleme)
#    --var-olan <dosya>   yeniden derleme, var olan AppImage'ı kullan
#    --cikti <klasör>     ara çıktı klasörü (varsayılan: guncelleme-yayin)
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")"

bilgi() { printf '\033[36m==>\033[0m %s\n' "$*"; }
hata()  { printf '\033[31m[HATA]\033[0m %s\n' "$*" >&2; }

SURUM=""
ELECTRON=""
TABAN="${ARENA_YAYIN_TABANI:-}"
AYNA_ACIK=0
DEPO=""
VAR_OLAN=""
CIKTI="${CIKTI:-guncelleme-yayin}"
DERLE=1

DEPO_VARSAYILAN="${XDG_DATA_HOME:-$HOME/.local/share}/arena-ai/guncelleme"

while [ $# -gt 0 ]; do
    case "$1" in
        --electron) ELECTRON="$2"; shift 2 ;;
        --taban)    TABAN="$2"; shift 2 ;;
        --depo)     DEPO="$DEPO_VARSAYILAN"; shift ;;
        --depo=*)   DEPO="${1#--depo=}"; shift ;;
        --var-olan) VAR_OLAN="$2"; DERLE=0; shift 2 ;;
        --cikti)    CIKTI="$2"; shift 2 ;;
        --derleme-yok) DERLE=0; shift ;;
        --ayna) AYNA_ACIK=1; shift ;;
        -h|--help) sed -n '2,30p' "$0"; exit 0 ;;
        -*) hata "bilinmeyen seçenek: $1"; exit 1 ;;
        *)  [ -z "$SURUM" ] || { hata "fazla argüman: $1"; exit 1; }; SURUM="$1"; shift ;;
    esac
done

# --ayna: Drive aynası manifesti (paket_id / paket_imza_id alanlarıyla).
# İki aşama: önce paketi --ayna OLMADAN imzalayıp Drive'a yükleyin, kimlikleri
# alın; sonra --ayna ile manifesti üretip (varsa aynı dosyaları güncelleyerek)
# yükleyin. Kimlikler verilmeden --ayna sessizce yarım manifest ÜRETMEZ.
if [ "$AYNA_ACIK" -eq 1 ]; then
    [ -z "$TABAN" ] || { hata "--ayna --taban ile birlikte kullanılamaz (ayna delta kullanmaz)"; exit 1; }
    [ -n "${PAKET_ID:-}" ] && [ -n "${PAKET_IMZA_ID:-}" ] || {
        hata "--ayna için PAKET_ID ve PAKET_IMZA_ID gerekli (önce paketi Drive'a yükleyip kimlikleri alın)"; exit 1; }
fi

[ -n "$SURUM" ]    || { hata "sürüm gerekli: ./guncelleme-yayinla.sh 3.107.0 --electron 45.4.1 --depo"; exit 1; }
[ -n "$ELECTRON" ] || { hata "--electron gerekli (paket içi Electron sürümü)"; exit 1; }
case "$SURUM" in v*) SURUM="${SURUM#v}" ;; esac

if [ -n "$TABAN" ]; then
    TABAN="${TABAN%/}"
    # Delta isteniyorsa zsyncmake zorunlu: onsuz .zsync üretilmez ve istemci
    # sessizce tam indirmeye düşer (100+ MB). Sessiz gerileme yok, burada durur.
    command -v zsyncmake >/dev/null 2>&1 || {
        hata "zsyncmake kurulu değil (uzak delta için gerekli): apt install zsync"
        hata "yerel depo yeterliyse --taban VERMEYİN, --depo kullanın"
        exit 1; }
    # v3.113 — ANAHTAR ÇÖZÜMLEME TUTARSIZLIĞI DÜZELTİLDİ.
    # ÖLÇÜLEN KIRILMA: yayın betiği anahtarı YALNIZ offline yolda arıyordu ve
    # bulamayınca "repo içindeki anahtar" yedeğini KULLANMIYORDU; sonra bu
    # eksik yolu imzalayıcıya DIŞARIYA aktarıyordu. Sonuç: guncelleme-imzala.sh
    # "gizli anahtar yok" ile duruyordu — oysa imzalayıcının kendi çözümlemesi
    # (GIZLI_ANAHTAR -> XDG offline -> repo yolu) çalışıyordu. CI'da (offline
    # anahtar yok, repo yolu testte sahte) yayın zinciri kırılıyordu.
    # Artık İKİ betik AYNI sırayı kullanır: GIZLI_ANAHTAR -> XDG offline ->
    # repo yolu (uyarıyla). Uyarı sesi susmaz, sadece yol değişir.
    GIZLI_ANAHTAR="${GIZLI_ANAHTAR:-${XDG_DATA_HOME:-$HOME/.local/share}/arena-ai/anahtar/arena-ai.key}"
    if [ ! -f "$GIZLI_ANAHTAR" ] && [ -f "anahtarlar/arena-ai.key" ]; then
        GIZLI_ANAHTAR="anahtarlar/arena-ai.key"
        bilgi "UYARI: gizli anahtar repo içinde ($GIZLI_ANAHTAR) — offline konuma taşıyın"
    fi
    [ -f "$GIZLI_ANAHTAR" ] || { hata "gizli anahtar yok (GIZLI_ANAHTAR=... verin ya da offline: ~/.local/share/arena-ai/anahtar/arena-ai.key)"; export GIZLI_ANAHTAR; exit 1; }
    export GIZLI_ANAHTAR
else
    bilgi "kip: YEREL DEPO (delta yok, uzak repo gerekmez)"
fi

if [ -n "$VAR_OLAN" ]; then
    [ -f "$VAR_OLAN" ] || { hata "AppImage yok: $VAR_OLAN"; exit 1; }
    PAKET="$VAR_OLAN"
    bilgi "var olan AppImage kullanılıyor: $PAKET"
elif [ "$DERLE" -eq 1 ]; then
    PAKET="output/ArenaAI-x86_64.AppImage"
    bilgi "derleniyor: SURUM=$SURUM ELECTRON_SURUM=$ELECTRON"
    SURUM="$SURUM" ELECTRON_SURUM="$ELECTRON" ./arena-ai-appimage.sh
else
    PAKET="output/ArenaAI-x86_64.AppImage"
    [ -f "$PAKET" ] || { hata "AppImage yok: $PAKET"; exit 1; }
fi

PAKET_ADI="$(basename "$PAKET")"
ZSYNC_URL=""
[ -n "$TABAN" ] && ZSYNC_URL="$TABAN/$PAKET_ADI"

bilgi "imzalanıyor → $CIKTI"
ZSYNC_URL="$ZSYNC_URL" ELECTRON_SURUM="$ELECTRON" \
    PAKET_ID="${PAKET_ID:-}" PAKET_IMZA_ID="${PAKET_IMZA_ID:-}" \
    ./guncelleme-imzala.sh "$PAKET" "$SURUM" "$CIKTI"

GEREKLI="$PAKET_ADI $PAKET_ADI.minisig $PAKET_ADI.sha256 guncelleme.json guncelleme.json.minisig"
[ -n "$TABAN" ] && GEREKLI="$GEREKLI $PAKET_ADI.zsync"
for d in $GEREKLI; do
    [ -s "$CIKTI/$d" ] || { hata "üretilmedi: $CIKTI/$d"; exit 1; }
done
grep -q '"electron"' "$CIKTI/guncelleme.json" || { hata "manifestte electron alanı yok"; exit 1; }

if [ -n "$TABAN" ]; then
    GITTI="Şu adrese YÜKLEYİN (hepsi aynı klasör/release):
  $TABAN/"
else
    GITTI="Uzak yükleme YOK. Dosyalar şu yerel depoya kopyalanır:
  ${DEPO:-$DEPO_VARSAYILAN}"
fi

cat > "$CIKTI/YUKLE.txt" <<YUKLE
Arena AI — güncelleme yayını ($SURUM, Electron $ELECTRON)
Kişi: $( [ -n "$TABAN" ] && echo "UZAK YAYIN (delta)" || echo "YEREL DEPO" )

$GITTI

Dosyalar:
$(for d in $GEREKLI; do echo "  $d"; done)

$([ -n "$TABAN" ] && echo "zsync içindeki adres: $ZSYNC_URL
(file:// ile delta ÇALIŞMAZ; en az HTTP sunucusu gerekir.)" || echo "Delta (.zsync) yok — yerel kopya zaten hızlı.")

İstemci akışı: imzalı manifest → sha256 → paket → doğrulama → çıkışta atomik
değiştirme → yeniden başlatınca yeni sürüm/Electron devrede.
YUKLE

# --ayna kipinde YUKLE.txt'ye Drive adımları eklenir (yükleme elle yapılır;
# kimlikler manifestin içinde söylenir, bake sonraki derlemede).
if [ "$AYNA_ACIK" -eq 1 ]; then
    cat >> "$CIKTI/YUKLE.txt" <<'AYNAYUKLE'

DRIVE AYNASI (bu manifest ayna biçiminde üretildi):
  1) AppImage + .minisig dosyalarını Drive'a yükleyin (kimlikler manifestte:
     paket_id / paket_imza_id).
  2) guncelleme.json + guncelleme.json.minisig dosyalarını Drive'da AYNI
     dosyaları güncelleyerek yükleyin (kimlikler sabit kalır).
  3) Sonraki derlemede kimlikleri gömün:
       AYNA_MANIFEST_ID=<manifest-id> AYNA_MANIFEST_IMZA_ID=<imza-id> ./arena-ai-appimage.sh
AYNAYUKLE
fi

if [ -n "$DEPO" ]; then
    mkdir -p "$DEPO"
    chmod 700 "$DEPO" 2>/dev/null || true
    for d in $GEREKLI; do cp -f "$CIKTI/$d" "$DEPO/$d"; done
    bilgi "yerel depo güncellendi: $DEPO"
fi

echo
printf '\033[32mHAZIR\033[0m — %s (%s)\n' "$CIKTI" "$(du -sh "$CIKTI" | cut -f1)"
cat "$CIKTI/YUKLE.txt"
