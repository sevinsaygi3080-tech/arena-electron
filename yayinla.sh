#!/usr/bin/env bash
# =============================================================================
#  Arena AI — yayın arşivi üretir ve GİZLİ ANAHTAR SIZMASINI engeller.
#
#  NEDEN: proje kökünde anahtarlar/arena-ai.key duruyor. Ağaç olduğu gibi
#  sıkıştırılıp yayınlanırsa özel imzalama anahtarı dağıtılır ve güncelleme
#  imzası tümüyle anlamsızlaşır. Bu betik arşivi üretir, hem yol hem İÇERİK
#  olarak tarar; sızma varsa arşivi siler ve sıfırdan farklı çıkar.
#
#  Kullanım: ./yayinla.sh [çıktı klasörü]
#  Çıktı   : output/yayin/arena-ai-kaynak-<sürüm>.tar.gz (+ .sha256)
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")"

bilgi() { printf '\033[36m==>\033[0m %s\n' "$*"; }
hata()  { printf '\033[31m[HATA]\033[0m %s\n' "$*" >&2; }

SURUM="${SURUM:-}"
if [ -z "$SURUM" ]; then
    SURUM="$(sed -n 's/^BETIK_SURUM="\(.*\)"$/\1/p' arena-ai-appimage.sh | head -1)"
fi
[ -n "$SURUM" ] || { hata "sürüm okunamadı (arena-ai-appimage.sh) — SURUM=... verin"; exit 1; }

CIKTI="${1:-output/yayin}"
mkdir -p "$CIKTI"
ARK="$CIKTI/arena-ai-kaynak-$SURUM.tar.gz"

bilgi "arşiv üretiliyor: $ARK"
tar -czf "$ARK" \
    --exclude='./output' \
    --exclude='./.git' \
    --exclude='./.yama' \
    --exclude='./anahtarlar/*.key' \
    --exclude='./anahtarlar/*.minisig' \
    --exclude='./*.AppImage' \
    --exclude='./dogrulama-*.png' \
    .

LISTE="$(tar -tzf "$ARK")"

# 1) YOL denetimi: gizli anahtar dosyası arşive girmiş mi?
if grep -Eq '(^|/)anahtarlar/[^/]*\.key$' <<< "$LISTE"; then
    hata "arşivde GİZLİ ANAHTAR dosyası var (anahtarlar/*.key)"
    rm -f "$ARK" "$ARK.sha256"
    exit 1
fi
bilgi "yol denetimi: gizli anahtar dosyası yok"

# 2) İÇERİK denetimi: minisign özel anahtar başlığı herhangi bir dosyada mı?
#    İki incelik: (a) boru yerine geçici dosya — grep erken çıkınca tar SIGPIPE
#    alır ve denetim sessizce 'geçer'; (b) aranan metin PARÇALANARAK kurulur,
#    çünkü betiğin kendisi de arşive girer ve düz yazılsa kendini sızıntı sanar
#    (ilk sürümde tam olarak bu oldu: temiz ağaçta bile HATA veriyordu).
GECICI="$(mktemp)"
trap 'rm -f "$GECICI"' EXIT
tar -xzOf "$ARK" > "$GECICI" 2>/dev/null || true
ISARET='minisign encrypted'
ISARET="$ISARET secret key"
if grep -qa "$ISARET" "$GECICI"; then
    hata "arşiv İÇERİĞİNDE minisign özel anahtarı var"
    rm -f "$ARK" "$ARK.sha256"
    exit 1
fi
bilgi "içerik denetimi: özel anahtar metni yok"

# 3) Genel anahtar arşivde OLMALI (derleme onu uygulamaya gömüyor)
if ! grep -q 'anahtarlar/arena-ai.pub' <<< "$LISTE"; then
    hata "genel anahtar arşivde yok (anahtarlar/arena-ai.pub)"
    rm -f "$ARK" "$ARK.sha256"
    exit 1
fi

SHA="$(sha256sum "$ARK" | cut -d' ' -f1)"
printf '%s  %s\n' "$SHA" "$(basename "$ARK")" > "$ARK.sha256"
bilgi "sha256 = $SHA"
echo
printf '\033[32mHAZIR\033[0m — %s\n' "$ARK"
