#!/usr/bin/env bash
# =============================================================================
#  e2e-yardimci.sh — E2E testlerinin ORTAK sürüm/fixture çözümlemesi
#
#  NEDEN (v3.118 — ÖLÇÜLDÜ): iki gerçek E2E testi hedef Electron sürümünü
#  SABİT ("45.5.0") yazıyordu. Paket içi Electron v3.116'da 45.6.1'e
#  yükselince:
#    * electron-devir-gercek: KULLAN=45.5.0 < paket 45.6.1 → AppRun DOĞRU
#      davranıp PAKET Electron'unu kullandı; test bunu "kırık" sandı (3/6).
#    * electron-canli-guncelleme: kurulu 45.6.1 == kanaldaki 45.6.1 → kanal
#      "yeni sürüm yok" dedi; zincir hiç başlamadı (0/7, zaman aşımı).
#  Yani testler ÜRÜNÜ değil kendi sabitlerini ölçüyordu. Bu yardımcı sürümleri
#  ÖLÇEREK türetir; sabit sürüm yazımı yasak.
#
#  Kullanım:  . "$(dirname "$0")/e2e-yardimci.sh"
#  DİKKAT: HOME / XDG_* değişkenlerini test DEĞİŞTİRMEDEN ÖNCE çağırın —
#  kasa yolu bu değişkenlerden türer.
# =============================================================================

# Yerel güncelleme kasası (electron zip'lerinin durduğu klasör)
e2e_kasa_dizini() { printf '%s\n' "${XDG_DATA_HOME:-$HOME/.local/share}/arena-ai/guncelleme"; }

# Sürüm karşılaştırma: -1 (a<b) | 0 (a=b) | 1 (a>b); çözülemezse çıkış 2
e2e_surum_karsilastir() {
  local a="${1#v}" b="${2#v}" i x y
  for i in 1 2 3; do
    x=$(printf '%s' "$a" | cut -d. -f"$i"); y=$(printf '%s' "$b" | cut -d. -f"$i")
    x=${x:-0}; y=${y:-0}
    case "$x$y" in *[!0-9]*) return 2 ;; esac
    if [ "$x" -ne "$y" ]; then
      if [ "$x" -lt "$y" ]; then echo -1; else echo 1; fi
      return 0
    fi
  done
  echo 0
}

# Kasadaki electron zip sürümleri (her satır bir sürüm)
e2e_kasa_zip_surumleri() {
  local d; d="$(e2e_kasa_dizini)"
  ls "$d"/electron-v*-linux-x64.zip 2>/dev/null | sed 's|.*/electron-v||; s|-linux-x64\.zip$||'
}

# $1 sürümünden KESİNLİKLE BÜYÜK en yeni kasa sürümü (yoksa boş)
# KULLAN kuralı "yalnız paket sürümünden yeniyse kullanılır" olduğu için
# eşitlik kabul edilmez (eşit sürüm ölçüm YAPMAZ, ölçüm yaptığını sanır).
e2e_kasa_zip_ustu() {
  local esik="$1" s en=""
  for s in $(e2e_kasa_zip_surumleri); do
    [ "$(e2e_surum_karsilastir "$s" "$esik")" = "1" ] || continue
    if [ -z "$en" ] || [ "$(e2e_surum_karsilastir "$s" "$en")" = "1" ]; then en="$s"; fi
  done
  printf '%s' "$en"
}

# Eski-Electron FIXTURE AppImage: güncel kaynaktan ESKİ Electron ile derlenmiş
# gerçek AppImage. Yön ölçümü (kullanıcı katmanı daha yeni) bu fixture olmadan
# YAPILAMAZ: paket içi sürüm bugün kanaldaki en yeni sürüme EŞİT.
#   üretim (AYRI klonda, gerçek output/ bozulmasın):
#     ELECTRON_SURUM=<eski> ./arena-ai-appimage.sh
#   sonra: ARENA_ESKI_APPIMAGE=/yol/ArenaAI-x86_64.AppImage  (ya da
#          output/eski-appimage/ArenaAI-x86_64.AppImage konumuna kopyala)
e2e_eski_fixture() {
  if [ -n "${ARENA_ESKI_APPIMAGE:-}" ]; then printf '%s\n' "$ARENA_ESKI_APPIMAGE"; return 0; fi
  local kok; kok="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
  printf '%s\n' "$kok/output/eski-appimage/ArenaAI-x86_64.AppImage"
}

# AppImage'i açar ve AppRun'daki paket Electron sürümünü yazar.
# $1 = AppImage, $2 = çıkarma dizini (dizinin ALTINDA squashfs-root oluşur)
e2e_appimage_electron_surumu() {
  local ai="$1" d="$2"
  [ -f "$ai" ] || return 1
  mkdir -p "$d" || return 1
  ( cd "$d" && "$ai" --appimage-extract >/dev/null 2>&1 ) || return 1
  # AppRun sürüm satırı: 'electron: 45.6.0' (bash + tırnak biçimleri)
  grep -m1 'electron *: *[0-9]' "$d/squashfs-root/AppRun" 2>/dev/null | sed 's/.*: *//; s/".*//'
}

# E2E testlerinin kendi ortamını X11'e sabitlemesi (v3.117 arka uç kararı).
# ÖLÇÜLDÜ: Wayland oturumundaki makinede Xvfb testi çalışırken WAYLAND_DISPLAY
# sızıyor, günlük "DISPLAY=:94 oturum=wayland" diyordu. Xvfb altında Wayland
# yüzeyi YOKTUR; testin ortamı ölçtüğü şeyle uyuşmalı.
e2e_x11_ortami() {
  export XDG_SESSION_TYPE=x11
  unset WAYLAND_DISPLAY
}

# e2e_kanal_electron_surumu — Electron KANALININ (uygulamanın gerçekte okuduğu
# kaynak) bildirdiği en yeni Electron sürümü.
#
# v3.118 — ÖLÇÜLEN HATA: testler hedefi `npm view electron version` (npm'in
# `latest` etiketi) ile seçiyordu; UYGULAMA ise GitHub
# api/repos/electron/electron/releases/latest adresini okuyor. İkisi
# ayrıştığında test, ürünün asla hedeflemediği bir sürümü ölçtüğü için kırmızı
# kalıyordu (ölçüm: npm latest=45.6.1, GitHub latest=45.6.2 → 3/11; günlükte
# ürün 45.6.2'yi KURDU ve devretti). Test artık uygulamayla AYNI kaynaktan
# okuyor; npm yalnız kanal okunamazsa yedek.
e2e_kanal_electron_surumu() {
  _gh=$(timeout 30 curl -s -H 'User-Agent: ArenaAI-Electron-Channel' \
    https://api.github.com/repos/electron/electron/releases/latest 2>/dev/null |
    grep -o '"tag_name"[[:space:]]*:[[:space:]]*"v\{0,1\}[0-9][0-9.]*"' | head -1 |
    grep -o '[0-9][0-9.]*[0-9]')
  if [ -n "$_gh" ]; then printf '%s\n' "$_gh"; return 0; fi
  timeout 25 npm view electron version 2>/dev/null | tail -1
}
