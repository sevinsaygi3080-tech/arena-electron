#!/usr/bin/env bash
# =============================================================================
#  Arena AI — CANLI ELECTRON GÜNCELLEMESİ testi (v3.105)
#
#  Ölçülen zincir (kullanıcının bildirdiği sorun):
#    "Kurulu: 45.4.1 ... kurmak için ELECTRON_SURUM=45.5.0 ile yeniden derleyin"
#  Artık yeniden derleme GEREKMİYOR: uygulama GitHub'da yeni Electron'u görür,
#  zip'in SHA256'sını doğrular, kullanıcı dizinine açar, uygulama dizinini
#  kopyalar, KULLAN işaretini yazar ve BOŞTA kalınca yeni Electron ile açılır.
#
#  Gereksinim: output/ArenaAI-x86_64.AppImage (paket içi Electron 45.5.0'dan
#  ESKİ olmalı) + kasada electron-v45.5.0-linux-x64.zip.
#  Ağ: yalnız GitHub API + SHASUMS256.txt (zip kasada hazır).
#  Çıkış: 0 = geçti, 1 = kırık.
# =============================================================================
set -u
cd "$(dirname "$0")/.." || exit 1

GECICI=$(mktemp -d /tmp/arena-ecanli-XXXXXX)
TEMIZLENSIN=""
CIKIS=1
temizle() {
  for p in $TEMIZLENSIN; do kill "$p" 2>/dev/null; done
  sleep 1
  for p in $TEMIZLENSIN; do kill -9 "$p" 2>/dev/null; done
  pkill -f "$GECICI/squashfs-root" 2>/dev/null
  pkill -f "$GECICI/data/arena-ai/guncelleme/electron" 2>/dev/null
  [ "${ECANLI_KEEP:-0}" = "1" ] || rm -rf "$GECICI"
  rm -f /tmp/.X95-lock
}
trap temizle EXIT

basari=0; toplam=0
olc() { toplam=$((toplam+1)); if [ "$2" = "1" ]; then basari=$((basari+1)); printf '  ✔ %s\n' "$1"; else printf '  ✘ %s\n' "$1"; fi; }

APPIMAGE_ABS="$PWD/output/ArenaAI-x86_64.AppImage"
YENI_SURUM="45.5.0"
KASA_ZIP="${XDG_DATA_HOME:-$HOME/.local/share}/arena-ai/guncelleme/electron-v$YENI_SURUM-linux-x64.zip"
if [ ! -f "$APPIMAGE_ABS" ]; then
  echo "  ✘ output/ArenaAI-x86_64.AppImage yok — önce arena-ai-appimage.sh çalıştırın"
  echo "SONUÇ: 0/1"
  exit 1
fi
if [ ! -f "$KASA_ZIP" ]; then
  echo "  ✘ kasada electron zip yok ($KASA_ZIP)"
  echo "SONUÇ: 0/1"
  exit 1
fi

export HOME="$GECICI/home"
export XDG_DATA_HOME="$GECICI/data"
export XDG_CONFIG_HOME="$GECICI/home/.config"
export XDG_CACHE_HOME="$GECICI/home/.cache"
export XDG_STATE_HOME="$GECICI/home/.local/state"
mkdir -p "$HOME" "$XDG_DATA_HOME" "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME" "$XDG_STATE_HOME"
unset ELECTRON_RUN_AS_NODE
unset NODE_OPTIONS
export ARENA_URL="${ARENA_URL:-http://127.0.0.1:8123/}"

Xvfb :95 -screen 0 1280x800x24 > "$GECICI/xvfb.log" 2>&1 &
XVFB_PID=$!
TEMIZLENSIN="$TEMIZLENSIN $XVFB_PID"
sleep 2
export DISPLAY=:95

echo "--- CANLI ELECTRON GÜNCELLEMESİ ---"

# AppImage'ı aç (FUSE yok) ve paket içi Electron sürümünü öğren
( cd "$GECICI" && "$APPIMAGE_ABS" --appimage-extract >/dev/null 2>&1 ) || {
  echo "  ✘ AppImage açılamadı"; echo "SONUÇ: 0/1"; exit 1; }
CALISTIR="$GECICI/squashfs-root/AppRun"
export APPIMAGE="$CALISTIR"
PAKET_ELECTRON=$(grep -m1 'electron *: *[0-9]' "$GECICI/squashfs-root/AppRun" | sed 's/.*: *//; s/".*//')
echo "  paket içi Electron: $PAKET_ELECTRON"
if [ "$PAKET_ELECTRON" = "$YENI_SURUM" ]; then
  echo "  ATLANDI: paket içi Electron zaten $YENI_SURUM — canlı güncelleme ölçülemez"
  echo "SONUÇ: ATLANDI"
  exit 0
fi

# Zip'i sahte kullanıcı kasasına koy (indirme ayrı testte ölçülüyor; burada
# doğrulama + kurulum + devir zinciri ölçülür).
mkdir -p "$XDG_DATA_HOME/arena-ai/guncelleme"
cp "$KASA_ZIP" "$XDG_DATA_HOME/arena-ai/guncelleme/electron-v$YENI_SURUM-linux-x64.zip"

setsid "$CALISTIR" > "$GECICI/ilk.log" 2>&1 < /dev/null &
APPRUN_PID=$!
TEMIZLENSIN="$TEMIZLENSIN $APPRUN_PID"
GUNLUK="$XDG_STATE_HOME/arena-ai/uygulama.log"

bekle_kayit() {  # $1 = desen, $2 = saniye
  _n=0
  while [ "$_n" -lt "$2" ]; do
    grep -q "$1" "$GUNLUK" 2>/dev/null && return 0
    sleep 1; _n=$((_n+1))
  done
  return 1
}

# 1) Electron KANALI yeni sürümü gördü (v3.107: uygulama deposu varsayılan
#    KAPALI — kanal artık ayrı depodan okunur, günlük satırı da ondan gelir)
if bekle_kayit "Electron $YENI_SURUM (github)" 90; then
  olc "Electron kanalı yeni sürümü gördü ($YENI_SURUM)" 1
else
  olc "GitHub'de yeni Electron görüldü ($YENI_SURUM)" 0
  tail -8 "$GUNLUK" 2>/dev/null | sed 's/^/      /'
fi

# 2) Zip doğrulandı (SHA256)
bekle_kayit "zip DOĞRULANDI" 60
olc "zip SHA256 ile doğrulandı" "$([ $? -eq 0 ] && echo 1 || echo 0)"

KOK="$XDG_DATA_HOME/arena-ai/guncelleme/electron"
HEDEF="$KOK/$YENI_SURUM"

# 3) Kurulum + 4) KULLAN
bekle_kayit "kullanıcı dizinine kuruldu" 120
olc "Electron $YENI_SURUM kullanıcı dizinine kuruldu" "$([ $? -eq 0 ] && echo 1 || echo 0)"
olc "yeni electron ikili çalışıyor" "$([ -x "$HEDEF/electron" ] && "$HEDEF/electron" --version 2>/dev/null | grep -q "v$YENI_SURUM" && echo 1 || echo 0)"
olc "uygulama dizini kopyası var" "$([ -f "$HEDEF/app/main.js" ] && echo 1 || echo 0)"
olc "KULLAN işareti yazıldı" "$([ -r "$KOK/KULLAN" ] && [ "$(tr -d '[:space:]' < "$KOK/KULLAN")" = "$YENI_SURUM" ] && echo 1 || echo 0)"

# 5) BOŞTA DEVİR (60 sn boşta + 15 sn tik → 200 sn'ye kadar bekle)
#    DİKKAT: desen "boşta devirle etkinleşecek" ile KARIŞMAMALI (ölçüldü).
if bekle_kayit "boşta devir — yeni sürüm başlatıldı" 200; then
  olc "boşta devir yapıldı (yeniden derleme YOK)" 1
else
  olc "boşta devir yapıldı (yeniden derleme YOK)" 0
  tail -8 "$GUNLUK" 2>/dev/null | sed 's/^/      /'
fi

# 6) Yeni süreç: yeni electron + kopya app dizini (başlaması 40 sn'ye kadar sürebilir)
ANA_PID=""; ANA_CMD=""
for _t in $(seq 1 20); do
  for d in /proc/[0-9]*; do
    a=$( (tr '\0' ' ' < "$d/cmdline") 2>/dev/null ) || continue
    case "$a" in *"$HEDEF/electron"*) ;; *) continue ;; esac
    case "$a" in *"--type="*) continue ;; esac
    st=$(awk '{print $3}' "$d/stat" 2>/dev/null) || continue
    [ "$st" = "Z" ] && continue
    ANA_PID=$(basename "$d"); ANA_CMD=$a; break
  done
  [ -n "$ANA_PID" ] && break
  sleep 2
done
olc "yeni süreç yeni Electron ile çalışıyor" "$([ -n "$ANA_PID" ] && echo 1 || echo 0)"
case "$ANA_CMD" in
  *"$HEDEF/app"*) olc "yeni süreç KOPYA uygulama dizinini kullanıyor" 1 ;;
  *) olc "yeni süreç KOPYA uygulama dizinini kullanıyor" 0 ;;
esac
[ -n "$ANA_PID" ] && TEMIZLENSIN="$TEMIZLENSIN $ANA_PID"

# 7) Yeni sürecin günlüğü
sleep 5
if grep -q "uygulama başladı .* Electron $YENI_SURUM" "$GUNLUK" 2>/dev/null; then
  olc "yeni süreç günlüğü Electron $YENI_SURUM diyor" 1
else
  olc "yeni süreç günlüğü Electron $YENI_SURUM diyor" 0
  tail -6 "$GUNLUK" 2>/dev/null | sed 's/^/      /'
fi

# 8) Eski süreç kapandı
olc "eski süreç kapandı" "$([ -n "$ANA_PID" ] && ! kill -0 "$APPRUN_PID" 2>/dev/null && echo 1 || echo 0)"

echo "SONUÇ: $basari/$toplam"
[ "$basari" -eq "$toplam" ] && CIKIS=0
exit $CIKIS
