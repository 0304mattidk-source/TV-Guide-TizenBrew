import fs from "node:fs";
import path from "node:path";

const [epgRoot, playlistRoot, outputXml, outputMap] = process.argv.slice(2);
if (!epgRoot || !playlistRoot || !outputXml || !outputMap) {
  console.error("Usage: node scripts/prepare-epg-channels.mjs <iptv-org-epg-dir> <kanal-liste-iptv-dir> <output-xml> <output-map-json>");
  process.exit(2);
}

function decodeXml(value) {
  return String(value)
    .replace(/&amp;/g, "&")
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function escapeXml(value) {
  return String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function normalizeName(value) {
  return decodeXml(value)
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "o")
    .replace(/å/g, "a")
    .replace(/\(\s*d\s*\)/g, " ")
    .replace(/\bhd\b/g, " ")
    .replace(/\+/g, " plus ")
    .replace(/[^a-z0-9]/g, "");
}

function nameKeys(value) {
  const key = normalizeName(value);
  const keys = [key];
  if (key.startsWith("id") && key.includes("investigationdiscovery")) {
    keys.push(key.slice(2));
  }
  return keys.filter(Boolean);
}

function walk(directory) {
  const entries = fs.readdirSync(directory, { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...walk(fullPath));
    else result.push(fullPath);
  }
  return result;
}

const channelFiles = walk(path.join(playlistRoot, "kategorier")).filter(file => file.endsWith("kanaler.txt"));
if (!channelFiles.length) throw new Error("No kanaler.txt files found in the channel-list repository.");

const playlistChannels = new Map();
for (const file of channelFiles) {
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const fields = line.split("|");
    if (fields.length < 4) continue;
    const name = fields[0].trim();
    const epgId = fields[3].trim();
    if (!name || !epgId) continue;

    for (const key of nameKeys(name)) {
      if (!playlistChannels.has(key)) playlistChannels.set(key, new Map());
      playlistChannels.get(key).set(epgId, { epgId, name });
    }
  }
}

function attribute(source, name) {
  const match = source.match(new RegExp("(?:^|\\s)" + name + '="([^"]*)"'));
  return match ? decodeXml(match[1]) : "";
}

function parseSourceChannels(file) {
  if (!fs.existsSync(file)) throw new Error("Missing EPG source channel file: " + file);
  const xml = fs.readFileSync(file, "utf8");
  const matches = [...xml.matchAll(/<channel\b([^>]*)>([\s\S]*?)<\/channel>/gi)];
  return matches.map(match => ({
    site: attribute(match[1], "site"),
    siteId: attribute(match[1], "site_id"),
    lang: attribute(match[1], "lang") || "da",
    oldXmltvId: attribute(match[1], "xmltv_id"),
    sourceName: decodeXml(match[2].trim())
  })).filter(channel => channel.site && channel.siteId && channel.sourceName);
}

const sourceFiles = [
  path.join(epgRoot, "sites", "allente.dk", "allente.dk_dk.channels.xml"),
  path.join(epgRoot, "sites", "pluto.tv", "pluto.tv_dk.channels.xml")
];

const selected = [];
const matchedIds = new Set();
const matchedEpgIds = new Set();
const counts = new Map();

for (const file of sourceFiles) {
  for (const channel of parseSourceChannels(file)) {
    const candidates = new Map();
    for (const key of nameKeys(channel.sourceName)) {
      const byId = playlistChannels.get(key);
      if (byId) for (const [id, value] of byId) candidates.set(id, value);
    }

    let match = null;
    if (candidates.size === 1) {
      match = [...candidates.values()][0];
    } else if (candidates.size > 1 && candidates.has(channel.oldXmltvId)) {
      match = candidates.get(channel.oldXmltvId);
    }

    if (!match) continue;

    // Prefer Allente when both providers cover the same playlist channel.
    const uniqueKey = channel.site + ":" + channel.siteId;
    if (matchedIds.has(uniqueKey) || matchedEpgIds.has(match.epgId)) continue;
    matchedIds.add(uniqueKey);
    matchedEpgIds.add(match.epgId);
    selected.push({
      site: channel.site,
      siteId: channel.siteId,
      lang: channel.lang,
      epgId: match.epgId,
      playlistName: match.name,
      sourceName: channel.sourceName
    });
    counts.set(channel.site, (counts.get(channel.site) || 0) + 1);
  }
}

if (!selected.length) {
  throw new Error("No EPG channels matched. The workflow stopped rather than publish an empty or incorrectly mapped guide.");
}

const rows = selected.map(channel =>
  '  <channel site="' + escapeXml(channel.site) +
  '" site_id="' + escapeXml(channel.siteId) +
  '" lang="' + escapeXml(channel.lang) +
  '" xmltv_id="' + escapeXml(channel.epgId) +
  '">' + escapeXml(channel.sourceName) + "</channel>"
);

fs.mkdirSync(path.dirname(outputXml), { recursive: true });
fs.mkdirSync(path.dirname(outputMap), { recursive: true });
fs.writeFileSync(outputXml, '<?xml version="1.0" encoding="UTF-8"?>\n<channels>\n' + rows.join("\n") + "\n</channels>\n");
fs.writeFileSync(outputMap, JSON.stringify(selected, null, 2) + "\n");

console.log("Matched EPG channels: " + selected.length);
for (const [site, count] of counts) console.log("  " + site + ": " + count);
console.log("The XMLTV IDs are copied from the playlist epg_id field.");
