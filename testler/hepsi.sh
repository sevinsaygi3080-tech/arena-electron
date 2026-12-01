#!/usr/bin/env bash
# =============================================================================
#  Arena AI — testlerin hepsini çalıştırır (Docker/Electron GEREKMEZ)
#
#  Kullanım:  ./testler/hepsi.sh
#
#  v3.98 KURALI — ÖLÇÜM YOKSA YEŞİL DE YOK:
#    dosya yok              -> BAŞARISIZ
#    SONUÇ satırı yok       -> BAŞARISIZ
#    çıkış kodu sıfır değil -> BAŞARISIZ
#  (v3.97'ye kadar bu üç durum da TAMAM basıyordu: guncelleme/testler/ dizini
#   hiç yoktu ama suite yeşil görünüyordu.)
#  ATLANDI yalnız ortam gerektiren testler içindir ve ayrıca sayılır.
# =============================================================================
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
hatali=0
atlanan=0

kos() {
  local etiket="$1"; shift
  printf '==> %-14s ' "$etiket"
  local cikti kod sonuc
  cikti=$("$@" 2>&1)
  kod=$?
  sonuc=$(echo "$cikti" | grep -E '^SONUÇ' | tail -1)
  if [ "$kod" -eq 0 ] && echo "$cikti" | grep -q '^ATLANDI'; then
    echo 'ATLANDI'
    atlanan=$((atlanan + 1))
    return
  fi
  if [ "$kod" -eq 0 ] && [ -n "$sonuc" ] && ! echo "$cikti" | grep -q '✘'; then
    echo "$sonuc"
    return
  fi
  echo "BAŞARISIZ (çıkış $kod${sonuc:+, $sonuc})"
  echo "$cikti" | grep -E '✘|Error|error:' | head -6 | sed 's/^/      /'
  hatali=$((hatali + 1))
}

kos_node() {
  local etiket="$1" dosya="$2"
  if [ ! -f "$dosya" ]; then
    printf '==> %-14s BAŞARISIZ (dosya yok: %s)\n' "$etiket" "$dosya"
    hatali=$((hatali + 1))
    return
  fi
  kos "$etiket" node "$dosya"
}

# app/main.js GERÇEK kaynaktan üretilir (bayat kopya ölçülmesin)
node testler/kaynak-esitle.js || { echo 'BAŞARISIZ: kaynak-esitle'; hatali=$((hatali + 1)); }

for t in env-test paketle-kosu-test uretim-test guvenlik-test cerez-test \
         pencere-test cikis-test selftest-test kota-test menu-test \
         politika-test ozellik-test hedef-test duzen-test tuzak-test \
         v350-test paketle-test paket-surum-test surum-test \
         denetim-duzeltme-test apprun-genisleme-test eksik-tanim-test \
         panel-test indirme-yonetici-test ui-test-koruma-test yayin-test \
         electron-sha-test; do
  kos_node "$t" "testler/$t.js"
done

# --- Bozma testi KABUK testidir (testler/bozma-test.sh), .js değil. ---
# Uzun süre "bozma-test" adı .js diye arandı, dosya bulunamadı ve koşu
# "dosya yok" diye kırmızı kaldı; oysa test vardı.
printf '==> %-14s ' "bozma-test"
cikti=$(bash testler/bozma-test.sh 2>&1); kod=$?
sonuc=$(echo "$cikti" | grep -E '^SONUÇ' | tail -1)
if [ "$kod" -ne 0 ] || [ -z "$sonuc" ]; then
  echo "BAŞARISIZ (çıkış $kod${sonuc:+, $sonuc})"
  echo "$cikti" | tail -6 | sed 's/^/      /'
  hatali=$((hatali + 1))
else
  echo "$sonuc"
fi

# Güncelleme çekirdeği (v3.98'de geri eklendi — dosyalar kayıptı)
kos_node test-cekirdek guncelleme/testler/test-cekirdek.js
kos_node test-guncelleme guncelleme/testler/test-guncelleme.js
kos_node devir-test testler/devir-test.js
kos_node guncelleme-devir-zincir testler/guncelleme-devir-zincir-test.js
kos_node electron-sha testler/electron-sha-test.js
kos_node electron-devir testler/electron-devir-test.js

# Gerçek devir testi Electron + derlenmiş AppImage ister (ağır, ~1 dk).
# Yerel depo yayını (v3.107): uzak repo/minisign/zsyncmake OLMADAN paket üretimi
kos yerel-yayin ./testler/yerel-yayin-test.sh

if [ "${ARENA_E2E:-0}" = "1" ]; then
  kos devir-gercek ./testler/devir-gercek-test.sh
  kos electron-devir-gercek ./testler/electron-devir-gercek-test.sh
  kos electron-canli ./testler/electron-canli-guncelleme-test.sh
else
  printf '==> %-14s ATLANDI (ARENA_E2E=1 + derlenmiş AppImage gerekir)\n' devir-gercek
  atlanan=$((atlanan + 1))
fi

# Uçtan uca güncelleme AppImage ister: varsayılan kapalı ama GÖRÜNÜR
if [ "${ARENA_E2E:-0}" = "1" ]; then
  kos gunc-e2e ./guncelleme/testler/e2e-guncelleme.sh
else
  printf '==> %-14s ATLANDI (ARENA_E2E=1 + derlenmiş AppImage gerekir)\n' gunc-e2e
  atlanan=$((atlanan + 1))
fi

if [ -x testler/gercek-selftest.sh ]; then
  kos gercek-selftest ./testler/gercek-selftest.sh
else
  printf '==> %-14s ATLANDI (betik yok)\n' gercek-selftest
  atlanan=$((atlanan + 1))
fi

echo
# DÜZELTME: Hata varken `else` dalı YOKTU. Betik "TÜM TESTLER GEÇTİ"
# bannerı basmadan, son komutun (echo) 0 durumuyla çıkıyordu -> CI yeşil
# görünüyordu. Artık hata varsa banner basılır ve çıkış kodu 1 olur.
if [ "$hatali" -eq 0 ]; then
  if [ "$atlanan" -gt 0 ]; then
    echo "TÜM TESTLER GEÇTİ ($atlanan ATLANDI — gerekçeleri yukarıda)"
  else
    echo 'TÜM TESTLER GEÇTİ'
  fi
  exit 0
fi

echo "$hatali TEST BAŞARISIZ — yukarıya bakın"
exit 1
