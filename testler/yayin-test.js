// yayin-test.js — güncelleme yayını (delta + imza) zinciri
//
// NEDEN: 17 numaralı yama istemcide zsync deltasını indiriyor ama yayın
// tarafında .zsync üretilmiyordu; imzala betiği zsyncmake çağırıyordu ama
// içine MUTLAK adres yazmıyordu (göreli adresle zsync sessizce tam indirmeye
// düşer). Bu test üretilen dosyaları ÖLÇER; minisign/zsyncmake yerine sahte
// ikililer kullanılır (yerelde kurulu değiller).
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

let gecen = 0, kalan = 0;
function kontrol(ad, kosul, ek) {
  if (kosul) { gecen++; console.log("  ✔ " + ad); }
  else { kalan++; console.log("  ✘ " + ad + (ek ? " — " + ek : "")); }
}

const kok = path.resolve(__dirname, "..");
const gecici = fs.mkdtempSync(path.join(os.tmpdir(), "arena-yayin-"));
const sahteBin = path.join(gecici, "bin");
fs.mkdirSync(sahteBin, { recursive: true });

// sahte minisign: -S ile <dosya>.minisig üretir, -V her zaman geçer
const minisign = [
  "#!/usr/bin/env bash",
  'hedef=""',
  'onceki=""',
  'for a in "$@"; do [ "$onceki" = "-m" ] && hedef="$a"; onceki="$a"; done',
  '[ "${1:-}" = "-S" ] && printf "fake-sig\n" > "$hedef.minisig"',
  "exit 0",
  "",
].join("\n");
fs.writeFileSync(path.join(sahteBin, "minisign"), minisign, { mode: 0o755 });

// sahte zsyncmake: -u adresini ve -o hedefini yazar
const zsyncmake = [
  "#!/usr/bin/env bash",
  'cikti=""',
  'adres=""',
  'onceki=""',
  'for a in "$@"; do',
  '  case "$onceki" in',
  '    -o) cikti="$a" ;;',
  '    -u) adres="$a" ;;',
  '  esac',
  '  onceki="$a"',
  'done',
  'echo "zsync: 1.0" > "$cikti"',
  'echo "URL: $adres" >> "$cikti"',
  "",
].join("\n");
fs.writeFileSync(path.join(sahteBin, "zsyncmake"), zsyncmake, { mode: 0o755 });

// sahte kök: iki betik + anahtarlar
const sahteKok = path.join(gecici, "kok");
fs.mkdirSync(path.join(sahteKok, "anahtarlar"), { recursive: true });
for (const b of ["guncelleme-yayinla.sh", "guncelleme-imzala.sh"]) {
  fs.copyFileSync(path.join(kok, b), path.join(sahteKok, b));
  fs.chmodSync(path.join(sahteKok, b), 0o755);
}
fs.writeFileSync(path.join(sahteKok, "anahtarlar", "arena-ai.key"), "sahte-gizli");
fs.writeFileSync(path.join(sahteKok, "anahtarlar", "arena-ai.pub"),
  ["untrusted comment: sahte", "RWS" + "A".repeat(52), ""].join("\n"));
const appimage = path.join(sahteKok, "ArenaAI-x86_64.AppImage");
fs.writeFileSync(appimage, "sahte appimage " + "x".repeat(4096));

const ortam = Object.assign({}, process.env, { PATH: sahteBin + ":" + process.env.PATH });
const kos = (argumanlar, ekOrtam) => spawnSync("bash",
  [path.join(sahteKok, "guncelleme-yayinla.sh"), ...argumanlar],
  { env: ekOrtam || ortam, cwd: sahteKok, encoding: "utf8" });

const ciktiDizini = path.join(gecici, "yayin");
const sonuc = kos(["9.9.9", "--electron", "45.5.0", "--var-olan", appimage,
  "--taban", "https://ornek.test/arena/v9.9.9/", "--cikti", ciktiDizini]);
kontrol("yayın zinciri çalışır (çıkış 0)", sonuc.status === 0,
  (sonuc.stderr || "").trim().split("\n").slice(-2).join(" "));

const oku = (ad) => { try { return fs.readFileSync(path.join(ciktiDizini, ad), "utf8"); } catch { return ""; } };
const manifest = oku("guncelleme.json");
kontrol("manifest electron alanını taşır", /"electron"\s*:\s*"45\.5\.0"/.test(manifest), manifest.trim());
kontrol("manifest sürüm + sha256 içerir",
  /"surum"\s*:\s*"9\.9\.9"/.test(manifest) && /[0-9a-f]{64}/.test(manifest));
kontrol(".zsync üretilir", oku("ArenaAI-x86_64.AppImage.zsync").length > 0);
kontrol(".zsync MUTLAK adres taşır",
  /URL: https:\/\/ornek\.test\/arena\/v9\.9\.9\/ArenaAI-x86_64\.AppImage/.test(
    oku("ArenaAI-x86_64.AppImage.zsync")),
  oku("ArenaAI-x86_64.AppImage.zsync").trim());
kontrol("iki imza dosyası da var",
  oku("ArenaAI-x86_64.AppImage.minisig").length > 0 && oku("guncelleme.json.minisig").length > 0);
kontrol("YUKLE.txt yükleme listesini yazar", /guncelleme\.json\.minisig/.test(oku("YUKLE.txt")));

// v3.107 — --taban VERİLMEZSE uzak/delta kipi değil YEREL DEPO kipi çalışır:
// depo klasörüne imzalı paket yazılır, .zsync üretilmez, hata verilmez.
// (Bu ortamda GitHub deposu yok; güncelleme yerel klasörden dağıtılıyor.)
const yerelCikti = path.join(gecici, "yayin2");
const yerelDepo = path.join(gecici, "depo2");
const adressiz = kos(["9.9.9", "--electron", "45.5.0", "--var-olan", appimage,
  "--cikti", yerelCikti, "--depo=" + yerelDepo]);
kontrol("--taban yoksa YEREL DEPO kipinde çalışır (hata yok, delta yok)",
  adressiz.status === 0 && /YEREL DEPO/.test(adressiz.stdout + adressiz.stderr) &&
  !fs.existsSync(path.join(yerelCikti, "ArenaAI-x86_64.AppImage.zsync")) &&
  fs.existsSync(path.join(yerelDepo, "guncelleme.json")) &&
  fs.existsSync(path.join(yerelDepo, "guncelleme.json.minisig")),
  (adressiz.stderr || "").trim().split("\n").slice(-2).join(" "));

// zsyncmake yoksa da durmalı: onsuz delta üretilemez
// v3.113 — CI'DA zsyncmake KURULU OLABİLİR (GitHub runner imajında var).
// ÖLÇÜLEN KIRILMA: test PATH'i "/usr/bin:/bin" yapıp zsyncmake'in "yok"
// olduğunu varsayıyordu; kurulu olduğu ortamda yayın zinciri ilerledi ve
// test 8/9 ile düştü ("zsyncmake yoksa durur" ✘).
// DÜZELTME: zsyncmake'in ERİŞİLEMEZ olduğu kısa bir PATH kurulur: /usr/bin
// ve /bin'deki TÜM ikililer symlink edilir, zsyncmake DIŞARIDA bırakılır.
// Ölçüm ortamdan bağımsız olur.
const zsyncsizYol = path.join(sahteBin, "zsyncsiz-yol");
fs.mkdirSync(zsyncsizYol, { recursive: true });
for (const d of ["/usr/bin", "/bin"]) {
  let adlar = [];
  try { adlar = fs.readdirSync(d); } catch { continue; }
  for (const f of adlar) {
    if (f === "zsyncmake") continue;          // BİLEREK DIŞARIDA
    try { fs.symlinkSync(path.join(d, f), path.join(zsyncsizYol, f)); } catch { }
  }
}
const zsyncsizOrtam = Object.assign({}, process.env, { PATH: zsyncsizYol });
const zsyncsiz = kos(["9.9.9", "--electron", "45.5.0", "--var-olan", appimage,
  "--taban", "https://ornek.test/a/", "--cikti", path.join(gecici, "yayin3")], zsyncsizOrtam);
kontrol("zsyncmake yoksa durur", zsyncsiz.status !== 0 && /zsyncmake/.test(zsyncsiz.stderr));

try { fs.rmSync(gecici, { recursive: true, force: true }); } catch { }
console.log("SONUÇ: " + gecen + "/" + (gecen + kalan));
process.exit(kalan ? 1 : 0);
