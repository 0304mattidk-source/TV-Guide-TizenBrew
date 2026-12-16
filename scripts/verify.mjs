import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const configPath = path.join(root, "config.xml");

if (!fs.existsSync(configPath)) {
  throw new Error("Missing config.xml. This must be a standalone Tizen Web application.");
}

const config = fs.readFileSync(configPath, "utf8");
const requiredConfig = [
  ["Tizen application id", '<tizen:application id="tvguide001.TVGuide"'],
  ["10-character Tizen package id", 'package="tvguide001"'],
  ["Tizen 4.0 compatibility", 'required_version="4.0"'],
  ["TV profile", '<tizen:profile name="tv-samsung"'],
  ["Internet permission", 'privilege name="http://tizen.org/privilege/internet"'],
  ["TV input permission", 'privilege name="http://tizen.org/privilege/tv.inputdevice"'],
  ["Explicit external network origins", '<access origin="https://raw.githubusercontent.com" />'],
  ["App entry point", '<content src="app/index.html"']
];

for (const [label, fragment] of requiredConfig) {
  if (!config.includes(fragment)) throw new Error("config.xml is missing: " + label);
}

const requiredFiles = [
  "config.xml",
  "app/index.html",
  "app/styles.css",
  "app/js/app.js",
  "app/js/epg.js",
  "app/sounds/ui-click.wav",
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
if (!html.includes('id="uiSound"') || !html.includes('sounds/ui-click.wav')) {
  throw new Error("The local UI sound player is missing.");
}
const wav = fs.readFileSync(path.join(root, "app/sounds/ui-click.wav"));
if (wav.length < 1000 || wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") {
  throw new Error("The interface sound is not a valid WAV file.");
}

const appJs = fs.readFileSync(path.join(root, "app/js/app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "app/styles.css"), "utf8");
if (!appJs.includes("webapis.avplay") || !appJs.includes("prepareAsync")) {
  throw new Error("The app does not contain the AVPlay playback implementation.");
}
if (!html.includes('name="viewport" content="width=1920')) {
  throw new Error("The Samsung UHD app viewport must use the standard 1920px design width.");
}
if (!appJs.includes('var remoteKeyByCode = {') ||
    !appJs.includes('37: "ArrowLeft"') ||
    !appJs.includes('40: "ArrowDown"')) {
  throw new Error("Legacy Samsung TV remote key-code handling is missing.");
}
if (!appJs.includes("firstFocusableChannel")) {
  throw new Error("Automatic initial focus for remote navigation is missing.");
}
if (!appJs.includes('function finishSearch()') || !appJs.includes('finishSearch();')) {
  throw new Error("Search must exit when the TV keyboard confirms Enter.");
}
if (!appJs.includes('function loadLogosAround(row)')) {
  throw new Error("Channel logos must load lazily to reduce startup network load.");
}
if (!appJs.includes('onerrormsg: function (eventId, errorMessage)')) {
  throw new Error("AVPlay stream error diagnostics are missing.");
}
const bodyRuleStart = css.indexOf("\nbody {");
const bodyRuleEnd = bodyRuleStart >= 0 ? css.indexOf("}", bodyRuleStart) : -1;
const bodyRule = bodyRuleEnd > bodyRuleStart ? css.slice(bodyRuleStart, bodyRuleEnd) : "";
if (!bodyRule.includes("width:100%") || !bodyRule.includes("height:100%") || bodyRule.includes("zoom:")) {
  throw new Error("The TV interface must occupy the full viewport without zoom scaling.");
}
if (!html.includes('<svg class="search-icon"')) {
  throw new Error("The visible search icon is missing.");
}
if (!appJs.includes('function describeAvPlayError(error)') ||
    !appJs.includes('onerrormsg: function (eventId, errorMessage)') ||
    !appJs.includes('onevent: function (eventId, eventData)')) {
  throw new Error("Detailed AVPlay and HTTP error reporting is missing.");
}
if (!appJs.includes('function updateCategoryFromScroll()') ||
    !appJs.includes('scheduleCategoryScrollUpdate')) {
  throw new Error("Category highlighting must follow channel-list scrolling.");
}
if (!appJs.includes('applyQuality(avplay, channel.stream)')) {
  throw new Error("Adaptive quality must be applied only with the stream URL.");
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
console.log("Local interface sound: OK (" + wav.length + " bytes)");
console.log("PNG app icon: OK");
console.log("App entry and assets: OK");
console.log("EPG data: " + channelCount + " channels, " + programCount + " programmes");
