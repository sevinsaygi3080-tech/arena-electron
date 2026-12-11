#!/usr/bin/env bash
# =============================================================================
#  ANAHTAR YEDEK + RESTORE TATBİKATI — tek kopya anahtarın kurtarılabilirliği
#
#  ÖLÇÜLEN DURUM: gizli imza anahtarı diskte TEK kopyaydı; yedek aracı yoktu.
#  Kayıp = güncelleme zinciri kalıcı ölür (gömülü genel anahtar eşleşmez).
#  Bu test: yedek alınıp bozuk kopyayla bile reddedildiğini, tatbikatın gerçek
#  zinciri (imzala → repo geneliyle doğrula) geçirdiğini ÖLÇER.
#  Anahtar yoksa (CI) ATLANDI — yerel-yayin/ayna-paket ile aynı disiplin.
# =============================================================================
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

toplam=0; hata=0
olc() { toplam=$((toplam+1)); if [ "${2:-0}" = "1" ]; then printf '  ✔ %s\n' "$1"; else printf '  ✘ %s\n' "$1"; hata=$((hata+1)); fi; }

GIZLI_ANAHTAR_YOLU="${GIZLI_ANAHTAR:-${XDG_DATA_HOME:-$HOME/.local/share}/arena-ai/anahtar/arena-ai.key}"
if [ ! -f "$GIZLI_ANAHTAR_YOLU" ]; then
    echo "ATLANDI — gizli imzalama anahtarı yok (CI'da kasıtlı: anahtar offline, repo dışı)."
    echo "SONUÇ: ANAHTAR TATBİKATI ATLANDI (gizli anahtar yok)"
    exit 0
fi

G=$(mktemp -d /tmp/arena-anahtar-testi-XXXXXX) || exit 1
trap 'rm -rf "$G"' EXIT
BETIK="./guncelleme/anahtar-yedekle.sh"
KIMLIK_ILK="$(node -e "const fs=require('node:fs'),c=require('node:crypto');console.log(c.createHash('sha256').update(fs.readFileSync(process.argv[1])).digest('hex'))" "$GIZLI_ANAHTAR_YOLU" 2>/dev/null)"

# 1) Parmak izi: kimlik + özet basılıyor.
PF="$($BETIK parmakizi 2>&1)"; RC=$?
olc "parmakizi çalışıyor" "$([ "$RC" -eq 0 ] && echo 1 || echo 0)"
olc "parmakizinde kimlik var" "$(printf '%s' "$PF" | grep -q 'anahtar kimliği' && echo 1 || echo 0)"
KIMLIK="$(printf '%s\n' "$PF" | sed -n 's/.*: \([0-9a-f]*\)$/\1/p' | head -1)"

# 2) Yedekle → dosyalar + izinler + bilgi dosyası + roundtrip.
$BETIK yedekle "$G/yedek" > "$G/yedek.log" 2>&1; RC=$?
olc "yedekleme geçti" "$([ "$RC" -eq 0 ] && echo 1 || echo 0)"
olc "yedek anahtarı var" "$([ -f "$G/yedek/arena-ai.key" ] && echo 1 || echo 0)"
olc "yedek anahtar izni 600" "$([ "$(stat -c %a "$G/yedek/arena-ai.key" 2>/dev/null)" = "600" ] && echo 1 || echo 0)"
olc "YEDEK-BILGI roundtrip GECTI" "$(grep -q 'roundtrip doğrulama: GECTI' "$G/yedek/YEDEK-BILGI.txt" 2>/dev/null && echo 1 || echo 0)"
olc "YEDEK-BILGI kimliği parmakiziyle aynı" "$(grep -q "anahtar kimliği : $KIMLIK" "$G/yedek/YEDEK-BILGI.txt" 2>/dev/null && echo 1 || echo 0)"

# 3) Üzerine yazma koruması: --zorla'sız ikinci yedek RED.
$BETIK yedekle "$G/yedek" > "$G/ikinci.log" 2>&1; RC=$?
olc "ikinci yedek (zorlasız) reddedildi" "$([ "$RC" -ne 0 ] && echo 1 || echo 0)"

# 4) Tatbikat: sağlam yedek zinciri geçiyor.
$BETIK tatbikat "$G/yedek" > "$G/tatbikat.log" 2>&1; RC=$?
olc "tatbikat sağlam yedeği kabul etti" "$([ "$RC" -eq 0 ] && echo 1 || echo 0)"
olc "tatbikat RESTORE HAZIR dedi" "$(grep -q 'RESTORE HAZIR' "$G/tatbikat.log" && echo 1 || echo 0)"

# 5) Negatif: BOZUK kopya (anahtar boşaltılmış) tatbikatta RED.
# Not: dosyaya fazladan bayt eklemek RED değildir — imzala.js anahtarı DER
# kalıbıyla arar ve bulur; gerçek bozukluk (kesik/boş kopya) RED olmalı.
cp -r "$G/yedek" "$G/bozuk"
: > "$G/bozuk/arena-ai.key"
$BETIK tatbikat "$G/bozuk" > "$G/bozuk.log" 2>&1; RC=$?
olc "bozuk yedek tatbikatta reddedildi" "$([ "$RC" -ne 0 ] && echo 1 || echo 0)"

# 6) Negatif: EKSİK yedek (pub yok) RED; olmayan dizin RED.
cp -r "$G/yedek" "$G/eksik"; rm -f "$G/eksik/arena-ai.pub"
$BETIK tatbikat "$G/eksik" > "$G/eksik.log" 2>&1; RC=$?
olc "eksik yedek (pubsiz) reddedildi" "$([ "$RC" -ne 0 ] && echo 1 || echo 0)"
$BETIK tatbikat "$G/yok-boyle-dizin" > "$G/yok.log" 2>&1; RC=$?
olc "olmayan yedek dizini reddedildi" "$([ "$RC" -ne 0 ] && echo 1 || echo 0)"

# 7) Tatbikat gerçek anahtara DOKUNMADI (özeti aynı).
KIMLIK_SON="$(node -e "const fs=require('node:fs'),c=require('node:crypto');console.log(c.createHash('sha256').update(fs.readFileSync(process.argv[1])).digest('hex'))" "$GIZLI_ANAHTAR_YOLU" 2>/dev/null)"
olc "gerçek anahtar tatbikat sonrası değişmedi" "$([ "$KIMLIK_SON" = "$KIMLIK_ILK" ] && [ -n "$KIMLIK_SON" ] && echo 1 || echo 0)"

if [ "$hata" -eq 0 ]; then
    echo "SONUÇ: ANAHTAR TATBİKATI DOĞRU (geçen=$toplam, kalan=0)"
    exit 0
fi
echo "SONUÇ: ANAHTAR TATBİKATI BOZUK (geçen=$((toplam-hata)), kalan=$hata)"
exit 1
