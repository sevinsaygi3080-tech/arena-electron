#!/usr/bin/env bash
# =============================================================================
#  Arena AI — GERÇEK ELECTRON ÇALIŞMA ZAMANI DEVİRİ testi (v3.105 → v3.118)
#
#  Ölçülen: KULLAN işareti yazılmış bir kullanıcı dizinindeki Electron sürümü,
#  AppImage yeniden derlenmeden KULLANILIR MI? (kaynak: AppRun heredoc)
#
#  1) Gerçek electron zip (kasadaki, FIXTURE sürümünden YENİ olan) izole
#     kullanıcı dizinine açılır.
#  2) KULLAN işareti o sürümle yazılır.
#  3) Fixture AppImage Xvfb altında çalıştırılır.
#  4) Ana electron sürecinin cmdline'ı KULLANICI DİZİNİ ikilisini göstermeli
#     (paket içindeki /usr/lib/arena-ai/electron DEĞİL).
#  5) Günlükte "uygulama başladı (... Electron <KULLAN sürümü>)" satırı olmalı.
#
#  v3.118 — SÜRÜM SÜRÜKLENMESİ DÜZELTİLDİ (ÖLÇÜLDÜ): sürüm sabit ("45.5.0")
#  yazılıydı. Paket içi Electron v3.116'da 45.6.1'e yükselince KULLAN daha
#  ESKİ kaldı → AppRun doğru davranıp PAKET Electron'unu kullandı (KULLAN
#  kuralı: yalnız paketten YENİYSE kullan) ve test bunu "kırık" saydı (3/6).
#  Artık ölçüm yönü sabit değil ÖLÇÜLEREK kurulur:
#    * koşulan AppImage: ESKİ Electron'lu FIXTURE (güncel kaynaktan derlenmiş)
#    * KULLAN: kasadaki en yeni zip — fixture sürümünden KESİN BÜYÜK
#  Böylece ölçülen şey ürün kodu olur, testin kendi sabiti değil.
#
#  Gereksinim: fixture AppImage (bkz. testler/e2e-yardimci.sh) + kasada
#  fixture'dan yeni electron zip'i + Xvfb.
#  Çıkış: 0 = geçti, 1 = kırık YA DA ölçülemedi (sessiz yeşil yok).
# =============================================================================
set -u
cd "$(dirname "$0")/.." || exit 1
. "$(dirname "$0")/e2e-yardimci.sh"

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

echo "--- GERÇEK ELECTRON ÇALIŞMA ZAMANI ZİNCİRİ ---"

# --- Fixture (eski Electron'lu, güncel kaynak) ---
FIXTURE=$(e2e_eski_fixture)
if [ ! -f "$FIXTURE" ]; then
  # ÖLÇÜLEMEDİ ≠ GEÇTİ: eksik ön koşul sessizce yeşile dönmez.
  echo "  ✘ eski-Electron fixture AppImage yok: $FIXTURE"
  echo "      üret (AYRI klonda, gerçek output/ bozulmasın):"
  echo "        ELECTRON_SURUM=45.6.0 ./arena-ai-appimage.sh"
  echo "      sonra: ARENA_ESKI_APPIMAGE=<yol>/ArenaAI-x86_64.AppImage"
  echo "SONUÇ: 0/1"
  exit 1
fi
PAKET_ELECTRON=$(e2e_appimage_electron_surumu "$FIXTURE" "$GECICI/surum")
if [ -z "$PAKET_ELECTRON" ]; then
  echo "  ✘ fixture'ın paket Electron sürümü okunamadı (AppRun)"
  echo "SONUÇ: 0/1"
  exit 1
fi
YENI_SURUM=$(e2e_kasa_zip_ustu "$PAKET_ELECTRON")
if [ -z "$YENI_SURUM" ]; then
  echo "  ✘ kasada fixture sürümünden ($PAKET_ELECTRON) YENİ electron zip'i yok"
  echo "      kasa: $(e2e_kasa_dizini)"
  echo "SONUÇ: 0/1"
  exit 1
fi
KASA_ZIP="$(e2e_kasa_dizini)/electron-v$YENI_SURUM-linux-x64.zip"
echo "  fixture paket Electron: $PAKET_ELECTRON   KULLAN hedefi: $YENI_SURUM"

export HOME="$GECICI/home"
export XDG_DATA_HOME="$GECICI/data"
export XDG_CONFIG_HOME="$GECICI/home/.config"
export XDG_CACHE_HOME="$GECICI/home/.cache"
export XDG_STATE_HOME="$GECICI/home/.local/state"
mkdir -p "$HOME" "$XDG_DATA_HOME" "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME" "$XDG_STATE_HOME"
unset ELECTRON_RUN_AS_NODE
unset NODE_OPTIONS
e2e_x11_ortami

Xvfb :94 -screen 0 1280x800x24 > "$GECICI/xvfb.log" 2>&1 &
XVFB_PID=$!
TEMIZLENSIN="$TEMIZLENSIN $XVFB_PID"
sleep 2
export DISPLAY=:94
export ARENA_URL="${ARENA_URL:-http://127.0.0.1:8123/}"

# 1) Zip'i izole kullanıcı dizinine aç (unzip/bsdtar/python3 — hangisi varsa)
ELEKTRON_KOK="$XDG_DATA_HOME/arena-ai/guncelleme/electron"
HEDEF="$ELEKTRON_KOK/$YENI_SURUM"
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
olc "zip izole kullanıcı dizinine açıldı ($YENI_SURUM)" "$ACILDI"
if [ "$ACILDI" != "1" ]; then echo "SONUÇ: $basari/$toplam"; exit 1; fi
chmod +x "$HEDEF/electron" 2>/dev/null
"$HEDEF/electron" --version >/dev/null 2>&1
olc "kullanıcı dizinindeki electron ikili koşuyor (--version)" "$([ $? -eq 0 ] && echo 1 || echo 0)"

# 2) KULLAN işareti
printf '%s\n' "$YENI_SURUM" > "$ELEKTRON_KOK/KULLAN"
olc "KULLAN işareti yazıldı ($YENI_SURUM > paket $PAKET_ELECTRON)" 1

# 3) Fixture AppImage'ı çalıştır
# FUSE yoksa (sandbox/kapsayici) AppImage ACILIR ve AppRun calistirilir.
if [ -e /dev/fuse ] && [ -r /dev/fuse ]; then
  CALISTIR="$FIXTURE"
else
  ( cd "$GECICI" && "$FIXTURE" --appimage-extract >/dev/null 2>&1 ) || {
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
  # koşturan ve --type= olmadan konumda olan süreç.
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
if [ -n "$ANA_CMD" ]; then
  case "$ANA_CMD" in
    *"$HEDEF/electron"*) olc "ana süreç KULLANICI DİZİNİ Electron'unu kullanıyor ($YENI_SURUM)" 1 ;;
    *) olc "ana süreç KULLANICI DİZİNİ Electron'unu kullanıyor ($YENI_SURUM)" 0
       echo "      (cmdline: $ANA_CMD)" >&2 ;;
  esac
else
  olc "ana süreç KULLANICI DİZİNİ Electron'unu kullanıyor ($YENI_SURUM)" 0
  # KULLAN kuralı ateşlenmediyse asıl sebep günlükte: paket sürümü ne diyor?
  [ -f "$XDG_STATE_HOME/arena-ai/uygulama.log" ] && tail -6 "$XDG_STATE_HOME/arena-ai/uygulama.log" | sed 's/^/      /' >&2
fi

# 5) Günlükte sürüm satırı (v3.111: sabit 12 sn yerine sınırlı yoklama —
# yük altında uygulama başlangıcı gecikebiliyor; satır hiç gelmezse düşer)
GUNLUK="$XDG_STATE_HOME/arena-ai/uygulama.log"
_s=0
while [ "$_s" -lt 60 ]; do
  grep -q "uygulama başladı .* Electron $YENI_SURUM" "$GUNLUK" 2>/dev/null && break
  sleep 1; _s=$((_s+1))
done
if grep -q "uygulama başladı .* Electron $YENI_SURUM" "$GUNLUK" 2>/dev/null; then
  olc "günlükte Electron $YENI_SURUM kaydı var" 1
else
  olc "günlükte Electron $YENI_SURUM kaydı var" 0
  [ -f "$GUNLUK" ] && tail -6 "$GUNLUK" | sed 's/^/      /' >&2
fi

TEMIZLENSIN="$TEMIZLENSIN $ANA_PID"
echo "SONUÇ: $basari/$toplam"
[ "$basari" -eq "$toplam" ] && CIKIS=0
exit $CIKIS
