# TV Guide – TizenBrew

This repository contains the EPG data pipeline and the browser-side EPG helper for the Samsung TV Guide.

## EPG sources

The daily GitHub Actions workflow collects Danish programme data from:

- Allente Denmark (allente.dk)
- Pluto TV Denmark (pluto.tv, Danish channel list)

The workflow reads the current channel list from https://github.com/0304mattidk-source/kanal-liste-iptv, matches source channels to the playlist's fourth field (epg_id), and writes a compact file to data/epg.json.

A match is only included when a channel in the source can be matched to a real channel in the playlist. The workflow does not invent programme titles or assign a programme to a channel based on a guess.

## Automatic updates

The workflow runs every day at 03:25 UTC and can also be started manually from Actions → Update EPG → Run workflow.

It downloads the current upstream https://github.com/iptv-org/epg source code, grabs the current schedule and commits the updated JSON file. If an upstream source fails, the workflow fails and the last committed EPG file remains available.

## App integration

Load app/js/epg.js in the TV Guide page as a regular script (not an ES module). It exposes window.TVGuideEPG:

- TVGuideEPG.load() downloads the current guide and uses a local cache if the TV temporarily has no internet.
- TVGuideEPG.getPrograms(data, epgId) returns programmes for a channel.
- TVGuideEPG.getNowNext(data, epgId, now) returns the current and next programmes and current-programme progress.

The public data URL is:

https://raw.githubusercontent.com/0304mattidk-source/TV-Guide-TizenBrew/main/data/epg.json

## Coverage

EPG coverage depends on the channels available from the source providers and successful name matching. Not every playlist channel will have programme data. In particular, a channel such as TV 2 Kosmopol is not assumed to have EPG just because it has a stream. The app should show a neutral “Programinfo ikke tilgængelig” state when no matching programme exists.

## Data format

data/epg.json contains:

- channels: matched channel IDs and names
- programsByChannel: start, stop, title, subtitle, description and categories grouped by the exact playlist epg_id
- updatedAt: generation timestamp

Times are ISO-8601 UTC timestamps; display them in the TV's local timezone.
