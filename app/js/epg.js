(function (global) {
  "use strict";
  var BASE = "https://raw.githubusercontent.com/0304mattidk-source/TV-Guide-TizenBrew/countries/epg-";
  var LEGACY = "https://raw.githubusercontent.com/0304mattidk-source/TV-Guide-TizenBrew/main/data/epg.json";
  var memory = {};

  function normalize(data) {
    if (!data || !data.programsByChannel || [1,2].indexOf(data.schemaVersion) < 0) throw Error("EPG-format");
    var programs = Object.create(null);
    Object.keys(data.programsByChannel).forEach(function (id) {
      var rows = data.programsByChannel[id];
      if (!rows.length) return;
      programs[id] = data.schemaVersion === 2 ? rows : rows.map(function (p) {
        return [Date.parse(p.start), Date.parse(p.stop), p.title, p.subtitle, p.description];
      });
    });
    return { updatedAt:data.updatedAt, programsByChannel:programs, channels:Object.keys(programs) };
  }

  function fetchGuide(url) {
    return global.fetch(url, {cache:"no-cache"}).then(function (response) {
      if (!response.ok) throw Error("EPG HTTP " + response.status);
      return response.json();
    });
  }

  function part(code, force) {
    var slot = code === "music" ? "extra" : "main";
    var key = "tv-guide-epg-v2-" + slot;
    var cached = memory[slot];
    if (!cached) {
      try { cached = JSON.parse(global.localStorage.getItem(key)); } catch (ignore) {}
    }
    if (!cached || cached.code !== code) cached = null;
    if (!force && cached && cached.expires > Date.now()) return Promise.resolve(cached.data);
    return fetchGuide(BASE + code + ".json").then(function (raw) {
      if (raw.schemaVersion !== 2 || !raw.programsByChannel || raw.until <= Date.now() ||
          (code === "dk" && !Object.keys(raw.programsByChannel).length)) throw Error("EPG unavailable");
      return raw;
    }).catch(function (error) {
      if (cached && cached.until > Date.now()) return cached.data;
      if (code === "dk") return fetchGuide(LEGACY);
      throw error;
    }).then(function (raw) {
      if (!raw.programsByChannel) throw Error("EPG missing");
      var now = Date.now();
      var entry = { code:code, data:raw, until:raw.until || now+3600000,
        expires:Math.min(now+3600000, (raw.until || now+7200000)-5400000) };
      memory[slot] = entry;
      try {
        if (Object.keys(raw.programsByChannel).length < 400) global.localStorage.setItem(key,JSON.stringify(entry));
      } catch (ignore) {}
      return raw;
    });
  }

  function load(options) {
    var code = options.country;
    var jobs = [part(code,options.force)];
    if (options.music && code !== "us") jobs.push(part("music",options.force));
    return Promise.all(jobs.map(function (p) { return p.catch(function () { return null; }); }))
      .then(function (parts) {
        if (!parts[0] && !parts[1]) throw Error("No guide");
        var result = normalize(parts[0] || parts[1]);
        if (parts[0] && parts[1]) {
          var extra = normalize(parts[1]);
          extra.channels.forEach(function (id) {
            if (!result.programsByChannel[id]) {
              result.programsByChannel[id] = extra.programsByChannel[id];
              result.channels.push(id);
            }
          });
        }
        return result;
      });
  }

  function getPrograms(data, id) {
    return data && id && data.programsByChannel[id] || [];
  }

  function item(p) {
    return p ? {start:p[0], stop:p[1], title:p[2], subtitle:p[3], description:p[4]} : null;
  }

  function getNowNext(data, id, now) {
    var rows = getPrograms(data,id), time = now == null ? Date.now() : Number(now);
    var current = null, next = null;
    for (var i=0; i<rows.length; i++) {
      var row = rows[i];
      if (row[0] > time) {
        if (!current || row[0] >= current.stop) { next = item(row); break; }
      } else if (row[1] > time) current = item(row);
    }
    return {current:current, next:next, progress:current ? (time-current.start)/(current.stop-current.start) : 0};
  }

  global.TVGuideEPG = { load:load, getPrograms:getPrograms, getNowNext:getNowNext };
}(window));
