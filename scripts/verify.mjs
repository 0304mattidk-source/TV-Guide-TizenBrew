import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

if (pkg.packageType !== "app") throw new Error('package.json must declare packageType "app".');
if (!pkg.appName || !pkg.appPath) throw new Error("TizenBrew appName and appPath are required.");

const requiredFiles = [
  pkg.appPath,
  "app/styles.css",
  "app/js/app.js",
  "app/js/epg.js",
  "data/epg.json"
];

for (const file of requiredFiles) {
  if (!fs.existsSync(path.join(root, file))) throw new Error("Missing required file: " + file);
}

const epg = JSON.parse(fs.readFileSync(path.join(root, "data/epg.json"), "utf8"));
if (epg.schemaVersion !== 1 || !epg.programsByChannel || typeof epg.programsByChannel !== "object") {
  throw new Error("data/epg.json has an unsupported schema.");
}

const channelCount = Object.keys(epg.programsByChannel).length;
const programCount = Object.values(epg.programsByChannel).reduce((sum, items) => sum + (Array.isArray(items) ? items.length : 0), 0);
if (!channelCount || !programCount) throw new Error("The EPG contains no matched programme data.");

console.log("Module manifest: OK");
console.log("App entry and assets: OK");
console.log("EPG data: " + channelCount + " channels, " + programCount + " programmes");
