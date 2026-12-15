(function (global) {
  "use strict";

  var DEFAULT_URL = "https://raw.githubusercontent.com/0304mattidk-source/TV-Guide-TizenBrew/main/data/epg.json";
  var CACHE_KEY = "tv-guide-epg-cache-v1";
  var DEFAULT_CACHE_TTL = 6 * 60 * 60 * 1000;

  function readCache() {
    try {
      var raw = global.localStorage.getItem(CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  function writeCache(data) {
    try {
      global.localStorage.setItem(CACHE_KEY, JSON.stringify({
        savedAt: Date.now(),
        data: data
      }));
    } catch (error) {
      // Storage can be full or unavailable on older TV firmware.
    }
  }

  function isValidGuide(data) {
    return !!data &&
      data.schemaVersion === 1 &&
      data.programsByChannel &&
      typeof data.programsByChannel === "object";
  }

  function load(options) {
    options = options || {};
    var url = options.url || DEFAULT_URL;
    var cacheTtl = typeof options.cacheTtlMs === "number" ? options.cacheTtlMs : DEFAULT_CACHE_TTL;
    var cached = readCache();

    if (cached && cached.data && isValidGuide(cached.data) &&
        Date.now() - cached.savedAt < cacheTtl) {
      return Promise.resolve(cached.data);
    }

    return global.fetch(url).then(function (response) {
      if (!response.ok) throw new Error("EPG download failed: HTTP " + response.status);
      return response.json();
    }).then(function (data) {
      if (!isValidGuide(data)) throw new Error("The downloaded EPG file has an unsupported format.");
      writeCache(data);
      return data;
    }).catch(function (error) {
      if (cached && isValidGuide(cached.data)) return cached.data;
      throw error;
    });
  }

  function getPrograms(data, epgId) {
    if (!isValidGuide(data) || !epgId) return [];
    return data.programsByChannel[epgId] || [];
  }

  function getNowNext(data, epgId, now) {
    var programs = getPrograms(data, epgId);
    var timestamp = now == null ? Date.now() : (now instanceof Date ? now.getTime() : Number(now));
    var current = null;
    var next = null;

    for (var i = 0; i < programs.length; i++) {
      var start = Date.parse(programs[i].start);
      var stop = Date.parse(programs[i].stop);
      if (!isFinite(start) || !isFinite(stop)) continue;

      if (start <= timestamp && timestamp < stop) {
        current = programs[i];
      } else if (start > timestamp && (!next || start < Date.parse(next.start))) {
        next = programs[i];
      }
    }

    if (current) {
      var currentStop = Date.parse(current.stop);
      next = null;
      for (var j = 0; j < programs.length; j++) {
        if (Date.parse(programs[j].start) >= currentStop) {
          next = programs[j];
          break;
        }
      }
    }

    var progress = 0;
    if (current) {
      var currentStart = Date.parse(current.start);
      var currentEnd = Date.parse(current.stop);
      progress = Math.max(0, Math.min(1, (timestamp - currentStart) / (currentEnd - currentStart)));
    }

    return {
      current: current,
      next: next,
      progress: progress
    };
  }

  global.TVGuideEPG = {
    load: load,
    getPrograms: getPrograms,
    getNowNext: getNowNext,
    defaultUrl: DEFAULT_URL
  };
}(window));
