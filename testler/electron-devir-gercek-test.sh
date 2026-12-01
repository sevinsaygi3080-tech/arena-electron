#!/usr/bin/env bash
# =============================================================================
#  Arena AI — GERÇEK ELECTRON ÇALIŞMA ZAMANI DEVİRİ testi (v3.105)
#
#  Ölçülen: KULLAN işareti yazılmış bir kullanıcı dizinindeki Electron sürümü,
#  AppImage yeniden derlenmeden KULLANILIR MI? (kaynak: AppRun heredoc)
#
#  1) Gerçek electron zip (kasadaki) izole dizine açılır.
#  2) KULLAN işareti yazılır (45.5.0).
#  3) AppImage Xvfb altında çalıştırılır.
#  4) Ana electron sürecinin cmdline'ı KULLANICI DİZİNİ ikilisini göstermeli
#     (paket içindeki /usr/lib/arena-ai/electron DEĞİL).
#  5) Günlükte "uygulama başladı (... Electron 45.5.0)" satırı olmalı.
#
#  Gereksinim: output/ArenaAI-x86_64.AppImage + kasada electron zip'i.
#  Çıkış: 0 = geçti, 1 = kırık.
# =============================================================================
set -u
cd "$(dirname "$0")/.." || exit 1

GECICI=$(mktemp -d /tmp/arena-ezincir-XXXXXX)
TEMIZLENSIN=""
CIKIS=1
temizle() {
  for p in $TEMIZLENSIN; do kill "$p" 2>/dev/null; done
  sleep 1
  for p in $TEMIZLENSIN; do kill -9 "$p" 2>/dev/null; done
  [ "${EZIN_KEEP:-0}" = "1" ] || rm -rf "$GECICI"
  rm -f /tmp/.X94-lock
}
trap temizle EXIT

basari=0; toplam=0
olc() { toplam=$((toplam+1)); if [ "$2" = "1" ]; then basari=$((basari+1)); printf '  ✔ %s\n' "$1"; else printf '  ✘ %s\n' "$1"; fi; }

APPIMAGE_ABS="$PWD/output/ArenaAI-x86_64.AppImage"
KASA_ZIP="${XDG_DATA_HOME:-$HOME/.local/share}/arena-ai/guncelleme/electron-v45.5.0-linux-x64.zip"
if [ ! -f "$APPIMAGE_ABS" ]; then
  echo "  ✘ output/ArenaAI-x86_64.AppImage yok — önce arena-ai-appimage.sh çalıştırın"
  echo "SONUÇ: 0/1"
  exit 1
fi
if [ ! -f "$KASA_ZIP" ]; then
  echo "  ✘ kasada electron zip yok ($KASA_ZIP) — gerçek zincir ölçümü atlandı"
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

Xvfb :94 -screen 0 1280x800x24 > "$GECICI/xvfb.log" 2>&1 &
XVFB_PID=$!
TEMIZLENSIN="$TEMIZLENSIN $XVFB_PID"
sleep 2
export DISPLAY=:94
export ARENA_URL="${ARENA_URL:-http://127.0.0.1:8123/}"

echo "--- GERÇEK ELECTRON ÇALIŞMA ZAMANI ZİNCİRİ ---"

# 1) Zip'i izole kullanıcı dizinine aç (unzip/bsdtar/python3 — hangisi varsa)
ELEKTRON_KOK="$XDG_DATA_HOME/arena-ai/guncelleme/electron"
HEDEF="$ELEKTRON_KOK/45.5.0"
ACILDI=0
if command -v unzip >/dev/null 2>&1; then
  mkdir -p "$HEDEF" && unzip -q -o "$KASA_ZIP" -d "$HEDEF" >/dev/null 2>&1 && ACILDI=1
elif command -v bsdtar >/dev/null 2>&1; then
  mkdir -p "$HEDEF" && bsdtar -xf "$KASA_ZIP" -C "$HEDEF" >/dev/null 2>&1 && ACILDI=1
elif command -v python3 >/dev/null 2>&1; then
  mkdir -p "$HEDEF" && python3 -c 'import os,sys,zipfile
z=zipfile.ZipFile(sys.argv[1]); z.extractall(sys.argv[2])
for n in z.namelist():
    if not n.endswith("/"):
        try: os.chmod(os.path.join(sys.argv[2], n), 0o755)
        except Exception: pass' "$KASA_ZIP" "$HEDEF" >/dev/null 2>&1 && ACILDI=1
fi
olc "zip izole kullanıcı dizinine açıldı" "$ACILDI"
if [ "$ACILDI" != "1" ]; then echo "SONUÇ: $basari/$toplam"; exit 1; fi
chmod +x "$HEDEF/electron" 2>/dev/null
"$HEDEF/electron" --version >/dev/null 2>&1
olc "kullanıcı dizinindeki electron ikili koşuyor (--version)" "$([ $? -eq 0 ] && echo 1 || echo 0)"

# 2) KULLAN işareti
printf '45.5.0\n' > "$ELEKTRON_KOK/KULLAN"
olc "KULLAN işareti yazıldı (45.5.0)" 1

# 3) AppImage'ı çalıştır
# FUSE yoksa (sandbox/kapsayici) AppImage ACILIR ve AppRun calistirilir.
# NEDEN: bu testler FUSE olmayan ortamda da kosmali; AppImage dogrudan
# calistirilamazsa 'fuse: device not found' ile sessizce oluyordu.
if [ -e /dev/fuse ] && [ -r /dev/fuse ]; then
  CALISTIR="$APPIMAGE_ABS"
else
  ( cd "$GECICI" && "$APPIMAGE_ABS" --appimage-extract >/dev/null 2>&1 ) || {
    echo "  ✘ AppImage acilamadi (FUSE yok)"; echo "SONUÇ: 0/1"; exit 1; }
  CALISTIR="$GECICI/squashfs-root/AppRun"
  export APPIMAGE="$CALISTIR"
  echo "  (FUSE yok — AppImage acildi: $CALISTIR)"
fi

setsid "$CALISTIR" > "$GECICI/ilk.log" 2>&1 < /dev/null &
APPRUN_PID=$!
TEMIZLENSIN="$TEMIZLENSIN $APPRUN_PID"
sleep 12

# Ana electron süreci: cmdline KULLANICI dizinini göstermeli
ana_surecler() {
  # Ölçüt: izole kullanıcı dizinindeki electron binary'siyle koşan (--type=
  # OLMAYAN) ana süreç.
  # v3.111 — NOT (ölçüldü): bu filtrenin eskisi 'resources/app' ölçütüyle DeepAI'nin
  # kendi deepai-code sürecini (…/resources/app.asar/…) de eşleşti; ana süreç
  # yanlış tanımlanıyordu. Doğru ölçü: $HEDEF/electron binary'sinin kendisini
  # koşturan ve --type= olmadan konumda olan süreç (cmdline'da kaynak dizin
  # izi 'resources/app' / 'squashfs-root' / mount yolu olabilir).
  for d in /proc/[0-9]*; do
    a=$( (tr '\0' ' ' < "$d/cmdline") 2>/dev/null ) || continue
    case "$a" in *"$HEDEF/electron"*) ;; *) continue ;; esac
    case "$a" in *"--type="*) continue ;; esac
    st=$(awk '{print $3}' "$d/stat" 2>/dev/null) || continue
    [ "$st" = "Z" ] && continue
    echo "${d#/proc/} $a"
  done
}
ANA=$(ana_surecler | head -1)
ANA_PID=${ANA%% *}
ANA_CMD=${ANA#* }
olc "uygulama açıldı (electron PID $ANA_PID)" "$([ -n "$ANA_PID" ] && echo 1 || echo 0)"
# ana_surecler artik $HEDEF/electron binary'sine gore secildigi icin ana
# surucunun bulunmasi = KULLANICI DIZINI Electron'unun kullanildigi demektir.
# (cmdline'daki ikincil argüman resources/app/squashfs-root olabilir — binary
# olan $HEDEF/electron; ölçüt binary + --type= yoklugudur.)
if [ -n "$ANA_CMD" ]; then
  case "$ANA_CMD" in
    *"$HEDEF/electron --ozone-platform"*) olc "ana süreç KULLANICI DİZİNİ Electron'unu kullanıyor (45.5.0)" 1 ;;
    *"$HEDEF/electron"*) olc "ana süreç KULLANICI DİZİNİ Electron'unu kullanıyor (45.5.0)" 1 ;;
    *) olc "ana süreç KULLANICI DİZİNİ Electron'unu kullanıyor (45.5.0)" 0
       echo "      (cmdline: $ANA_CMD)" >&2 ;;
  esac
else
  olc "ana süreç KULLANICI DİZİNİ Electron'unu kullanıyor (45.5.0)" 0
fi

# 5) Günlükte sürüm satırı (v3.111: sabit 12 sn yerine sınırlı yoklama —
# yük altında uygulama başlangıcı gecikebiliyor; satır hiç gelmezse düşer)
GUNLUK="$XDG_STATE_HOME/arena-ai/uygulama.log"
_s=0
while [ "$_s" -lt 60 ]; do
  grep -q "uygulama başladı .* Electron 45.5.0" "$GUNLUK" 2>/dev/null && break
  sleep 1; _s=$((_s+1))
done
if grep -q "uygulama başladı .* Electron 45.5.0" "$GUNLUK" 2>/dev/null; then
  olc "günlükte Electron 45.5.0 kaydı var" 1
else
  olc "günlükte Electron 45.5.0 kaydı var" 0
  [ -f "$GUNLUK" ] && tail -6 "$GUNLUK" | sed 's/^/      /' >&2
fi

TEMIZLENSIN="$TEMIZLENSIN $ANA_PID"
echo "SONUÇ: $basari/$toplam"
[ "$basari" -eq "$toplam" ] && CIKIS=0
exit $CIKIS
