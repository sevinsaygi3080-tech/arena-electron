#!/usr/bin/env bash
# =============================================================================
#  Arena AI — GÜNCELLEME İMZA ANAHTARI YEDEĞİ + RESTORE TATBİKATI
#
#  NEDEN: gizli anahtar (~/.local/share/arena-ai/anahtar/arena-ai.key) TEK
#  kopya. Kaybolursa bir daha ASLA güncelleme imzalanamaz — uygulamaya gömülü
#  genel anahtarla eşleşen hiçbir imza üretilemez, tüm kanallar ölür.
#  Ölçüldü: diskte anahtarın yalnız tek kopyası var; yedek aracı yoktu.
#
#  KULLANIM:
#    ./guncelleme/anahtar-yedekle.sh yedekle   <hedef-dizin> [--zorla]
#    ./guncelleme/anahtar-yedekle.sh tatbikat  <yedek-dizin>
#    ./guncelleme/anahtar-yedekle.sh parmakizi
#
#  yedekle : anahtarı 0700/0600 ile hedefe kopyalar, YEDEK-BILGI.txt yazar ve
#            kopyayla GERÇEK imza roundtrip'i koşar (geçmezse yedek geçersizdir).
#  tatbikat: yedeği GEÇİCİ konuma kurup zinciri doğrular; gerçek anahtara
#            DOKUNMAZ. Restore = yedekteki dosyaları yerine kopyalamak
#            (YEDEK-BILGI.txt içindeki komut).
#  parmakizi: genel anahtar kimliği + sha256 (yedeğin doğru anahtar olduğunu
#            gözle doğrulamak için).
# =============================================================================
set -uo pipefail
BETIK_DIZINI="$(cd "$(dirname "$0")/.." && pwd)"
GIZLI_KAYNAK="${GIZLI_ANAHTAR:-${XDG_DATA_HOME:-$HOME/.local/share}/arena-ai/anahtar/arena-ai.key}"
GENEL="$BETIK_DIZINI/anahtarlar/arena-ai.pub"

hata() { printf '\033[31mHATA\033[0m %s\n' "$*"; }
bilgi() { printf '\033[36m==>\033[0m %s\n' "$*"; }
ok() { printf '\033[32mOK\033[0m %s\n' "$*"; }

command -v node >/dev/null 2>&1 || { hata "node yok — imza zinciri ölçülemiyor"; exit 1; }
[ -f "$GENEL" ] || { hata "genel anahtar yok: $GENEL"; exit 1; }

# Genel anahtar kimliği (minisign blob baytları 2..10) + dosya özeti.
kimlik_ve_ozet() { # $1 = pub dosyası → "<kimlik-hex> <sha256>"
    node - "$1" <<'NODE'
const fs = require('node:fs'), crypto = require('node:crypto');
const yol = process.argv[2];
const b64 = fs.readFileSync(yol, 'utf8').trim().split('\n')[1];
const blob = Buffer.from(b64, 'base64');
const kimlik = blob.subarray(2, 10).toString('hex');
const ozet = crypto.createHash('sha256').update(fs.readFileSync(yol)).digest('hex');
console.log(kimlik + ' ' + ozet);
NODE
}

# Verilen gizli anahtar kopyasıyla imza roundtrip'i: imzala → repo geneliyle doğrula.
roundtrip() { # $1 = gizli anahtar → 0 geçer, ≠0 geçersiz
    local gizli="$1" gecici
    gecici="$(mktemp -d /tmp/arena-anahtar-rt-XXXXXX)" || return 1
    printf 'arena-ai anahtar tatbikat dosyasi\n' > "$gecici/test.txt"
    if node "$BETIK_DIZINI/guncelleme/imzala.js" "$gecici/test.txt" \
         --yorum "anahtar-yedek-tatbikat" --cikti "$gecici/test.txt.minisig" \
         --anahtar "$gizli" >/dev/null 2>&1 \
       && node "$BETIK_DIZINI/guncelleme/imzala.js" --dogrula "$gecici/test.txt" \
         "$gecici/test.txt.minisig" --genel "$GENEL" >/dev/null 2>&1; then
        rm -rf "$gecici"; return 0
    fi
    rm -rf "$gecici"; return 1
}

case "${1:-}" in
parmakizi)
    set -- $(kimlik_ve_ozet "$GENEL")
    echo "anahtar kimliği : $1"
    echo "genel anahtar sha256: $2"
    exit 0
    ;;
yedekle)
    HEDEF="${2:-}"
    [ -n "$HEDEF" ] || { hata "kullanım: anahtar-yedekle.sh yedekle <hedef-dizin> [--zorla]"; exit 1; }
    [ -f "$GIZLI_KAYNAK" ] || { hata "gizli anahtar yok: $GIZLI_KAYNAK"; exit 1; }
    if [ -f "$HEDEF/arena-ai.key" ] && [ "${3:-}" != "--zorla" ]; then
        hata "hedefte zaten anahtar var: $HEDEF/arena-ai.key (üzerine yazmak için --zorla)"
        exit 1
    fi
    mkdir -p "$HEDEF" || { hata "hedef oluşturulamadı: $HEDEF"; exit 1; }
    chmod 700 "$HEDEF" || true
    ( umask 077 && cp -f "$GIZLI_KAYNAK" "$HEDEF/arena-ai.key" && cp -f "$GENEL" "$HEDEF/arena-ai.pub" ) \
        || { hata "kopyalama başarısız"; exit 1; }
    chmod 600 "$HEDEF/arena-ai.key" "$HEDEF/arena-ai.pub" || true
    set -- $(kimlik_ve_ozet "$GENEL")
    KIMLIK="$1"; OZET="$2"; RT=1
    roundtrip "$HEDEF/arena-ai.key" && RT=0
    DURUM="GECTI"; [ "$RT" -eq 1 ] && DURUM="GECERSIZ"
    {
        echo "Arena AI güncelleme imza anahtarı yedeği"
        echo "tarih        : $(date -u +%Y-%m-%dT%H:%M:%SZ)"
        echo "kaynak       : $GIZLI_KAYNAK"
        echo "anahtar kimliği : $KIMLIK"
        echo "genel anahtar sha256: $OZET"
        echo "roundtrip doğrulama: $DURUM"
        echo ""
        echo "GERİ YÜKLEME (restore):"
        echo "  mkdir -p ~/.local/share/arena-ai/anahtar && chmod 700 ~/.local/share/arena-ai/anahtar"
        echo "  cp arena-ai.key ~/.local/share/arena-ai/anahtar/ && chmod 600 ~/.local/share/arena-ai/anahtar/arena-ai.key"
        echo "  SONRA: ./guncelleme/anahtar-yedekle.sh tatbikat <bu-dizin>"
    } > "$HEDEF/YEDEK-BILGI.txt"
    chmod 600 "$HEDEF/YEDEK-BILGI.txt" || true
    if [ "$RT" -eq 0 ]; then
        ok "yedek hazır ve doğrulandı: $HEDEF (kimlik $KIMLIK)"
        exit 0
    fi
    hata "yedek GEÇERSİZ: kopya anahtarla imza roundtrip'i tutmadı ($HEDEF)"
    exit 1
    ;;
tatbikat)
    YEDEK="${2:-}"
    [ -n "$YEDEK" ] || { hata "kullanım: anahtar-yedekle.sh tatbikat <yedek-dizin>"; exit 1; }
    [ -f "$YEDEK/arena-ai.key" ] || { hata "yedekte gizli anahtar yok: $YEDEK/arena-ai.key"; exit 1; }
    [ -f "$YEDEK/arena-ai.pub" ] || { hata "yedekte genel anahtar yok: $YEDEK/arena-ai.pub"; exit 1; }
    bilgi "restore tatbikatı (geçici konum; gerçek anahtara dokunulmaz): $YEDEK"
    set -- $(kimlik_ve_ozet "$GENEL"); GENEL_KIMLIK="$1"
    set -- $(kimlik_ve_ozet "$YEDEK/arena-ai.pub"); YEDEK_KIMLIK="$1"
    if [ "$GENEL_KIMLIK" != "$YEDEK_KIMLIK" ]; then
        hata "yedek genel anahtarı repo geneliyle UYUŞMUYOR (kimlik $YEDEK_KIMLIK != $GENEL_KIMLIK)"
        exit 1
    fi
    ok "yedek genel anahtar kimliği repo geneliyle aynı ($GENEL_KIMLIK)"
    if roundtrip "$YEDEK/arena-ai.key"; then
        ok "yedek gizli anahtar zinciri doğrulandı (imzala → repo geneliyle doğrula)"
        ok "SONUÇ: RESTORE HAZIR — anahtar kaybı durumunda YEDEK-BILGI.txt'deki komutla geri yüklenebilir"
        exit 0
    fi
    hata "yedek gizli anahtar zinciri DOĞRULANAMADI (bozuk kopya?)"
    exit 1
    ;;
*)
    hata "kullanım: anahtar-yedekle.sh {yedekle <dizin> [--zorla]|tatbikat <dizin>|parmakizi}"
    exit 1
    ;;
esac
