import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(
  fs.readFileSync(path.join(root, "manifest.json"), "utf8"),
);

const files = [
  "LICENSE",
  "THIRD_PARTY_NOTICES.txt",
  "manifest.json",
  "background.js",
  "sidepanel.html",
  "sidepanel.js",
  "styles.css",
  "content.js",
  "recorder.html",
  "recorder.js",
  "i18n.js",
  "privacy.html",
  "icons/icon16.png",
  "icons/icon48.png",
  "icons/icon128.png",
];

for (const file of files) {
  if (!fs.existsSync(path.join(root, file))) {
    console.error(`Missing pack file: ${file}`);
    process.exit(1);
  }
}

const outDir = path.join(root, "dist");
fs.mkdirSync(outDir, { recursive: true });
const outName = `Voice-to-Text-Pro-v${manifest.version}.zip`;
const outPath = path.join(outDir, outName);
fs.rmSync(outPath, { force: true });

const windows = process.platform === "win32";
const command = windows ? "tar.exe" : "zip";
const args = windows
  ? ["-a", "-cf", outPath, ...files]
  : ["-r", outPath, ...files];
const archive = spawnSync(command, args, { cwd: root, stdio: "inherit" });
if (archive.error || archive.status !== 0) {
  console.error(archive.error || "Archive creation failed");
  process.exit(archive.status || 1);
}

const listing = spawnSync(
  windows ? "tar.exe" : "unzip",
  windows ? ["-tf", outPath] : ["-Z1", outPath],
  { encoding: "utf8" },
);
const entries = listing.stdout.trim().split(/\r?\n/).sort();
if (listing.error || listing.status !== 0 ||
    JSON.stringify(entries) !== JSON.stringify([...files].sort())) {
  console.error("Unexpected extension archive contents");
  process.exit(1);
}

console.log(`Packed ${outName}`);
