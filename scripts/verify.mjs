import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const configPath = path.join(root, "config.xml");

if (!fs.existsSync(configPath)) {
  throw new Error("Missing config.xml. This must be a standalone Tizen Web application.");
}

const config = fs.readFileSync(configPath, "utf8");
const requiredConfig = [
  ["Tizen application id", /<tizen:application\\s+id="tvguide001\\.TVGuide"/],
  ["10-character Tizen package id", /<tizen:application[^>]*package="tvguide001"/],
  ["Tizen 4.0 compatibility", /required_version="4\\.0"/],
  ["TV profile", /<tizen:profile\\s+name="tv-samsung"/],
  ["Internet permission", /privilege name="http:\\/\\/tizen\\.org\\/privilege\\/internet"/],
  ["TV input permission", /privilege name="http:\\/\\/tizen\\.org\\/privilege\\/tv\\.inputdevice"/],
  ["App entry point", /<content\\s+src="app\\/index\\.html"/]
];

for (const [label, pattern] of requiredConfig) {
  if (!pattern.test(config)) throw new Error("config.xml is missing: " + label);
}

const requiredFiles = [
  "config.xml",
  "app/index.html",
  "app/styles.css",
  "app/js/app.js",
  "app/js/epg.js",
  "data/epg.json",
  "icon.png",
  "icon.png.base64",
  "scripts/prepare-icon.mjs",
  "scripts/package-tizen.ps1"
];

for (const file of requiredFiles) {
  if (!fs.existsSync(path.join(root, file))) throw new Error("Missing required file: " + file);
}

const html = fs.readFileSync(path.join(root, "app/index.html"), "utf8");
if (!html.includes("$WEBAPIS/webapis/webapis.js")) {
  throw new Error("Samsung webapis.js must be loaded by app/index.html.");
}
if (!html.includes('type="application/avplayer"')) {
  throw new Error("The Samsung AVPlay object element is missing.");
}

const appJs = fs.readFileSync(path.join(root, "app/js/app.js"), "utf8");
if (!appJs.includes("webapis.avplay") || !appJs.includes("prepareAsync")) {
  throw new Error("The app does not contain the AVPlay playback implementation.");
}

const epg = JSON.parse(fs.readFileSync(path.join(root, "data/epg.json"), "utf8"));
if (epg.schemaVersion !== 1 || !epg.programsByChannel || typeof epg.programsByChannel !== "object") {
  throw new Error("data/epg.json has an unsupported schema.");
}

const channelCount = Object.keys(epg.programsByChannel).length;
const programCount = Object.values(epg.programsByChannel)
  .reduce((sum, items) => sum + (Array.isArray(items) ? items.length : 0), 0);

if (!channelCount || !programCount) {
  throw new Error("The EPG contains no matched programme data.");
}

console.log("Tizen Web App manifest: OK (Tizen 4.0)");
console.log("Samsung webapis.js + AVPlay object: OK");
console.log("PNG app icon: OK");
console.log("App entry and assets: OK");
console.log("EPG data: " + channelCount + " channels, " + programCount + " programmes");
