// electron-sha-test.js — ELECTRON_SURUM ile sha256 çifti
//
// NEDEN (ölçüldü): ELECTRON_SURUM=45.5.0 verilince imaj katmanı 45.5.0 zip ini
// indiriyor, ama ELECTRON_SHA256 hâlâ 45.4.1 in sabit değeriydi: sha256sum -c
// düşüyor, derleme duruyor, kullanıcı eski AppImage ı çalıştırıp AYNI uyarıyı
// görüyordu. Bu test türetmeyi ölçer: varsayılan sürüm ağa çıkmadan gömülü
// sha yı, başka sürüm SHASUMS256.txt satırını döndürür; satır yok/bozuksa
// AÇIK hata verir (sessizce sabit sha ile devam etmez).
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
const betik = fs.readFileSync(path.join(kok, "arena-ai-appimage.sh"), "utf8");
// v3.116 — Test SABİTLENMİŞ sürümü ölçmemeli, MEKANİZMAYI ölçmeli: sabit
// sürüm/sha betikten OKUNUR (böylece pin güncellenince test kendiliğinden
// yeni sabiti ölçer; eskiden "45.4.1" betikteki her güncellemede kırılırdı).
const surumSabit = (/^ELECTRON_SURUM_VARSAYILAN="([^"]+)"/m.exec(betik) || [])[1];
const shaSabit = (/^ELECTRON_SHA256_VARSAYILAN="([^"]+)"/m.exec(betik) || [])[1];
kontrol("betikte ELECTRON_SURUM_VARSAYILAN okundu", !!surumSabit, String(surumSabit));
kontrol("betikte ELECTRON_SHA256_VARSAYILAN okundu", !!shaSabit, String(shaSabit));
const SABIT = shaSabit || "";
const YENI = "36b44cd0c3d355ee74557bea2353e4539f96e1a09733a52a052bd093134a6142";

const gecici = fs.mkdtempSync(path.join(os.tmpdir(), "arena-sha-"));
const bin = path.join(gecici, "bin");
fs.mkdirSync(bin, { recursive: true });
const liste = path.join(gecici, "SHASUMS256.txt");
const kanit = path.join(gecici, "curl-cagrildi.txt");
fs.writeFileSync(liste, [
  SABIT + " *electron-v" + surumSabit + "-linux-x64.zip",
  YENI + " *electron-v45.5.0-linux-x64.zip",
  "deadbeef *electron-v45.9.9-linux-x64.zip",
  "",
].join("\n"));
fs.writeFileSync(path.join(bin, "curl"), [
  "#!/usr/bin/env bash",
  'echo "$@" >> "$KANIT"',
  'cat "$LISTE"',
  "",
].join("\n"), { mode: 0o755 });

const fn = betik.match(/^electron_sha_getir\(\) \{[\s\S]*?\n\}/m);
kontrol("electron_sha_getir tanımlı", !!fn);

let kosucu = "";
if (fn) {
  kosucu = path.join(gecici, "kos.sh");
  fs.writeFileSync(kosucu, [
    "#!/usr/bin/env bash",
    'ELECTRON_SURUM_VARSAYILAN="' + surumSabit + '"',
    'ELECTRON_SHA256_VARSAYILAN="' + SABIT + '"',
    fn[0],
    'electron_sha_getir "$1"',
    "",
  ].join("\n"), { mode: 0o755 });
}

function kos(surum) {
  if (!kosucu) return { status: 1, stdout: "", stderr: "fonksiyon yok" };
  fs.rmSync(kanit, { force: true });
  const r = spawnSync("bash", [kosucu, surum], {
    encoding: "utf8",
    env: Object.assign({}, process.env, {
      PATH: bin + ":" + (process.env.PATH || ""),
      KANIT: kanit,
      LISTE: liste,
    }),
  });
  return { status: r.status, stdout: (r.stdout || "").trim(), cagrildi: fs.existsSync(kanit) };
}

// 1) Varsayılan sürüm: gömülü sabit, AĞA ÇIKMADAN
const v = kos(surumSabit);
kontrol("varsayılan sürüm gömülü sha yı verir", v.stdout === SABIT, v.stdout);
kontrol("varsayılan sürümde curl çağrılmaz", v.cagrildi === false);

// 2) Başka sürüm: SHASUMS256.txt ten okunur
const y = kos("45.5.0");
kontrol("başka sürümde curl çağrılır", y.cagrildi === true);
kontrol("45.5.0 sha sı listeden okunur", y.stdout === YENI, y.stdout);

// 3) Satır yoksa / bozuksa AÇIK hata (sabit sha ya sessiz dönüş yok)
const z = kos("99.9.9");
kontrol("listede olmayan sürüm hata verir", z.status !== 0 && z.stdout === "");
const b = kos("45.9.9");
kontrol("bozuk (kısa) sha satırı hata verir", b.status !== 0 && b.stdout === "");

// 4) Statik: sha varsayılanı boş, sürüm ayrı değişkende
kontrol("ELECTRON_SURUM_VARSAYILAN tanımlı",
  new RegExp('^ELECTRON_SURUM_VARSAYILAN="' + surumSabit.replace(/\./g, '\\.') + '"$', 'm').test(betik));
kontrol("sabit sha 64 haneli heks", /^[0-9a-f]{64}$/.test(SABIT), SABIT);
kontrol("ELECTRON_SHA256 varsayılanı BOŞ (sürümden türetilir)",
  betik.includes('ELECTRON_SHA256="${ELECTRON_SHA256:-}"'));
kontrol("türetme başarısızsa derleme durur",
  /if ! ELECTRON_SHA256="\$\(electron_sha_getir "\$ELECTRON_SURUM"\)"; then/.test(betik) &&
  /^\s+exit 1$/m.test(betik));
kontrol("elle verilen sha desen denetiminden geçer",
  betik.includes("*[!0-9a-f]*)") && betik.includes('"${#ELECTRON_SHA256}" -ne 64'));

fs.rmSync(gecici, { recursive: true, force: true });

console.log("");
console.log("SONUÇ: " + gecen + "/" + (gecen + kalan));
if (kalan) { console.log("  ✘ " + kalan + " denetim başarısız"); process.exit(1); }
