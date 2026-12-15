import fs from "node:fs";
import path from "node:path";

const [rawFile, mapFile, outputFile] = process.argv.slice(2);
if (!rawFile || !mapFile || !outputFile) {
  console.error("Usage: node scripts/compact-epg.mjs <raw-guide-json> <matched-channels-json> <output-json>");
  process.exit(2);
}

const raw = JSON.parse(fs.readFileSync(rawFile, "utf8"));
const matched = JSON.parse(fs.readFileSync(mapFile, "utf8"));
if (!Array.isArray(raw.programs) || !Array.isArray(matched)) {
  throw new Error("Unexpected upstream EPG JSON format.");
}

function localizedText(value) {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    const danish = value.find(item => item && (item.lang === "da" || item.lang === "da-DK"));
    return localizedText(danish || value[0]);
  }
  if (typeof value === "object") {
    return localizedText(value.value || value.text || value.name || "");
  }
  return "";
}

function dateToIso(value) {
  if (value == null) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

const channelsById = new Map();
for (const channel of matched) channelsById.set(channel.epgId, {
  id: channel.epgId,
  name: channel.playlistName,
  source: channel.site,
  sourceName: channel.sourceName
});

const programsByChannel = Object.create(null);
const seen = new Set();

for (const program of raw.programs) {
  const channelId = String(program.channel || program.xmltv_id || program.channel_id || "");
  if (!channelsById.has(channelId)) continue;

  const start = dateToIso(program.start);
  const stop = dateToIso(program.stop);
  const title = localizedText(program.titles || program.title);
  if (!start || !stop || !title || new Date(stop) <= new Date(start)) continue;

  const subtitle = localizedText(program.sub_titles || program.subTitle || program.sub_title);
  const description = localizedText(program.descriptions || program.description || program.desc);
  const categoriesValue = program.categories || program.category || [];
  const categories = (Array.isArray(categoriesValue) ? categoriesValue : [categoriesValue])
    .map(localizedText).filter(Boolean);
  const uniqueKey = channelId + "|" + start + "|" + title;
  if (seen.has(uniqueKey)) continue;
  seen.add(uniqueKey);

  if (!programsByChannel[channelId]) programsByChannel[channelId] = [];
  programsByChannel[channelId].push({
    start,
    stop,
    title,
    subtitle,
    description,
    categories
  });
}

for (const programs of Object.values(programsByChannel)) {
  programs.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

const channels = [...channelsById.values()].filter(channel => Array.isArray(programsByChannel[channel.id]));
const programCount = Object.values(programsByChannel).reduce((sum, items) => sum + items.length, 0);
if (!programCount || !channels.length) {
  throw new Error("No programmes matched the playlist EPG IDs. Keeping the previous published EPG file.");
}

const output = {
  schemaVersion: 1,
  updatedAt: new Date().toISOString(),
  source: "iptv-org/epg – Allente Denmark and Pluto TV Denmark",
  channels,
  programsByChannel
};

fs.mkdirSync(path.dirname(outputFile), { recursive: true });
fs.writeFileSync(outputFile, JSON.stringify(output) + "\n");
console.log("Published guide data prepared: " + channels.length + " channels, " + programCount + " programmes.");
