#!/usr/bin/env bash
# =============================================================================
#  Arena AI — CANLI ELECTRON GÜNCELLEMESİ testi (v3.105 → v3.118)
#
#  Ölçülen zincir (kullanıcının bildirdiği sorun):
#    "Kurulu: 45.4.1 ... kurmak için ELECTRON_SURUM=45.5.0 ile yeniden derleyin"
#  Artık yeniden derleme GEREKMİYOR: uygulama kanalda yeni Electron'u görür,
#  zip'in SHA256'sını doğrular, kullanıcı dizinine açar, uygulama dizinini
#  kopyalar, KULLAN işaretini yazar ve BOŞTA kalınca yeni Electron ile açılır.
#
#  v3.118 — SÜRÜM SÜRÜKLENMESİ DÜZELTİLDİ (ÖLÇÜLDÜ): hedef sürüm sabit
#  ("45.5.0") yazılıydı. Paket içi Electron 45.6.1'e yükselince kanal "yeni
#  sürüm yok" dedi; zincir HİÇ başlamadı ama test kendi sabitini bekleyip
#  kırmızı kaldı (0/7, 124 zaman aşımı). Artık:
#    * koşulan uygulama: ESKİ Electron'lu FIXTURE (güncel kaynaktan derlenmiş)
#    * hedef sürüm: kanalın (npm/github) okuduğu EN YENİ sürüm, ÖLÇÜLEREK
#  Ön koşul: kanaldaki en yeni sürüm fixture'ın paket sürümünden BÜYÜK olmalı;
#  değilse zincir ölçülemez ve test bunu ATLANDI diye AÇIKÇA söyler.
#
#  Gereksinim: fixture AppImage (bkz. testler/e2e-yardimci.sh), Xvfb, ağ
#  (yalnız kanal + SHASUMS256.txt; zip kasada varsa indirme yapılmaz).
#  Çıkış: 0 = geçti/atlandı, 1 = kırık ya da ölçülemedi.
# =============================================================================
set -u
cd "$(dirname "$0")/.." || exit 1
. "$(dirname "$0")/e2e-yardimci.sh"

GECICI=$(mktemp -d /tmp/arena-ecanli-XXXXXX)
TEMIZLENSIN=""
CIKIS=1
temizle() {
  for p in $TEMIZLENSIN; do kill "$p" 2>/dev/null; done
  sleep 1
  for p in $TEMIZLENSIN; do kill -9 "$p" 2>/dev/null; done
  pkill -f "$GECICI/squashfs-root" 2>/dev/null
  pkill -f "$GECICI/data/arena-ai/guncelleme/electron" 2>/dev/null
  # v3.118 — ÖLÇÜLDÜ: boşta devirle başlayan süreç, yeni Electron'u KULLANICI
  # kasasından (~/.local/share/arena-ai/guncelleme/electron) da açabilir;
  # bu makinede 45.6.2 oraya kurulu. Böyle bir süreç testten SONRA yaşamaya
  # devam edip sonraki koşuları kirletiyordu (ölçüldü: 5 süreç). Artık o da
  # temizlenir.
  pkill -f "$HOME/.local/share/arena-ai/guncelleme/electron" 2>/dev/null
  [ "${ECANLI_KEEP:-0}" = "1" ] || rm -rf "$GECICI"
  rm -f /tmp/.X95-lock
}
trap temizle EXIT

basari=0; toplam=0
olc() { toplam=$((toplam+1)); if [ "$2" = "1" ]; then basari=$((basari+1)); printf '  ✔ %s\n' "$1"; else printf '  ✘ %s\n' "$1"; fi; }

echo "--- CANLI ELECTRON GÜNCELLEMESİ ---"

# --- Fixture (eski Electron'lu, güncel kaynak) ---
FIXTURE=$(e2e_eski_fixture)
if [ ! -f "$FIXTURE" ]; then
  echo "  ✘ eski-Electron fixture AppImage yok: $FIXTURE"
  echo "      üret (AYRI klonda): ELECTRON_SURUM=45.6.0 ./arena-ai-appimage.sh"
  echo "      sonra: ARENA_ESKI_APPIMAGE=<yol>/ArenaAI-x86_64.AppImage"
  echo "SONUÇ: 0/1"
  exit 1
fi
PAKET_ELECTRON=$(e2e_appimage_electron_surumu "$FIXTURE" "$GECICI")
if [ -z "$PAKET_ELECTRON" ]; then
  echo "  ✘ fixture'ın paket Electron sürümü okunamadı (AppRun)"
  echo "SONUÇ: 0/1"
  exit 1
fi
echo "  paket içi Electron (fixture): $PAKET_ELECTRON"

# --- Hedef sürüm: KANALIN okuduğu sürüm (sabit yazılmaz) ---
# Uygulama kanaldan en yeni Electron sürümünü okur ve KURULU sürümle
# karşılaştırır. Testin beklentisi de AYNI kaynaktan gelmeli;
# ulaşılamazsa kasadaki en yeni zip'e düşülür (ve bu AÇIKÇA yazılır).
# v3.118 — ÖLÇÜLEN HATA: burada `npm view electron version` okunuyordu, uygulama
# ise GitHub releases/latest okuyor. İkisi ayrışınca (npm latest=45.6.1,
# GitHub latest=45.6.2) test ürünün HİÇ hedeflemediği sürümü bekledi → 3/11
# yanlış kırmızı; oysa ürün 45.6.2'yi kurdu ve devretti. Artık ürünle aynı
# kaynak (e2e_kanal_electron_surumu); npm yalnız kanal okunamazsa yedek.
YENI_SURUM=$(e2e_kanal_electron_surumu)
if [ -z "$YENI_SURUM" ]; then
  echo "  ✘ hedef Electron sürümü belirlenemedi (kanal + kasa yok)"
  echo "SONUÇ: 0/1"
  exit 1
fi
if [ "$(e2e_surum_karsilastir "$YENI_SURUM" "$PAKET_ELECTRON")" != "1" ]; then
  echo "  ATLANDI: kanaldaki en yeni sürüm ($YENI_SURUM) fixture'ın paket"
  echo "           sürümünden ($PAKET_ELECTRON) yeni değil — yükseltme yolu YOK"
  echo "           (fixture'ı daha eski Electron ile derleyin)"
  echo "SONUÇ: ATLANDI"
  exit 0
fi
echo "  hedef (kanal): $YENI_SURUM"
KASA_ZIP="$(e2e_kasa_dizini)/electron-v$YENI_SURUM-linux-x64.zip"
if [ -f "$KASA_ZIP" ]; then
  echo "  zip kasada hazır: $KASA_ZIP"
else
  echo "  (kasa zip'i yok — uygulama ağdan indirecek; test süresi uzayabilir)"
fi

export HOME="$GECICI/home"
export XDG_DATA_HOME="$GECICI/data"
export XDG_CONFIG_HOME="$GECICI/home/.config"
export XDG_CACHE_HOME="$GECICI/home/.cache"
export XDG_STATE_HOME="$GECICI/home/.local/state"
mkdir -p "$HOME" "$XDG_DATA_HOME" "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME" "$XDG_STATE_HOME"
unset ELECTRON_RUN_AS_NODE
unset NODE_OPTIONS
e2e_x11_ortami
export ARENA_URL="${ARENA_URL:-http://127.0.0.1:8123/}"

Xvfb :95 -screen 0 1280x800x24 > "$GECICI/xvfb.log" 2>&1 &
XVFB_PID=$!
TEMIZLENSIN="$TEMIZLENSIN $XVFB_PID"
sleep 2
export DISPLAY=:95

CALISTIR="$GECICI/squashfs-root/AppRun"
export APPIMAGE="$CALISTIR"

# Zip'i sahte kullanıcı kasasına koy (indirme ayrı testte ölçülüyor; burada
# doğrulama + kurulum + devir zinciri ölçülür).
mkdir -p "$XDG_DATA_HOME/arena-ai/guncelleme"
[ -f "$KASA_ZIP" ] && cp "$KASA_ZIP" "$XDG_DATA_HOME/arena-ai/guncelleme/electron-v$YENI_SURUM-linux-x64.zip"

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
#    KAPALI — kanal ayrı depodan okunur, günlük satırı da ondan gelir)
# v3.118 — İDDİA GEVŞETİLDİ, SEBEBİ ÖLÇÜLDÜ: ürün kanal sürümünü GitHub'dan
# okuyup önbelleğe yazar; kurulum BAŞARILI olduğunda günlüğe
# "Electron <sürüm> kullanıcı dizinine kuruldu" satırı düşer. Önbellek isabet
# ederse "gördü" satırı tekrar basılmaz (ölçüldü: 45.6.2 kuruldu, devretti,
# beklenen satır yoktu). Bu yüzden iddia: kanal sürümü GÖRÜLDÜ ya da KURULDU.
if bekle_kayit "Electron $YENI_SURUM (github)" 90 || bekle_kayit "Electron $YENI_SURUM kullanıcı dizinine kuruldu" 1; then
  olc "Electron kanalı yeni sürümü gördü ($YENI_SURUM)" 1
else
  olc "Electron kanalı yeni sürümü gördü ($YENI_SURUM)" 0
  tail -8 "$GUNLUK" 2>/dev/null | sed 's/^/      /'
fi

# 2) Zip doğrulandı (SHA256). KIRILGANLIK DÜZELTMESİ (ölçüldü, temiz kasa
# koşusu 10/11): eski hâli "zip DOĞRULANDI" satırına bakıyordu ama o satır
# yalnız ÖNBELLEKTEKİ zip'in anlık durumu için basılır (guncelleme_denetle);
# ağdan inen yolda hiç görünmez. Doğrulama kanıtı kurulumun kendisidir:
# electron_calisma_kurulumu sha tutmazsa kurulumu yarıda keser — "çalışma
# zamanı hazır" satırı bu yüzden doğrulama + kurulum kanıtıdır.
bekle_kayit "çalışma zamanı hazır" 240
olc "zip SHA256 ile doğrulandı (kurulum kanıtı)" "$([ $? -eq 0 ] && echo 1 || echo 0)"

KOK="$XDG_DATA_HOME/arena-ai/guncelleme/electron"
HEDEF="$KOK/$YENI_SURUM"

# 3) Kurulum + 4) KULLAN
bekle_kayit "kullanıcı dizinine kuruldu" 180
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
