#!/usr/bin/env bash
# =============================================================================
#  Eski-Electron FIXTURE AppImage üretimi — tek komut (elle tarif yerine)
#
#  NEDEN: electron-canli-guncelleme "kullanıcı katmanı paket sürümünden yeni"
#  yönünü ölçer; bu ancak güncel kaynaktan ESKİ Electron ile derlenmiş gerçek
#  bir AppImage (fixture) ile yapılabilir. Üretim daha önce yorum satırında
#  ELLE tarifti ("ayrı klonda ELECTRON_SURUM=<eski> derle") — unutuldu ve
#  fixture bayatladı (ölçüldü: 3.117.0 kaynaklı / Electron 45.6.1).
#
#  Bu betik:
#    1) kanal sürümünü ÖLÇER (uygulamayla aynı kaynak), ondan küçük en güncel
#       sürümü seçer (argüman verilirse onu kullanır),
#    2) AYRI worktree'de derler (ana output/ bozulmaz),
#    3) AppRun'daki paket Electron sürümünü ölçerek DOĞRULAR,
#    4) output/eski-appimage/ altına koyar.
#
#  Kullanım: bash testler/fixture-uret.sh [eski-surum]
# =============================================================================
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
. ./testler/e2e-yardimci.sh

SECILEN="${1:-}"
if [ -z "$SECILEN" ]; then
    KANAL="$(e2e_kanal_electron_surumu)"
    [ -n "$KANAL" ] || { echo "HATA: kanal sürümü ölçülemedi (ağ/GitHub API gerekli)"; exit 1; }
    SECILEN="$(timeout 30 curl -s -H 'User-Agent: ArenaAI-Fixture-Uret' \
        'https://api.github.com/repos/electron/electron/releases?per_page=100' \
      | grep -o '"tag_name": *"v[0-9][0-9.]*"' | grep -o '[0-9][0-9.]*[0-9]' \
      | sort -u | while read -r s; do
          [ "$(e2e_surum_karsilastir "$s" "$KANAL")" = "-1" ] && echo "$s"
        done | sort -t. -k1,1n -k2,2n -k3,3n | tail -1)"
    if [ -z "$SECILEN" ]; then
        echo "UYARI: kanaldan ($KANAL) küçük sürüm bulunamadı — yedek 45.7.0 deneniyor";
        SECILEN="45.7.0";
    fi
    echo "fixture sürümü ölçüldü: $SECILEN (kanal en yeni: $KANAL)"
else
    echo "fixture sürümü argümandan: $SECILEN"
fi

GECICI="$(mktemp -d /tmp/arena-fixture-klon-XXXXXX)" || exit 1
trap 'git worktree remove --force "$GECICI/klon" >/dev/null 2>&1 || true; rm -rf "$GECICI"' EXIT
git worktree add --detach "$GECICI/klon" HEAD >/dev/null 2>&1 || { echo "HATA: worktree açılamadı"; exit 1; }

echo "fixture derleniyor (Electron $SECILEN, ayrı worktree)..."
( cd "$GECICI/klon" && ELECTRON_SURUM="$SECILEN" ./arena-ai-appimage.sh >/dev/null 2>&1 ) \
    || { echo "HATA: fixture derlemesi başarısız"; exit 1; }
[ -s "$GECICI/klon/output/ArenaAI-x86_64.AppImage" ] \
    || { echo "HATA: fixture AppImage çıkmadı"; exit 1; }

# Önce GELİŞ yerinde doğrula (geçmezse var olan fixture'ın üstüne YAZMA).
# Not: e2e_appimage_electron_surumu MUTLAK yol ister (extract için cd yapar).
OLCULEN="$(e2e_appimage_electron_surumu "$GECICI/klon/output/ArenaAI-x86_64.AppImage" "$GECICI/olc")"
if [ "$OLCULEN" != "$SECILEN" ]; then
    echo "HATA: fixture sürümü doğrulanamadı (ölçülen: '${OLCULEN:-?}', beklenen: $SECILEN)"
    exit 1
fi
mkdir -p output/eski-appimage
cp -f "$GECICI/klon/output/ArenaAI-x86_64.AppImage" output/eski-appimage/ArenaAI-x86_64.AppImage \
    || { echo "HATA: fixture kopyalanamadı"; exit 1; }
echo "FIXTURE HAZIR: output/eski-appimage/ArenaAI-x86_64.AppImage (Electron $SECILEN, AppRun doğrulandı)"
