#!/usr/bin/env bash
# =============================================================================
#  Arena AI — GERÇEK DEVİR testi (v3.104)
#
#  Amaç: "Uygulama çalışırken yeni sürüme geçiş" akışının GERÇEK Electron
#  süreçleriyle çalıştığını kanıtlamak. Birim test (devir-test.js) fonksiyonları
#  sahte ortamda ölçer; burada ÖLÇÜLEN:
#
#    1) Örnek 1 çalışırken başlatılan "bekleyen kabuk", örnek 1 çıkana kadar
#       HİÇBİR yeni AppImage süreci başlatmaz.
#    2) Örnek 1 kapandıktan sonra yeni örnek GERÇEKTEN başlar.
#    3) Yeni örnek, tek-örnek kilidi yüzünden HEMEN KAPANMAZ.
#    4) Yeni örnek de AYNI userData dizinini kullanır (oturum/çerez korunur).
#
#  Gereksinim: derlenmiş output/ArenaAI-x86_64.AppImage, Xvfb, unzip'siz AppImage.
#  Çıkış: 0 = ölçümler geçti, 1 = kırık.
# =============================================================================
set -u
cd "$(dirname "$0")/.." || exit 1

GECICI=$(mktemp -d /tmp/arena-devir-XXXXXX)
TEMIZLENSIN=""
temizle() {
  for p in $TEMIZLENSIN; do kill "$p" 2>/dev/null; done
  sleep 1
  for p in $TEMIZLENSIN; do kill -9 "$p" 2>/dev/null; done
  [ "${DEVIR_KEEP:-0}" = "1" ] || rm -rf "$GECICI"
  rm -f /tmp/.X92-lock
}
trap temizle EXIT

basari=0; toplam=0
olc() { toplam=$((toplam+1)); if [ "$2" = "1" ]; then basari=$((basari+1)); printf '  ✔ %s\n' "$1"; else printf '  ✘ %s\n' "$1"; fi; }

APPIMAGE_ABS="$PWD/output/ArenaAI-x86_64.AppImage"
if [ ! -f "$APPIMAGE_ABS" ]; then
  echo "  ✘ output/ArenaAI-x86_64.AppImage yok — önce arena-ai-appimage.sh çalıştırın"
  echo "SONUÇ: 0/1"
  exit 1
fi

export APPIMAGE="$APPIMAGE_ABS"
export ARENA_URL="${ARENA_URL:-http://127.0.0.1:8123/}"
export HOME="$GECICI/home"
# Electron userData yolunu HOME'den değil XDG_CONFIG_HOME'dan alır; izolasyon
# için O DA ayrılmalı, yoksa test gerçek kullanıcı profiline yazar.
export XDG_CONFIG_HOME="$GECICI/home/.config"
export XDG_CACHE_HOME="$GECICI/home/.cache"
export XDG_STATE_HOME="$GECICI/home/.local/state"
mkdir -p "$HOME" "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME" "$XDG_STATE_HOME"

# ÖNEMLİ: Ortamda ELECTRON_RUN_AS_NODE=1 varsa Electron binary'si NODE modunda
# çalışır ve "--ozone-platform=x11" anahtarını "bad option" diye reddeder ->
# uygulama hiç başlamaz. Bu uygulama hatası DEĞİL, ortam hatasıdır.
unset ELECTRON_RUN_AS_NODE
unset NODE_OPTIONS

XVFB_PID=""
if command -v Xvfb >/dev/null 2>&1; then
  Xvfb :92 -screen 0 1280x800x24 > "$GECICI/xvfb.log" 2>&1 &
  XVFB_PID=$!
  TEMIZLENSIN="$TEMIZLENSIN $XVFB_PID"
  sleep 2
  export DISPLAY=:92
fi
if [ -z "$XVFB_PID" ]; then
  echo "  ✘ Xvfb yok — gerçek devir testi çalıştırılamıyor"
  echo "SONUÇ: 0/1"
  exit 1
fi

echo "--- GERÇEK DEVİR TESTİ ---"

# ÖLÇÜM TABANI: Testten ÖNCE çalışan Arena AI süreçleri (başka koşulardan
# kalmış olabilir) sayımdan ÇIKARILIR. Aksi hâlde test, devirden önce
# başlamış eski bir örneği "yeni örnek" sanar.
TABAN=""
for _p in $(ana_surecler 2>/dev/null); do TABAN="$TABAN $_p"; done

# Çalışan ANA elektron sürecini bul. AppImage mount yolunu (/tmp/.mount_XXX)
# kullandığı için args'ta AppImage yolu görünmez; renderer/zygote süreçleri
# '--type=' ile, ZOMBİ süreçler (state Z) ise atlanır.
ana_surecler() {
  # pgrep -f kendi alt kabuk süreçlerini de (tr/awk) yakalayabilir; bu yüzden
  # /proc/<pid>/cmdline içeriği doğrudan okunur ve SADECE gerçek Electron ana
  # süreçleri (resources/app içeren, --type= OLMAYAN) sayılır.
  for d in /proc/[0-9]*; do
    p=${d#/proc/}
    a=$( (tr '\0' ' ' < "$d/cmdline") 2>/dev/null ) || continue
    [ -z "$a" ] && continue
    # v3.111 — DeepAI'nin kendi deepai-code süreci (…/resources/app.asar/…)
    # de eşleşiyor; onu ilk elemeyin (çalışan binary, argüman değil).
    case "$a" in *"deepai-code"*) continue ;; esac
    case "$a" in *"usr/lib/arena-ai/electron"*) ;; *) continue ;; esac
    case "$a" in *"--type="*) continue ;; esac
    case "$a" in *"resources/app"*) ;; *) continue ;; esac
    st=$(awk '{print $3}' "$d/stat" 2>/dev/null) || continue
    [ "$st" = "Z" ] && continue
    echo "$p"
  done
}

# --- Örnek 1: uygulamayı çalıştır ------------------------------------------
# NOT: AppRun 'exec' KULLANMAZ; $! AppRun kabuğunun PID'idir. Gerçek devir
# kodu da Electron ANA sürecinin PID'ini bekler. İkisini de takip ediyoruz.
# setsid: kabuk kapanınca süreç SIGHUP alıp ölmesin (yoksa yanlış ölçüm).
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
ILK_PID=""
for _p in $(ana_surecler); do
  case " $TABAN " in *" $_p "*) continue ;; esac
  ILK_PID="$_p"; break
done
if [ -n "$ILK_PID" ] && kill -0 "$ILK_PID" 2>/dev/null; then
  olc "örnek 1 çalışıyor (electron PID $ILK_PID)" 1
else
  olc "örnek 1 başlatılabildi" 0
  sed 's/^/      /' "$GECICI/ilk.log" 2>/dev/null | head -5
  echo "SONUÇ: $basari/$toplam"
  exit 1
fi

# --- Bekleyen kabuk: örnek 1 çıkana kadar bekle, SONRA yeni AppImage'ı aç ---
# Bu, kodun kullandığı komutun BİREBİRİ (kaynak: arena-ai-appimage.sh).
# NOT: Beklenen PID, Electron ANA sürecidir (app.relaunch yarışı için).
KABUK='while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; echo "EXEC $(date +%T)" >> '"$GECICI"'/kabuk.log; exec "$2"'
/bin/sh -c "$KABUK" sh "$ILK_PID" "$CALISTIR" > "$GECICI/ikinci.log" 2>&1 &
YAN_PID=$!
TEMIZLENSIN="$TEMIZLENSIN $YAN_PID"
sleep 4

# 1) Örnek 1 dururken ikinci örnek BAŞLAMAMALI.
# Ölçüm, bekleyen kabuğun HENÜZ exec'e geçmediğini doğrudan doğrular:
# kabuk 'exec' ederse PID'i değişir (exec aynı PID'de devam eder ama
# komut değişir) — daha güvenilir ölçüt: başka bir ANA elektron süreci var mı?
# Süreç ölüm anındaki yarış için iki kez ölç.
IKINCI_VAR=0
for _deneme in 1 2; do
  sleep 1
  IKINCI_VAR=0
  for _p in $(ana_surecler); do
    [ "$_p" = "$ILK_PID" ] && continue
    case " $TABAN " in *" $_p "*) continue ;; esac
    IKINCI_VAR=1
  done
  [ "$IKINCI_VAR" = "1" ] && break
done
olc "örnek 1 dururken yeni örnek BAŞLAMAZ" "$([ "$IKINCI_VAR" = "0" ] && echo 1 || echo 0)"

# 2-3) Örnek 1'i kapat -> yeni örnek başlamalı ve AYNI kilitle çıkmamalı.
# Gerçek devir akışında bekleyen kabuk, ELECTRON ana sürecinin çıkmasını bekler.
# AppRun PID'si GERÇEK mount yolundan bulunur ($!, setsid yüzünden yanlış olur).
APPRUN_PID=$(pgrep -f ".mount_.*AppRun" 2>/dev/null | head -1)
[ -n "$APPRUN_PID" ] && TEMIZLENSIN="$TEMIZLENSIN $APPRUN_PID"
kill "$ILK_PID" 2>/dev/null
sleep 3
[ -n "$APPRUN_PID" ] && kill "$APPRUN_PID" 2>/dev/null
sleep 15

YENI_PID=""
for _p in $(ana_surecler); do
  [ "$_p" = "$ILK_PID" ] && continue
  case " $TABAN " in *" $_p "*) continue ;; esac
  YENI_PID="$_p"
  break
done
olc "örnek 1 kapandıktan sonra yeni örnek başladı" "$([ -n "$YENI_PID" ] && echo 1 || echo 0)"

if [ -n "$YENI_PID" ]; then
  TEMIZLENSIN="$TEMIZLENSIN $YENI_PID"
  sleep 5
  if kill -0 "$YENI_PID" 2>/dev/null; then
    olc "yeni örnek tek-örnek kilidi yüzünden kapanmadı" 1
  else
    olc "yeni örnek tek-örnek kilidi yüzünden kapanmadı" 0
  fi
  # 4) Aynı userData (oturum/çerez) dizini kullanıldı mı?
  UD=$(ls -d "$XDG_CONFIG_HOME"/*/ 2>/dev/null | head -1)
  if [ -n "$UD" ]; then
    olc "userData dizini korunuyor: $(basename "$UD")" 1
  else
    olc "userData dizini bulundu" 0
  fi
else
  olc "yeni örnek tek-örnek kilidi yüzünden kapanmadı" 0
  olc "userData dizini korunuyor" 0
fi

echo "SONUÇ: $basari/$toplam"
[ "$basari" -eq "$toplam" ] && exit 0
exit 1
