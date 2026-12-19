(function (global) {
  "use strict";

  var CHANNEL_REPO = "https://raw.githubusercontent.com/0304mattidk-source/kanal-liste-iptv/main/";
  var CHANNEL_CACHE_KEY = "tv-guide-channels-cache-v2";
  var guideRequest = 0, guideRefresh = 0;
  var zoomScale = 1;
  var ZOOM_KEY = "tv-guide-zoom-v1";
  var GEO_KEY = "tv-guide-hide-geo";
  var hideGeo = false;
  var catalog = [];
  var channelStatus = {};
  var QUALITY_KEY = "tv-guide-quality-v1";
  var SOUND_KEY = "tv-guide-sounds-v1";
  var PLAYBACK_KEY = "tv-guide-playback-v1";

  var QUALITY_LABELS = {
    highest: "Højeste tilgængelige",
    auto: "Automatisk",
    "1080": "1080p · Full HD",
    "720": "720p · HD",
    "540": "540p",
    "360": "360p"
  };
  var PLAYBACK_LABELS = {
    ok: "Start når jeg trykker OK",
    auto: "Start automatisk ved kanalvalg"
  };

  var state = {
    categories: [],
    epg: null,
    quality: "highest",
    playback: "ok",
    sounds: true,
    currentChannel: null,
    playerOpen: false,
    searchOpen: false,
    selectedCategory: null,
    allChannels: []
  };

  var el = {};
  var avplay = null;
  var toastTimer = null;
  var autoPlayTimer = null;
  var suppressAutoUntil = 0;
  var activeDropdown = null;
  var clickContext, clickBuffer, clickGain;
  var tickPending = false;
  var channelRows = [];
  var barTimer = null;
  var subtitleTrack = null;
  var subtitlesOn = false;
  var playingStream = false;
  var lastTimelineMinute = -1;
  var playerPrepareTimer = null;
  var categoryScrollUpdateTimer = null;
  var playbackSession = 0;

  function byId(id) { return document.getElementById(id); }

  function cacheRead(key) {
    try { return global.localStorage.getItem(key); } catch (error) { return null; }
  }

  function cacheWrite(key, value) {
    try { global.localStorage.setItem(key, value); } catch (error) {}
  }

  function showToast(message) {
    if (!el.toast) return;
    el.toast.textContent = message;
    el.toast.classList.remove("hidden");
    if (toastTimer) global.clearTimeout(toastTimer);
    toastTimer = global.setTimeout(function () {
      el.toast.classList.add("hidden");
    }, 2600);
  }

  function prepareClick() {
    var Context = global.AudioContext || global.webkitAudioContext;
    if (!Context) return;
    try {
      clickContext = new Context();
      clickGain = clickContext.createGain();
      clickGain.gain.value = 0.30;
      clickGain.connect(clickContext.destination);
      var request = new XMLHttpRequest();
      request.open("GET", el.uiSound.src, true);
      request.responseType = "arraybuffer";
      request.onload = function () {
        if (!request.response) return;
        clickContext.decodeAudioData(request.response, function (buffer) {
          clickBuffer = buffer;
        }, function () { console.warn("Kliklyd: bruger WAV-afspiller"); });
      };
      request.send();
    } catch (error) { console.warn("Kliklyd: bruger WAV-afspiller"); }
  }

  function soundTick() {
    if (!state.sounds || tickPending) return;
    // Focus and click can fire synchronously for one remote action.
    tickPending = true;
    Promise.resolve().then(function () { tickPending = false; });
    if (clickBuffer && clickContext.state !== "closed") {
      try {
        if (clickContext.state === "suspended") {
          var resumed = clickContext.resume();
          if (resumed && resumed.catch) resumed.catch(function () {
            clickBuffer = null;
            if (state.sounds) playWav();
          });
        }
        var source = clickContext.createBufferSource();
        source.buffer = clickBuffer;
        source.connect(clickGain);
        source.start(0);
        return;
      } catch (error) { clickBuffer = null; }
    }
    playWav();
  }

  function playWav() {
    if (!el.uiSound) return;
    try {
      el.uiSound.currentTime = 0;
      var playback = el.uiSound.play();
      if (playback && playback.catch) playback.catch(function () {});
    } catch (error) { console.warn("Kliklyd kunne ikke afspilles"); }
  }

  function fetchText(url) {
    return global.fetch(url, { cache: "no-store" }).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status + " for " + url);
      return response.text();
    });
  }

  var exportURL = "https://raw.githubusercontent.com/0304mattidk-source/TV-Guide-TizenBrew/countries/";
  var countries = { dk:"Danmark", se:"Sverige", no:"Norge", fi:"Finland", is:"Island", de:"Tyskland",
    gb:"Storbritannien", us:"USA", ca:"Canada", fr:"Frankrig", es:"Spanien", it:"Italien", nl:"Nederlandene",
    be:"Belgien", pl:"Polen", tr:"Tyrkiet", pt:"Portugal", at:"Østrig", ch:"Schweiz", au:"Australien",
    ie:"Irland", ua:"Ukraine", in:"Indien", jp:"Japan", br:"Brasilien" };
  var groups = { music:"Musik", news:"Nyheder", sports:"Sport", movies:"Film", entertainment:"Underholdning",
    kids:"Børn", general:"Generelt", documentary:"Dokumentar", other:"Andre", education:"Uddannelse",
    religious:"Religion", business:"Erhverv", lifestyle:"Livsstil", series:"Serier", culture:"Kultur",
    weather:"Vejr", comedy:"Komedie", travel:"Rejser", animation:"Animation", science:"Videnskab" };
  var country = "dk", homeCountry = "dk", musicList = null, musicRequest = 0, availableCountries = [], countryRequest = 0;
  var includeMusic = false, favorites = [], recent = [], dialog = null, returnFocus = null;
  var retryTimer = null, longTimer = null, heldRow = null, activeSource = 0;

  function readList(key) {
    try {
      var values = JSON.parse(cacheRead(key) || "[]");
      return Array.isArray(values) ? values : [];
    } catch (ignore) { return []; }
  }

  var alternateSources = {}, musicSources = {};
  function sourceList(c) {
    var key = (c.epgId || "").split("@")[0];
    var urls = [c.stream];
    (c.backups || []).concat((c.categoryId === "musik" || c.origin === "us" ? musicSources[key] : alternateSources[key]) || []).forEach(function (url) {
      if (/^https?:\/\//i.test(url) && urls.indexOf(url) < 0 && urls.length < 6) urls.push(url);
    });
    return urls;
  }

  function channelKey(c) { return c.epgId || c.stream; }
  function remember(channel) {
    if (!channel.stream) return;
    var id = channelKey(channel);
    recent = [id].concat(recent.filter(function (key) { return key !== id; })).slice(0, 40);
    cacheWrite("tv-recent", JSON.stringify(recent));
  }

  function rebuildLists() {
    var byKey = Object.create(null);
    state.allChannels.forEach(function (c) { byKey[channelKey(c)] = c; });
    function prepend(keys, id, label) {
      var rows = keys.filter(function (key) { return !!byKey[key]; }).slice(0, id === "recent" ? 10 : keys.length)
        .map(function (key) {
          var row = Object.assign({}, byKey[key]);
          row.categoryId = id;
          row.categoryName = label;
          return row;
        });
      if (rows.length) state.categories.unshift({id:id, name:label, channels:rows});
    }
    prepend(recent, "recent", "Senest sete");
    prepend(favorites, "favorites", "Favoritter");
  }

  function toggleFavorite(c) {
    var id = channelKey(c), i = favorites.indexOf(id);
    if (i < 0) favorites.push(id);
    else favorites.splice(i, 1);
    cacheWrite("tv-favorites", JSON.stringify(favorites));
    showToast(i < 0 ? "Føjet til favoritter" : "Fjernet fra favoritter");
    if (!state.playerOpen) refreshAndFocus(c);
  }

  function refreshAndFocus(c) {
    suppressAutoUntil = Date.now() + 1500;
    applyChannelFilters();
    var match = null;
    channelRows.forEach(function (row) {
      var data = row._tvChannel;
      if (channelKey(data) === channelKey(c) && (!match || data.categoryId === c.categoryId)) match = row;
    });
    if (match) focusWithScroll(match, el.channelScroll);
  }

  function visibleCatalog() {
    var lists = catalog.slice();
    var music = musicList;
    if (includeMusic && music && country !== "us") {
      var seen = Object.create(null);
      lists.forEach(function (list) {
        list.channels.forEach(function (c) { seen[channelKey(c)] = true; });
      });
      var extras = music.channels.filter(function (c) { return !seen[channelKey(c)]; });
      if (extras.length) lists.push({id:"musik",name:country === "dk" ? music.name : "Musik · USA",channels:extras});
    }
    return lists;
  }

  function groupCountry(rows, code) {
    var map = Object.create(null), lists = [];
    rows.forEach(function (row) {
      if (!row || !/^https:\/\//.test(row.stream) || !row.name) return;
      var group = row.group || "other";
      var label = groups[group] || group.charAt(0).toUpperCase() + group.slice(1);
      if (!map[group]) {
        map[group] = {id:code+"-"+lists.length, name:label, channels:[]};
        lists.push(map[group]);
      }
      row.backups = (row.backups || []).filter(function (url) { return /^https:\/\//.test(url); });
      row.origin = code;
      row.categoryId = map[group].id;
      row.categoryName = label;
      if (!/^https:\/\//.test(row.logo)) row.logo = "";
      map[group].channels.push(row);
    });
    return lists.sort(function (a,b) { return a.name.localeCompare(b.name); });
  }

  function optionalMap(file) {
    return fetchText(exportURL + file).then(JSON.parse).catch(function () { return {}; });
  }

  function loadMusic() {
    var request = ++musicRequest;
    musicList = null;
    musicSources = {};
    if (!includeMusic || country === "us") return;
    var category = { id:"musik", name:"Musik · USA" };
    Promise.all([fetchText(CHANNEL_REPO + "kategorier/musik/kanaler.txt"), optionalMap("us-sources.json")])
      .then(function (parts) {
        if (request !== musicRequest) return;
        category.channels = parseChannelList(parts[0], category);
        category.channels.forEach(function (row) { row.origin = "us"; });
        musicSources = parts[1];
        musicList = category;
        if (!state.playerOpen) {
          var focused = document.activeElement;
          if (focused && focused._tvChannel) refreshAndFocus(focused._tvChannel);
          else {
            var wasCountry = focused === el.countryButton;
            applyChannelFilters();
            if (wasCountry) el.countryButton.focus();
          }
        }
      }).catch(function () {
        if (request === musicRequest) showToast("Musiklisten kunne ikke hentes.");
      });
  }

  function chooseCountry(code, initial) {
    if (!Object.prototype.hasOwnProperty.call(countries, code)) return;
    var request = ++countryRequest;
    function select(data, cached) {
      if (request !== countryRequest || state.playerOpen) return;
      if (!data.categories.length) throw Error("empty");
      country = code;
      state.epg = null;
      catalog = data.categories;
      channelStatus = data.status || {};
      alternateSources = data.sources || {};
      cacheWrite("tv-country", country);
      state.selectedCategory = null;
      el.searchInput.value = "";
      el.channelScroll.scrollTop = 0;
      if (!includeMusic || code === "us") {
        ++musicRequest;
        musicList = null;
        musicSources = {};
      }
      applyChannelFilters();
      if (includeMusic && !musicList && code !== "us") loadMusic();
      loadEPG(false);
      if (!initial && !dialog && el.settingsOverlay.classList.contains("hidden")) {
        focusWithScroll(el.countryButton, el.categoryRail);
      }
      if (cached) showToast("Viser senest gemte liste for " + countries[code]);
    }
    if (!initial) showToast("Henter kanaler fra " + countries[code] + "…");
    var job = code === "dk" ? loadDanish() : fetchText(exportURL + code + ".json").then(function (raw) {
      return {categories:groupCountry(JSON.parse(raw), code)};
    });
    return job.then(function (data) {
      if (request !== countryRequest || state.playerOpen) return;
      select(data, false);
      cacheWrite(CHANNEL_CACHE_KEY, JSON.stringify({code:code, data:data}));
    }).catch(function () {
      if (request !== countryRequest || state.playerOpen) return;
      try {
        var saved = JSON.parse(cacheRead(CHANNEL_CACHE_KEY) || "null");
        if (saved && saved.code === code && saved.data.categories.length) return select(saved.data, true);
      } catch (ignore) {}
      if (!catalog.length) {
        country = code;
        applyChannelFilters();
        el.statusLine.textContent = "Vælg et land for at prøve igen.";
      }
      showToast("Kanalerne for " + countries[code] + " kunne ikke hentes.");
    });
  }

  function dismissMenu() {
    if (!dialog) return;
    dialog = null;
    el.options.classList.add("hidden");
    if (returnFocus && document.body.contains(returnFocus)) {
      suppressAutoUntil = Date.now() + 1000;
      returnFocus.focus();
    } else if (!state.playerOpen) el.countryButton.focus();
    if (state.playerOpen) showPlayerBar();
  }

  function menu(title, description, items) {
    global.clearTimeout(autoPlayTimer);
    global.clearTimeout(barTimer);
    if (!dialog) returnFocus = document.activeElement;
    dialog = [];
    el.options.innerHTML = "";
    var panel = document.createElement("section");
    panel.className = "settings-panel tv-menu";
    function add(tag, text) {
      var node = document.createElement(tag);
      node.textContent = text;
      panel.appendChild(node);
      return node;
    }
    add("h2", title);
    if (description) add("p", description);
    items.concat([["Tilbage"]]).forEach(function (item) {
      var button = add("button", item[0]);
      if (item[2]) addFlag(button, item[2]);
      button.onclick = function () {
        dismissMenu();
        if (item[1]) item[1]();
      };
      dialog.push(button);
    });
    el.options.appendChild(panel);
    el.options.classList.remove("hidden");
    dialog[0].focus();
  }

  function addFlag(button, code) {
    var flag = document.createElement("span");
    flag.className = "country-flag flag-" + code;
    flag.setAttribute("aria-hidden", "true");
    button.classList.add("with-flag");
    button.appendChild(flag);
  }

  function drawHome() {
    var button = byId("homeCountry");
    button.textContent = countries[homeCountry];
    addFlag(button, homeCountry);
  }

  function countryMenu(home) {
    var setting = home === true;
    var selected = setting ? homeCountry : country;
    menu(setting ? "Vælg hjemland" : "Vælg land", setting ?
      "Hjemlandet bestemmer, hvilke geoblokerede kanaler der altid vises." :
      "Kanaler fra IPTV Nexus og din danske kanalliste", Object.keys(countries)
      .filter(function (code) { return code === "dk" || !availableCountries.length || availableCountries.indexOf(code) >= 0; })
      .map(function (code) {
        return [(selected === code ? "✓  " : "") + countries[code], function () {
          if (!setting) return chooseCountry(code);
          homeCountry = code;
          cacheWrite("tv-home-country", code);
          drawHome();
          applyChannelFilters();
        }, code];
      }));
  }

  function extra(track) {
    try { return JSON.parse(track.extra_info || "{}") || {}; } catch (ignore) { return {}; }
  }
  function tracks(current) {
    try { return (current ? avplay.getCurrentStreamInfo() : avplay.getTotalTrackInfo()) || []; }
    catch (ignore) { return []; }
  }
  function streamInfo() {
    var lines = [];
    tracks(true).forEach(function (track) {
      var x = extra(track);
      if (track.type === "VIDEO") {
        var res = x.Width && x.Height ? x.Width + " × " + x.Height : "";
        var fps = x.fps || x.FrameRate || x.frameRate;
        var rate = x.Bit_rate || x.bitrate || x.BitRate;
        lines.push([res, x.fourCC || x.codec, fps && fps + " fps", rate && rate + " bit/s"].filter(Boolean).join(" · "));
      }
      if (track.type === "AUDIO") lines.push("Lyd · " + (x.language || x.Language || "Spor " + track.index) + " " + (x.fourCC || ""));
    });
    try {
      var bandwidth = Number(avplay.getStreamingProperty("CURRENT_BANDWIDTH"));
      if (bandwidth > 0) lines.push("Båndbredde · " + Math.round(bandwidth / 1000) + " kbit/s");
    } catch (ignore) {}
    var info = lines.filter(Boolean).join("\n") || "TV’et oplyser ingen streamdata.";
    menu("Streaminformation", info + "\nKilde " + (activeSource + 1), []);
  }

  function programInfo(c) {
    var item = state.epg && global.TVGuideEPG && global.TVGuideEPG.getNowNext(state.epg,c.epgId).current;
    menu(c.name, item ? [item.title, formatTime(item.start)+" – "+formatTime(item.stop),
      item.subtitle, item.description || "Ingen beskrivelse."].filter(Boolean).join("\n") :
      "Der er ingen programoplysninger for denne kanal.", []);
  }

  function audioMenu() {
    var current = tracks(true).filter(function (t) { return t.type === "AUDIO"; })[0];
    var items = tracks(false).filter(function (t) { return t.type === "AUDIO"; }).map(function (t) {
      var x = extra(t);
      return [(current && current.index === t.index ? "✓  " : "") + (x.language || x.Language || "Lydspor") + " · " + t.index, function () {
        try {
          if (avplay.getState() !== "PLAYING") { showToast("Genoptag afspilning først."); return; }
          avplay.setSelectTrack("AUDIO", t.index);
          showToast("Lydspor valgt");
        } catch (error) { showToast("TV’et kan ikke skifte lydspor på denne stream."); }
      }];
    });
    menu("Lydspor", items.length ? "" : "Ingen valgbare lydspor.", items);
  }

  function seekLive(delta) {
    try {
      var windowMs = avplay.getStreamingProperty("GET_LIVE_DURATION").split("|").map(Number);
      var start = windowMs[0], end = windowMs[1], now = avplay.getCurrentTime();
      if (!isFinite(start) || !isFinite(end) || end - start < 3000 || now < start || now > end) throw Error();
      var target = Math.max(start, Math.min(end - 1500, delta === 0 ? end : now + delta));
      var session = playbackSession;
      avplay.seekTo(Math.round(target), function () {
        if (session === playbackSession) showToast("Ca. " + Math.round((end-target)/1000) + " sek. bag live");
      }, function () { if (session === playbackSession) showToast("Kan ikke spole her."); });
    } catch (ignore) { showToast("Denne stream har ingen tilgængelig tidsforskydning."); }
  }

  function playerMenu() {
    var c = state.currentChannel;
    var items = [
      [favorites.indexOf(channelKey(c)) < 0 ? "☆  Føj til favoritter" : "★  Fjern fra favoritter", function () { toggleFavorite(c); }],
      ["Programinformation", function () { programInfo(c); }],
      ["Lydspor", audioMenu], ["Streaminformation", streamInfo],
      ["Spol 30 sekunder tilbage", function () { seekLive(-30000); }],
      ["Spol 30 sekunder frem", function () { seekLive(30000); }],
      ["Til live", function () { seekLive(0); }],
      ["Genstart afspilning", function () { openPlayer(c); }]
    ];
    var sources = sourceList(c);
    if (sources.length > 1) items.push(["Skift kilde · " + (activeSource+1) + "/" + sources.length, function () {
      menu("Vælg kilde", "Valget huskes på dette TV.", sources.map(function (url, index) {
        return [(index === activeSource ? "✓  " : "") + "Kilde " + (index + 1) + " · " + url.split("/")[2], function () {
          cacheWrite("tv-source-" + channelKey(c), url);
          openPlayer(c, index);
        }];
      }));
    }]);
    menu(c.name, "CH + / − skifter kanal", items);
  }

  function zap(step) {
    var index = -1, current = state.currentChannel;
    channelRows.forEach(function (row, i) {
      if (row._tvChannel === current) index = i;
    });
    if (index < 0) index = channelRows.map(function (row) { return channelKey(row._tvChannel); }).indexOf(channelKey(current));
    for (var n = 1; n <= channelRows.length; n++) {
      var next = channelRows[(index + step*n + channelRows.length*2) % channelRows.length]._tvChannel;
      if (channelKey(next) !== channelKey(current)) { openPlayer(next); return; }
    }
  }

  function parseChannelList(text, category) {
    var channels = [];
    var lines = text.split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (line.indexOf("#backup ") === 0 && channels.length && /^https?:\/\//i.test(line.slice(8).trim())) {
        channels[channels.length-1].backups.push(line.slice(8).trim());
      }
      if (line.toLowerCase() === "#always" && channels.length) {
        channels[channels.length - 1].always = true;
      }
      if (!line || line.charAt(0) === "#") continue;
      var fields = line.split("|");
      if (fields.length < 2) continue;
      var name = (fields[0] || "").trim();
      var stream = (fields[1] || "").trim();
      var logo = (fields[2] || "").trim();
      var epgId = (fields[3] || "").trim();
      if (!name || !/^https?:\/\//i.test(stream)) continue;
      if (!/^https?:\/\//i.test(logo) || /^https?:\/\/https?:\/\//i.test(logo)) logo = "";
      channels.push({
        name: name,
        stream: stream,
        backups: [],
        logo: logo,
        epgId: epgId,
        categoryId: category.id,
        categoryName: category.name
      });
    }
    return channels;
  }

  function isVisibleChannel(channel) {
    var item = channelStatus[channel.stream];
    if (channel.always) return true;
    if (item && item.state === "unknown") return false;
    if (channel.geo || (item && item.state === "geo")) {
      return !hideGeo || (channel.origin || country) === homeCountry;
    }
    if (!item) return true;
    return !(item.state === "dead" && item.failures >= 3);
  }

  function applyChannelFilters() {
    state.categories = [];
    state.allChannels = [];
    visibleCatalog().forEach(function (category) {
      var channels = category.channels.filter(isVisibleChannel);
      if (!channels.length) return;
      state.categories.push({ id: category.id, name: category.name, channels: channels });
      state.allChannels = state.allChannels.concat(channels);
    });
    rebuildLists();
    if (!state.categories.some(function (c) { return c.id === state.selectedCategory; })) {
      state.selectedCategory = null;
    }
    renderGuide();
  }

  function loadDanish() {
    return fetchText(CHANNEL_REPO + "categories.json").then(function (raw) {
      var categories = JSON.parse(raw).filter(function (category) { return category.id !== "musik"; });
      var jobs = [fetchText(CHANNEL_REPO + "status.json").then(JSON.parse).catch(function () { return {}; }),
        optionalMap("dk-sources.json")];
      categories.forEach(function (category) {
        jobs.push(fetchText(CHANNEL_REPO + category.path).then(function (text) {
          category.channels = parseChannelList(text, category);
          category.channels.forEach(function (row) { row.origin = "dk"; });
          return category;
        }));
      });
      return Promise.all(jobs);
    }).then(function (results) {
      return {status:results[0], sources:results[1], categories:results.slice(2)};
    });
  }

  function formatTime(value) {
    var date = value instanceof Date ? value : new Date(value);
    var hours = String(date.getHours());
    var minutes = String(date.getMinutes());
    if (hours.length < 2) hours = "0" + hours;
    if (minutes.length < 2) minutes = "0" + minutes;
    return hours + ":" + minutes;
  }

  function formatDate(date) {
    try {
      var value = date.toLocaleDateString("da-DK", {
        weekday: "long",
        day: "numeric",
        month: "long"
      });
      return value.charAt(0).toUpperCase() + value.slice(1);
    } catch (error) {
      return date.getDate() + ". " + (date.getMonth() + 1) + ".";
    }
  }

  function updateTimeHeader() {
    var now = new Date();
    var start = new Date(now.getTime() - 30 * 60 * 1000);
    el.timeGrid.innerHTML = "";
    for (var i = 0; i < 4; i++) {
      var tickTime = new Date(start.getTime() + i * 30 * 60 * 1000);
      var tick = document.createElement("div");
      tick.className = "time-tick" + (i === 1 ? " now-label" : "");
      tick.textContent = formatTime(tickTime);
      el.timeGrid.appendChild(tick);
    }
  }

  function channelLogoClass(channel) {
    var name = (channel.name || "").toLowerCase();
    var category = (channel.categoryId || "").toLowerCase();
    if (name.indexOf("dr") === 0) return "dr";
    if (name.indexOf("tv 2") === 0) return "tv2";
    if (category.indexOf("nyhed") !== -1) return "news";
    if (category.indexOf("sport") !== -1) return "sport";
    if (category.indexOf("film") !== -1) return "film";
    return "";
  }

  function renderTimeline(container, channel) {
    var now = new Date();
    var startWindow = now.getTime() - 30 * 60 * 1000;
    var endWindow = now.getTime() + 90 * 60 * 1000;
    var totalWindow = endWindow - startWindow;
    var programs = state.epg && global.TVGuideEPG ?
      global.TVGuideEPG.getPrograms(state.epg, channel.epgId) : [];
    var shown = [];

    for (var i = 0; i < programs.length; i++) {
      var start = programs[i][0];
      if (start >= endWindow) break;
      var stop = programs[i][1];
      if (!isFinite(start) || !isFinite(stop)) continue;
      if (stop > startWindow && start < endWindow) {
        shown.push({ item: programs[i], start: start, stop: stop });
      }
    }

    if (!shown.length) {
      var empty = document.createElement("div");
      empty.className = "no-epg";
      empty.textContent = "Programinfo ikke tilgængelig";
      container.appendChild(empty);
      return;
    }

    shown.forEach(function (entry) {
      var clippedStart = Math.max(startWindow, entry.start);
      var clippedStop = Math.min(endWindow, entry.stop);
      var duration = Math.max(1, clippedStop - clippedStart);
      var block = document.createElement("div");
      var isCurrent = entry.start <= now.getTime() && entry.stop > now.getTime();
      block.className = "program" + (isCurrent ? " current" : "");
      block.style.flexBasis = (duration / totalWindow * 100) + "%";
      block.style.flexGrow = "0";

      var title = document.createElement("div");
      title.className = "program-title";
      title.textContent = entry.item[2] || "Program";
      var time = document.createElement("div");
      time.className = "program-time";
      time.textContent = formatTime(new Date(clippedStart));

      block.appendChild(title);
      block.appendChild(time);
      container.appendChild(block);
    });

    var marker = document.createElement("div");
    marker.className = "now-line";
    container.appendChild(marker);
  }

  function loadChannelLogo(image) {
    if (!image || image.getAttribute("data-loaded") === "true") return;
    var source = image.getAttribute("data-src");
    if (!source) return;
    image.setAttribute("data-loaded", "true");
    image.src = source;
  }

  function loadLogosAround(row) {
    if (!row || !el.sections) return;
    var rows = channelRows;
    var index = row._guideIndex;
    if (rows[index] !== row) return;
    var start = Math.max(0, index - 13);
    var end = Math.min(rows.length, index + 14);
    for (var j = start; j < end; j++) {
      fillRow(rows[j], rows[j]._tvChannel);
      loadChannelLogo(rows[j].querySelector(".logo-image"));
    }
  }

  function createChannelRow(channel) {
    var button = document.createElement("button");
    button.type = "button";
    button.className = "channel-row";
    button.setAttribute("data-channel-name", channel.name);
    button.setAttribute("aria-label", "Afspil " + channel.name);
    button._tvChannel = channel;
    button._guideIndex = channelRows.length;
    channelRows.push(button);

    if (state.allChannels.length < 300 || button._guideIndex < 16) fillRow(button, channel);
    bindRow(button, channel);
    return button;
  }

  function fillRow(button, channel) {
    if (button.firstChild) return;
    var logo = document.createElement("span");
    logo.className = "logo-tile " + channelLogoClass(channel);
    if (channel.logo) {
      logo.classList.add("has-logo");
      var image = document.createElement("img");
      image.className = "logo-image";
      image.setAttribute("data-src", channel.logo);
      image.alt = "";
      image.onerror = function () {
        logo.classList.remove("has-logo");
        logo.innerHTML = "";
        var fallback = document.createElement("span");
        fallback.className = "logo-main";
        fallback.textContent = channel.name.substring(0, 3).toUpperCase();
        var sub = document.createElement("span");
        sub.className = "logo-sub";
        sub.textContent = "TV";
        logo.appendChild(fallback);
        logo.appendChild(sub);
      };
      logo.appendChild(image);
    } else {
      var fallbackLogo = document.createElement("span");
      fallbackLogo.className = "logo-main";
      fallbackLogo.textContent = channel.name.substring(0, 3).toUpperCase();
      var fallbackSub = document.createElement("span");
      fallbackSub.className = "logo-sub";
      fallbackSub.textContent = "TV";
      logo.appendChild(fallbackLogo);
      logo.appendChild(fallbackSub);
    }

    var logoDivider = document.createElement("span");
    logoDivider.className = "logo-divider";

    var info = document.createElement("span");
    info.className = "channel-info";
    var name = document.createElement("span");
    name.className = "channel-name";
    name.textContent = (favorites.indexOf(channelKey(channel)) >= 0 ? "★ " : "") + channel.name;
    var current = state.epg && global.TVGuideEPG ?
      global.TVGuideEPG.getNowNext(state.epg, channel.epgId) : null;
    var tag = document.createElement("span");
    tag.className = "channel-tag";
    if (current && current.current) {
      tag.textContent = "NU · " + current.current.title;
    } else if (current && current.next) {
      tag.textContent = "NÆSTE · " + current.next.title;
    } else {
      tag.textContent = channel.epgId ? "Programguide" : "Programinfo ikke tilgængelig";
    }
    info.appendChild(name);
    info.appendChild(tag);

    var infoDivider = document.createElement("span");
    infoDivider.className = "info-divider";

    var track = document.createElement("span");
    track.className = "program-track";
    renderTimeline(track, channel);

    button.appendChild(logo);
    button.appendChild(logoDivider);
    button.appendChild(info);
    button.appendChild(infoDivider);
    button.appendChild(track);
  }

  function bindRow(button, channel) {
    button.addEventListener("click", function () {
      openPlayer(channel);
    });
    button.addEventListener("focus", function () {
      soundTick();
      updateNavSelection(channel.categoryId);
      loadLogosAround(button);
      if (!dialog && state.playback === "auto") scheduleAutoPlay(channel);
    });
    button.addEventListener("blur", function () {
      if (autoPlayTimer) {
        global.clearTimeout(autoPlayTimer);
        autoPlayTimer = null;
      }
    });
  }

  function updateNavSelection(categoryId) {
    if (!categoryId) return;
    if (state.selectedCategory === categoryId) {
      revealCategory(el.categoryRail.querySelector(".category-tile.selected"));
      return;
    }
    state.selectedCategory = categoryId;
    var buttons = el.categoryRail.querySelectorAll(".category-tile");
    for (var i = 0; i < buttons.length; i++) {
      var selected = buttons[i].getAttribute("data-category") === categoryId;
      buttons[i].classList.toggle("selected", selected);
      if (selected) {
        buttons[i].setAttribute("aria-current", "location");
        revealCategory(buttons[i]);
      }
      else buttons[i].removeAttribute("aria-current");
    }
  }

  function revealCategory(tile) {
    if (tile && !el.categoryRail.contains(document.activeElement)) {
      scrollFocusedIntoView(el.categoryRail, tile);
    }
  }

  // Keep the category highlight synchronized with the section at the top
  // of the channel list, even when the user scrolls without clicking a tile.
  function updateCategoryFromScroll() {
    if (!el.channelScroll || !el.sections) return;
    if (channelRows.length >= 300) {
      var low = 0, high = channelRows.length - 1;
      var top = el.channelScroll.getBoundingClientRect().top;
      while (low < high) {
        var mid = (low + high) >> 1;
        if (channelRows[mid].getBoundingClientRect().bottom < top) low = mid + 1;
        else high = mid;
      }
      loadLogosAround(channelRows[low]);
    }
    var sections = el.sections.querySelectorAll(".section");
    if (!sections.length) return;

    var containerRect = el.channelScroll.getBoundingClientRect();
    var focused = document.activeElement;
    if (focused && focused._tvChannel && el.sections.contains(focused)) {
      var bounds = focused.getBoundingClientRect();
      if (bounds.top >= containerRect.top - 1 && bounds.bottom <= containerRect.bottom + 1) {
        updateNavSelection(focused._tvChannel.categoryId);
        return;
      }
    }
    var anchorY = containerRect.top + 88 * zoomScale;
    var activeSection = null;
    var firstVisible = null;

    for (var i = 0; i < sections.length; i++) {
      var rect = sections[i].getBoundingClientRect();
      if (rect.bottom <= containerRect.top + 6 * zoomScale) continue;
      if (!firstVisible) firstVisible = sections[i];
      if (rect.top <= anchorY) activeSection = sections[i];
      else if (activeSection) break;
      else {
        activeSection = sections[i];
        break;
      }
    }

    if (!activeSection) activeSection = firstVisible || sections[0];
    if (activeSection) {
      updateNavSelection(activeSection.getAttribute("data-section-category"));
    }
  }

  function scheduleCategoryScrollUpdate() {
    if (categoryScrollUpdateTimer) return;
    categoryScrollUpdateTimer = global.setTimeout(function () {
      categoryScrollUpdateTimer = null;
      updateCategoryFromScroll();
    }, 40);
  }

  function addSettingsTile() {
    var settingsButton = document.createElement("button");
    settingsButton.type = "button";
    settingsButton.id = "settingsButton";
    settingsButton.className = "settings-tile";
    settingsButton.innerHTML =
      '<span class="settings-glyph" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-1.7 2.94-.08-.02a1.7 1.7 0 0 0-1.75.62l-.05.07h-3.4l-.05-.07a1.7 1.7 0 0 0-1.75-.62l-.08.02-1.7-2.94.06-.06A1.7 1.7 0 0 0 9.6 15l-.08-.04v-3.4l.08-.04a1.7 1.7 0 0 0-.34-1.88l-.06-.06 1.7-2.94.08.02a1.7 1.7 0 0 0 1.75-.62l.05-.07h3.4l.05.07a1.7 1.7 0 0 0 1.75.62l.08-.02 1.7 2.94-.06.06A1.7 1.7 0 0 0 19.4 11.5l.08.04v3.4z" transform="translate(-2 -2)"></path></svg></span>' +
      '<span class="settings-text"><span class="settings-name">Indstillinger</span>' +
      '<span class="settings-sub">Video, afspilning og lyd</span></span>';
    settingsButton.addEventListener("focus", function () {
      soundTick();
    });
    settingsButton.addEventListener("click", function () {
      soundTick();
      openSettings();
    });
    el.categoryRail.appendChild(settingsButton);
    el.settingsButton = settingsButton;
  }

  function renderGuide() {
    channelRows = [];
    el.categoryRail.innerHTML = "";
    el.countryButton = document.createElement("button");
    el.countryButton.className = "settings-tile country-tile";
    el.countryButton.textContent = "Land · " + countries[country] + "  ⌄";
    addFlag(el.countryButton, country);
    el.countryButton.onclick = countryMenu;
    el.categoryRail.appendChild(el.countryButton);
    el.sections.innerHTML = "";
    var query = el.searchInput.value.toLowerCase().replace(/^\s+|\s+$/g, "");
    var visibleCount = 0;

    state.categories.forEach(function (category) {
      var count = category.channels ? category.channels.length : 0;
      var navButton = document.createElement("button");
      navButton.type = "button";
      navButton.className = "category-tile" +
        (state.selectedCategory === category.id ? " selected" : "");
      navButton.setAttribute("data-category", category.id);
      if (state.selectedCategory === category.id) navButton.setAttribute("aria-current", "location");
      var categoryName = document.createElement("div");
      categoryName.className = "category-name";
      categoryName.textContent = category.name;
      var categoryCount = document.createElement("div");
      categoryCount.className = "category-count";
      categoryCount.textContent = count + (count === 1 ? " kanal" : " kanaler");
      navButton.appendChild(categoryName);
      navButton.appendChild(categoryCount);
      navButton.addEventListener("focus", function () {
        soundTick();
      });
      navButton.addEventListener("click", function () {
        soundTick();
        updateNavSelection(category.id);
        var target = byId("section-" + category.id);
        focusFirstChannel(category.id);
      });
      el.categoryRail.appendChild(navButton);

      var filtered = (category.channels || []).filter(function (channel) {
        return !query || channel.name.toLowerCase().indexOf(query) !== -1;
      });
      if (!filtered.length) return;
      visibleCount += filtered.length;

      var section = document.createElement("section");
      section.className = "section";
      section.id = "section-" + category.id;
      section.setAttribute("data-section-category", category.id);

      var heading = document.createElement("div");
      heading.className = "group-heading";
      var title = document.createElement("span");
      title.className = "group-heading-label";
      title.textContent = category.name;
      var countLabel = document.createElement("span");
      countLabel.className = "group-count";
      countLabel.textContent = filtered.length + (filtered.length === 1 ? " kanal" : " kanaler");
      heading.appendChild(title);
      heading.appendChild(countLabel);
      section.appendChild(heading);

      filtered.forEach(function (channel) {
        section.appendChild(createChannelRow(channel));
      });
      el.sections.appendChild(section);
    });

    addSettingsTile();
    el.emptyState.classList.toggle("hidden", visibleCount > 0);
    if (!state.selectedCategory && state.categories.length) {
      updateNavSelection(state.categories[0].id);
    }

    // Tizen does not automatically focus the first TV control when an app opens.
    // Give the first channel row focus so arrow keys work immediately on the remote.
    var activeElement = document.activeElement;
    if (!state.playerOpen && !dialog && visibleCount > 0 &&
        (!activeElement || activeElement === document.body || activeElement === document.documentElement)) {
      var firstFocusableChannel = el.sections.querySelector(".channel-row");
      if (firstFocusableChannel) {
        focusWithScroll(firstFocusableChannel, el.channelScroll);
      }
    }

    if (channelRows.length) loadLogosAround(channelRows[0]);
    if (!visibleCount && document.activeElement === document.body) el.countryButton.focus();
    updateCategoryFromScroll();

    updateGuideStatus();
  }

  function updateGuideStatus() {
    var total = state.allChannels.length;
    el.statusLine.textContent = total + " kanalplaceringer · " +
      (state.epg ? ((state.epg.channels || []).length + " med programdata") : countries[country]);
    el.guideMeta.textContent = "PROGRAMMER · 2 TIMER";
  }

  function focusFirstChannel(categoryId) {
    var section = byId("section-" + categoryId);
    if (!section) return;
    var row = section.querySelector(".channel-row");
    if (row) {
      focusWithScroll(row, el.channelScroll);
    }
  }

  function setZoom(value) {
    var percent = Number(value);
    if ([100, 110, 125, 140, 150, 175].indexOf(percent) < 0) percent = 125;
    zoomScale = percent / 100;
    // Keep AVPlay outside the transformed guide and settings layers.
    [byId("app"), el.settingsOverlay, el.options].forEach(function (layer) {
      if (!layer) return;
      layer.style.width = layer.style.height = (100 / zoomScale) + "%";
      layer.style.transform = "scale(" + zoomScale + ")";
    });
    byId("zoomValue").textContent = percent + " %";
    var options = byId("zoomMenu").querySelectorAll(".dropdown-option");
    for (var i = 0; i < options.length; i++) {
      options[i].classList.toggle("selected-option", options[i].getAttribute("data-value") === String(percent));
    }
  }

  function scrollFocusedIntoView(container, element) {
    if (!container || !element) return;
    // Rectangles are scaled screen pixels, scrollTop is in layout pixels.
    var frame = container.getBoundingClientRect();
    var rect = element.getBoundingClientRect();
    var top = rect.top;
    if (element._tvChannel && element.parentNode.querySelector(".channel-row") === element) {
      var heading = element.parentNode.querySelector(".group-heading");
      if (heading) top = heading.getBoundingClientRect().top;
    }
    var above = (top - frame.top) / zoomScale - container.clientTop - 8;
    var below = (rect.bottom - frame.bottom) / zoomScale + 8;
    if (above < 0) container.scrollTop = Math.max(0, Math.floor(container.scrollTop + above));
    else if (below > 0) container.scrollTop = Math.ceil(container.scrollTop + below);
  }

  function focusWithScroll(element, container) {
    if (!element) return;
    if (!container) {
      element.focus();
      return;
    }
    var previousScroll = container.scrollTop;
    element.focus();
    // Use the same margins in both directions after native focus scrolling.
    if (Math.abs(container.scrollTop - previousScroll) > 0.1) {
      container.scrollTop = previousScroll;
    }
    scrollFocusedIntoView(container, element);
  }

  function moveVerticalFocus(active, direction) {
    if (!active) return false;

    if (active.classList && (active.classList.contains("category-tile") || active === el.settingsButton || active === el.countryButton)) {
      var railItems = el.categoryRail.querySelectorAll(".category-tile, .settings-tile");
      var railIndex = -1;
      for (var r = 0; r < railItems.length; r++) {
        if (railItems[r] === active) { railIndex = r; break; }
      }
      var railNext = railIndex + direction;
      if (railNext >= 0 && railNext < railItems.length) {
        focusWithScroll(railItems[railNext], el.categoryRail);
        return true;
      }
      return false;
    }

    if ((active === el.searchFocus || active === el.searchInput) && direction > 0) {
      var firstRow = el.sections.querySelector(".channel-row");
      if (firstRow) {
        focusWithScroll(firstRow, el.channelScroll);
        return true;
      }
      return false;
    }

    if (active && active.classList && active.classList.contains("channel-row")) {
      var rows = channelRows;
      var rowIndex = active._guideIndex;
      if (rows[rowIndex] !== active) return false;
      var nextIndex = rowIndex + direction;
      if (nextIndex >= 0 && nextIndex < rows.length) {
        focusWithScroll(rows[nextIndex], el.channelScroll);
        return true;
      }
      if (direction < 0 && rowIndex === 0) {
        focusWithScroll(el.searchFocus, el.channelScroll);
        return true;
      }
    }
    return false;
  }

  function loadEPG(force) {
    if (!global.TVGuideEPG) return Promise.resolve(null);
    var request = ++guideRequest;
    guideRefresh = Date.now() + 3600000;
    el.epgStatus.textContent = "Henter programdata…";
    return global.TVGuideEPG.load({country:country, music:includeMusic, force:force}).then(function (data) {
      if (request !== guideRequest) return null;
      state.epg = data;
      var count = data.channels.length;
      el.epgStatus.textContent = countries[country] + " · " + count + " kanaler med programdata · " + formatTime(data.updatedAt);
      if (!state.playerOpen) refreshProgramRows(true);
      else lastTimelineMinute = -1;
      updateGuideStatus();
      return data;
    }).catch(function () {
      if (request !== guideRequest) return null;
      guideRefresh = Date.now() + 15 * 60000;
      el.epgStatus.textContent = "Ingen programdata tilgængelige for " + countries[country];
      updateGuideStatus();
      if (force) showToast(el.epgStatus.textContent);
      return null;
    });
  }

  function openSettings() {
    el.settingsOverlay.classList.remove("hidden");
    el.settingsOverlay.setAttribute("aria-hidden", "false");
    if (el.settingsButton) el.settingsButton.blur();
    el.settingsClose.focus();
  }

  function closeDropdown() {
    if (!activeDropdown) return false;
    activeDropdown.menu.classList.remove("open");
    activeDropdown.trigger.setAttribute("aria-expanded", "false");
    activeDropdown.trigger.focus();
    activeDropdown = null;
    return true;
  }

  function closeSettings() {
    closeDropdown();
    el.settingsOverlay.classList.add("hidden");
    el.settingsOverlay.setAttribute("aria-hidden", "true");
    if (el.settingsButton) focusWithScroll(el.settingsButton, el.categoryRail);
  }

  function bitrateSetting(quality) {
    if (quality === "auto") return "STARTBITRATE=AVERAGE";
    if (quality === "1080") return "STARTBITRATE=5000";
    if (quality === "720") return "STARTBITRATE=1500";
    if (quality === "540") return "STARTBITRATE=900";
    if (quality === "360") return "STARTBITRATE=500";
    return "STARTBITRATE=HIGHEST";
  }

  function describeAvPlayError(error) {
    if (error === null || typeof error === "undefined") return "Ukendt AVPlay-fejl";
    if (typeof error === "number") {
      return "AVPlay-kode " + String(error);
    }
    if (typeof error === "string") return error;
    var parts = [];
    if (error.name) parts.push(String(error.name));
    if (error.message) parts.push(String(error.message));
    if (typeof error.code !== "undefined") parts.push("kode " + String(error.code));
    if (!parts.length) {
      try { parts.push(JSON.stringify(error)); } catch (ignore) {}
    }
    return parts.join(" · ") || String(error);
  }

  function formatAvPlayDiagnostic(eventId, errorMessage) {
    var detail = eventId != null ? String(eventId) : "AVPlay streamfejl";
    if (errorMessage == null || errorMessage === "") return detail;
    var message = describeAvPlayError(errorMessage);
    try {
      var parsed = JSON.parse(message);
      if (parsed.error_code != null) detail = String(parsed.error_code);
      if (parsed.detail_info) detail += " · " + String(parsed.detail_info);
      if (parsed.connect_error) detail += " · forbindelse: " + JSON.stringify(parsed.connect_error);
      if (parsed.http_status || parsed.status_code) {
        detail += " · HTTP " + String(parsed.http_status || parsed.status_code);
      }
      if (parsed.error_code == null && !parsed.detail_info && !parsed.connect_error && !parsed.http_status && !parsed.status_code) {
        detail += " · " + message;
      }
    } catch (ignore) {
      detail += " · " + message;
    }
    return detail;
  }

  function applyQuality(player, streamUrl) {
    if (!player || typeof player.setStreamingProperty !== "function") return;
    // ADAPTIVE_INFO is intended for adaptive HLS/DASH streams, not ordinary
    // progressive HTTP media. Avoid sending it to unrelated stream formats.
    if (!/\.(?:m3u8|mpd)(?:$|[?#])/i.test(streamUrl || "")) return;
    try {
      player.setStreamingProperty("ADAPTIVE_INFO", bitrateSetting(state.quality));
    } catch (error) {}
  }

  function drawSubtitleButton() {
    var button = el.subtitleToggle;
    if (subtitleTrack === null && document.activeElement === button) button.blur();
    button.classList.toggle("hidden", subtitleTrack === null);
    button.setAttribute("aria-pressed", String(subtitlesOn));
    button.textContent = "Undertekster · " + (subtitlesOn ? "Til" : "Fra");
    var action = document.activeElement === button ?
      "← Afspilning   OK · Skift undertekster" :
      (subtitleTrack === null ? "" : "→ Undertekster   ") + "OK · Afspil/pause";
    el.playerHint.textContent = "↑ Menu   ·   CH ±   ·   " + action;
  }

  function resetSubtitles() {
    playingStream = false;
    subtitleTrack = null;
    subtitlesOn = false;
    drawSubtitleButton();
  }

  function findSubtitleTrack() {
    if (!playingStream || subtitleTrack !== null || !avplay ||
        !avplay.getTotalTrackInfo || !avplay.setSilentSubtitle) return;
    try {
      var tracks = avplay.getTotalTrackInfo() || [];
      for (var i = 0; i < tracks.length; i++) {
        if (tracks[i].type !== "TEXT") continue;
        avplay.setSilentSubtitle(true);
        subtitleTrack = tracks[i];
        drawSubtitleButton();
        return;
      }
    } catch (error) { console.warn("[AVPlay] Undertekster", describeAvPlayError(error)); }
  }

  function toggleSubtitles() {
    if (!playingStream || subtitleTrack === null) return;
    showPlayerBar();
    try {
      if (!subtitlesOn && avplay.setSelectTrack && typeof subtitleTrack.index === "number") {
        avplay.setSelectTrack("TEXT", subtitleTrack.index);
      }
      // Samsung's silent mode hides native subtitles when true.
      avplay.setSilentSubtitle(subtitlesOn);
      subtitlesOn = !subtitlesOn;
      drawSubtitleButton();
    } catch (error) {
      showToast("Kunne ikke skifte undertekster på denne kanal.");
      console.warn("[AVPlay] Undertekster", describeAvPlayError(error));
    }
  }

  function showPlayerBar() {
    if (!state.playerOpen || dialog) return;
    global.clearTimeout(barTimer);
    el.playerOverlay.classList.remove("bar-hidden");
    barTimer = global.setTimeout(function () {
      barTimer = null;
      if (document.activeElement === el.subtitleToggle) el.subtitleToggle.blur();
      el.playerOverlay.classList.add("bar-hidden");
    }, 10000);
  }

  function setPlayerStatus(message) {
    if (message !== "Live" && message !== "Indlæser…") showPlayerBar();
    el.playerStatus.textContent = message;
  }

  function clearPrepareTimer() {
    if (playerPrepareTimer !== null) global.clearTimeout(playerPrepareTimer);
    playerPrepareTimer = null;
  }

  function releasePlayer() {
    if (!avplay) return;
    try {
      var current = avplay.getState();
      if (current === "NONE") return;
      if (current === "PLAYING" || current === "PAUSED") avplay.stop();
    } catch (error) { console.warn("[AVPlay] stop", describeAvPlayError(error)); }
    try { avplay.close(); }
    catch (error) { console.warn("[AVPlay] close", describeAvPlayError(error)); }
  }

  function openPlayer(channel, source, attempt) {
    global.clearTimeout(retryTimer);
    retryTimer = null;
    var urls = sourceList(channel);
    activeSource = source == null ? Math.max(0, urls.indexOf(cacheRead("tv-source-" + channelKey(channel)))) : source;
    attempt = attempt || 0;
    var url = urls[activeSource];
    var startedAt = 0;
    var session = ++playbackSession;
    var failed = false;
    var details = [];
    function active() { return state.playerOpen && session === playbackSession; }
    function report(source, detail) {
      if (!active()) return;
      if (!failed) {
        if (startedAt && Date.now() - startedAt > 60000) attempt = 0;
        if (attempt < Math.max(2, urls.length - 1)) {
          var next = (activeSource + 1) % urls.length;
          retryTimer = global.setTimeout(function () {
            if (active()) openPlayer(channel, next, attempt + 1);
          }, attempt ? 4500 : 2000);
        }
      }
      failed = true;
      resetSubtitles();
      clearPrepareTimer();
      var entry = source + ": " + detail.replace(/https?:\/\/[^\s"]+/gi, "[stream]");
      console.error("[AVPlay]", session, channel.name, entry);
      if (details.indexOf(entry) < 0 && details.length < 5) details.push(entry);
      setPlayerStatus(details.join(" · "));
      showToast(retryTimer ? "Prøver " + (urls.length > 1 ? "næste kilde…" : "igen…") : details.join(" · "));
    }

    global.clearTimeout(autoPlayTimer);
    autoPlayTimer = null;
    clearPrepareTimer();
    state.currentChannel = channel;
    state.playerOpen = true;
    resetSubtitles();
    el.playerTitle.textContent = channel.name;
    el.playerLogo.textContent = channel.name.substring(0, 3).toUpperCase();
    el.playerOverlay.classList.remove("hidden");
    el.playerOverlay.setAttribute("aria-hidden", "false");
    setPlayerStatus(attempt ? "Genopretter forbindelsen…" : "Forbinder til stream…");

    if (global.webapis && global.webapis.avplay) {
      avplay = global.webapis.avplay;
      try {
        releasePlayer();
        console.log("[AVPlay]", session, channel.name, "open");
        avplay.open(url);
        if (avplay.setSilentSubtitle) {
          try { avplay.setSilentSubtitle(true); } catch (ignore) { /* Retry after play. */ }
        }
        if (typeof avplay.setListener === "function") {
          // Samsung recommends registering playback listeners while the
          // player is in IDLE, before prepareAsync starts.
          avplay.setListener({
            onbufferingstart: function () {
              if (active() && !failed) setPlayerStatus("Indlæser…");
            },
            onbufferingcomplete: function () {
              if (active() && !failed && playerPrepareTimer === null) {
                findSubtitleTrack();
                setPlayerStatus("Live");
              }
            },
            oncurrentplaytime: function () {},
            onstreamcompleted: function () { if (active() && !failed) report("Stream", "Forbindelsen blev afbrudt"); },
            onerror: function (eventId) {
              report("onerror", describeAvPlayError(eventId));
            },
            onerrormsg: function (eventId, errorMessage) {
              report("onerrormsg", formatAvPlayDiagnostic(eventId, errorMessage));
            },
            onevent: function (eventId, eventData) {
              if (!active() || String(eventId) !== "PLAYER_MSG_HTTP_ERROR_CODE") return;
              var http = "HTTP: " + describeAvPlayError(eventData).replace(/https?:\/\/[^\s"]+/gi, "[stream]");
              console.warn("[AVPlay]", session, http);
              if (details.indexOf(http) < 0) details.unshift(http);
              details = details.slice(0, 5);
              setPlayerStatus(details.join(" · "));
            }
          });
        }
        if (activeSource) applyQuality(avplay, url);
        else applyQuality(avplay, channel.stream);
        var viewportWidth = document.documentElement.clientWidth || 1920;
        var viewportHeight = document.documentElement.clientHeight || 1080;
        var avplayScale = 1920 / viewportWidth;
        avplay.setDisplayRect(
          0,
          0,
          Math.round(viewportWidth * avplayScale),
          Math.round(viewportHeight * avplayScale)
        );
        if (typeof avplay.setDisplayMethod === "function") {
          avplay.setDisplayMethod("PLAYER_DISPLAY_MODE_LETTER_BOX");
        }
        playerPrepareTimer = global.setTimeout(function () {
          if (!active()) return;
          report("prepareAsync", "Intet svar efter 20 sekunder");
          releasePlayer();
        }, 20000);
        console.log("[AVPlay]", session, "prepareAsync");
        avplay.prepareAsync(function () {
          if (!active() || failed) return;
          clearPrepareTimer();
          try {
            avplay.play();
            if (active() && !failed) {
              playingStream = true;
              startedAt = Date.now();
              remember(channel);
              findSubtitleTrack();
              setPlayerStatus("Live");
            }
          } catch (error) {
            report("play", describeAvPlayError(error));
          }
        }, function (error) {
          report("prepareAsync", describeAvPlayError(error));
        });
      } catch (error) {
        report("AVPlay", describeAvPlayError(error));
      }
      return;
    }

    setPlayerStatus("AVPlay er ikke tilgængelig");
    showToast("Samsung AVPlay blev ikke indlæst. Kontrollér, at appen er installeret som en selvstændig Samsung Tizen-app.");
  }

  function closePlayer() {
    if (!state.playerOpen) return;
    global.clearTimeout(retryTimer);
    retryTimer = null;
    state.playerOpen = false;
    resetSubtitles();
    global.clearTimeout(barTimer);
    barTimer = null;
    updateClock();
    ++playbackSession;
    clearPrepareTimer();
    suppressAutoUntil = new Date().getTime() + 1200;
    releasePlayer();
    avplay = null;
    el.playerOverlay.classList.add("hidden");
    el.playerOverlay.setAttribute("aria-hidden", "true");
    var channelToRestore = state.currentChannel;
    state.currentChannel = null;
    if (channelToRestore && el.categoryRail) refreshAndFocus(channelToRestore);
    soundTick();
  }

  function togglePlayback() {
    if (!state.playerOpen || !avplay) return;
    try {
      var playerState = avplay.getState();
      if (playerState === "PLAYING") {
        avplay.pause();
        setPlayerStatus("Pause");
      } else if (playerState === "PAUSED") {
        avplay.play();
        setPlayerStatus("Live");
      }
    } catch (error) {}
  }

  function scheduleAutoPlay(channel) {
    if (new Date().getTime() < suppressAutoUntil || state.playerOpen) return;
    if (autoPlayTimer) global.clearTimeout(autoPlayTimer);
    autoPlayTimer = global.setTimeout(function () {
      autoPlayTimer = null;
      if (!dialog && !heldRow && !state.playerOpen && state.playback === "auto" && document.activeElement &&
          document.activeElement.getAttribute("data-channel-name") === channel.name) {
        openPlayer(channel);
      }
    }, 500);
  }

  function openSearch() {
    state.searchOpen = true;
    el.searchWrap.classList.add("editing");
    el.searchWrap.classList.add("focused");
    el.searchFocus.classList.add("hidden");
    el.searchInput.classList.remove("hidden");
    el.searchInput.readOnly = false;
    el.searchInput.focus();
  }

  function finishSearch() {
    state.searchOpen = false;
    el.searchInput.readOnly = true;
    el.searchInput.classList.add("hidden");
    el.searchFocus.classList.remove("hidden");
    el.searchWrap.classList.remove("editing");
    el.searchWrap.classList.remove("focused");
    var query = (el.searchInput.value || "").replace(/^\s+|\s+$/g, "");
    var placeholder = el.searchFocus.querySelector(".search-placeholder");
    if (placeholder) placeholder.textContent = query ? "Søgning: " + query : "Søg efter kanaler…";
    renderGuide();
    var firstResult = el.sections.querySelector(".channel-row");
    if (firstResult) focusWithScroll(firstResult, el.channelScroll);
    else el.searchFocus.focus();
  }

  function closeSearch() {
    state.searchOpen = false;
    el.searchInput.value = "";
    el.searchInput.readOnly = true;
    el.searchInput.classList.add("hidden");
    el.searchFocus.classList.remove("hidden");
    el.searchWrap.classList.remove("editing");
    el.searchWrap.classList.remove("focused");
    var placeholder = el.searchFocus.querySelector(".search-placeholder");
    if (placeholder) placeholder.textContent = "Søg efter kanaler…";
    renderGuide();
    focusWithScroll(el.searchFocus, el.channelScroll);
  }

  function registerRemoteKeys() {
    if (!global.tizen || !global.tizen.tvinputdevice) return;
    var keys = ["MediaPlayPause", "MediaStop", "MediaFastForward", "MediaRewind", "ChannelUp", "ChannelDown"];
    for (var i = 0; i < keys.length; i++) {
      try { global.tizen.tvinputdevice.registerKey(keys[i]); } catch (error) {}
    }
  }

  function setQuality(value, showMessage) {
    if (!QUALITY_LABELS[value]) return;
    state.quality = value;
    el.qualitySelect.value = value;
    el.qualityDropdownValue.textContent = QUALITY_LABELS[value];
    var options = el.qualityDropdownMenu.querySelectorAll(".dropdown-option");
    for (var i = 0; i < options.length; i++) {
      var selected = options[i].getAttribute("data-value") === value;
      options[i].classList.toggle("selected-option", selected);
    }
    cacheWrite(QUALITY_KEY, value);
    if (showMessage) showToast("Videokvalitet gemt. Gælder næste kanalstart.");
  }

  function setPlayback(value, showMessage) {
    if (!PLAYBACK_LABELS[value]) return;
    state.playback = value;
    el.playbackSelect.value = value;
    el.playbackDropdownValue.textContent = PLAYBACK_LABELS[value];
    var options = el.playbackDropdownMenu.querySelectorAll(".dropdown-option");
    for (var i = 0; i < options.length; i++) {
      var selected = options[i].getAttribute("data-value") === value;
      options[i].classList.toggle("selected-option", selected);
    }
    cacheWrite(PLAYBACK_KEY, value);
    el.playbackSaved.textContent = value === "auto" ?
      "Kanalen starter, når den får fokus i kanaloversigten." :
      "Afspilning starter først, når du trykker OK.";
    if (showMessage) showToast("Afspilningsvalg gemt.");
  }

  function updateSoundUI() {
    el.soundToggle.setAttribute("aria-pressed", state.sounds ? "true" : "false");
    el.soundToggleLabel.textContent = state.sounds ? "Til" : "Fra";
    el.soundSaved.textContent = state.sounds ? "Lydeffekter er slået til." : "Lydeffekter er slået fra.";
  }

  function setSoundEnabled(enabled) {
    state.sounds = !!enabled;
    cacheWrite(SOUND_KEY, String(state.sounds));
    updateSoundUI();
    if (state.sounds) soundTick();
  }

  function setupDropdown(trigger, menu, onSelect) {
    trigger.addEventListener("click", function () {
      if (activeDropdown && activeDropdown.menu !== menu) closeDropdown();
      if (menu.classList.contains("open")) {
        closeDropdown();
        return;
      }
      menu.classList.add("open");
      trigger.setAttribute("aria-expanded", "true");
      activeDropdown = { trigger: trigger, menu: menu };
      var initial = menu.querySelector(".dropdown-option.selected-option") ||
        menu.querySelector(".dropdown-option");
      if (initial) initial.focus();
    });

    var options = menu.querySelectorAll(".dropdown-option");
    for (var i = 0; i < options.length; i++) {
      options[i].addEventListener("click", function () {
        var option = this;
        onSelect(option.getAttribute("data-value"));
        menu.classList.remove("open");
        trigger.setAttribute("aria-expanded", "false");
        activeDropdown = null;
        trigger.focus();
      });
    }
  }

  // Explicit directional focus is needed because Tizen 4 does not provide
  // consistent browser-style tab navigation for TV remote arrow keys.
  function moveSettingsFocus(active, direction) {
    if (activeDropdown) {
      var options = activeDropdown.menu.querySelectorAll(".dropdown-option");
      var optionIndex = -1;
      for (var o = 0; o < options.length; o++) {
        if (options[o] === active) {
          optionIndex = o;
          break;
        }
      }
      if (optionIndex === -1) return false;
      var optionNext = optionIndex + direction;
      if (optionNext >= 0 && optionNext < options.length) {
        options[optionNext].focus();
      }
      return true;
    }

    var candidates = el.settingsOverlay.querySelectorAll(
      ".settings-close, .dropdown-trigger, .sound-toggle, .sound-test-button, #epgRefresh"
    );
    var visible = [];
    for (var i = 0; i < candidates.length; i++) {
      var rect = candidates[i].getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && !candidates[i].disabled) {
        visible.push(candidates[i]);
      }
    }

    var index = -1;
    for (var j = 0; j < visible.length; j++) {
      if (visible[j] === active) {
        index = j;
        break;
      }
    }

    if (index === -1) {
      if (visible.length) {
        visible[direction > 0 ? 0 : visible.length - 1].focus();
        return true;
      }
      return false;
    }

    var next = index + direction;
    if (next < 0 || next >= visible.length) return true;
    visible[next].focus();
    return true;
  }

  function handleKey(event) {
    var code = event.keyCode || event.which || 0;
    var key = event.key || "";
    var remoteKeyByCode = {
      8: "Backspace",
      13: "Enter",
      37: "ArrowLeft",
      38: "ArrowUp",
      39: "ArrowRight",
      40: "ArrowDown",
      10009: "Escape",
      413: "MediaStop",
      10252: "MediaPlayPause"
    };
    if (remoteKeyByCode[code]) key = remoteKeyByCode[code];
    if (key === "Left") key = "ArrowLeft";
    else if (key === "Up") key = "ArrowUp";
    else if (key === "Right") key = "ArrowRight";
    else if (key === "Down") key = "ArrowDown";
    var active = document.activeElement;
    var isBack = key === "Escape" || key === "Backspace" || code === 10009;
    var isEnter = key === "Enter" || code === 13;

    if (dialog) {
      event.preventDefault();
      var pos = Math.max(0, dialog.indexOf(active));
      if (isBack) dismissMenu();
      else if (isEnter && !event.repeat) dialog[pos].click();
      else if (key === "ArrowDown" || key === "ArrowUp") {
        dialog[Math.max(0, Math.min(dialog.length-1, pos + (key === "ArrowDown" ? 1 : -1)))].focus();
      }
      return;
    }
    if (isEnter && active && active._tvChannel && !state.playerOpen && el.settingsOverlay.classList.contains("hidden")) {
      event.preventDefault();
      if (!heldRow && !event.repeat) {
        heldRow = active;
        global.clearTimeout(autoPlayTimer);
        longTimer = global.setTimeout(function () {
          if (heldRow === active && document.activeElement === active) {
            heldRow = null;
            toggleFavorite(active._tvChannel);
          }
        }, 700);
      }
      return;
    }
    if (isBack) {
      if (state.playerOpen) {
        event.preventDefault();
        closePlayer();
        return;
      }
      if (activeDropdown) {
        event.preventDefault();
        closeDropdown();
        return;
      }
      if (!el.settingsOverlay.classList.contains("hidden")) {
        event.preventDefault();
        closeSettings();
        return;
      }
      if (state.searchOpen) {
        event.preventDefault();
        closeSearch();
        return;
      }
    }

    if (state.playerOpen) {
      showPlayerBar();
      if (key === "ChannelUp" || key === "ChannelDown" || code === 427 || code === 428) {
        event.preventDefault();
        if (!event.repeat) zap(code === 427 || key === "ChannelUp" ? 1 : -1);
        return;
      }
      if (key === "MediaRewind" || key === "MediaFastForward" || code === 412 || code === 417) {
        event.preventDefault();
        seekLive(key === "MediaRewind" || code === 412 ? -30000 : 30000);
        return;
      }
      if (key === "ArrowUp" && el.options) {
        event.preventDefault();
        if (!event.repeat) playerMenu();
        return;
      }
      if (isEnter && active === el.subtitleToggle) {
        event.preventDefault();
        if (!event.repeat) toggleSubtitles();
      } else if (isEnter || key === "MediaPlayPause" || code === 10252 || key === " ") {
        event.preventDefault();
        togglePlayback();
      } else if (key.indexOf("Arrow") === 0) {
        event.preventDefault();
        findSubtitleTrack();
        if (key === "ArrowRight" && subtitleTrack !== null) el.subtitleToggle.focus();
        else if (active === el.subtitleToggle) el.subtitleToggle.blur();
        drawSubtitleButton();
      } else if (key === "MediaStop" || code === 413) {
        event.preventDefault();
        closePlayer();
      }
      return;
    }

    if (isEnter && active === el.searchFocus) {
      event.preventDefault();
      openSearch();
      return;
    }

    if (active === el.searchInput && (key === "Enter" || code === 13)) {
      event.preventDefault();
      finishSearch();
      return;
    }

    if (!el.settingsOverlay.classList.contains("hidden")) {
      if (isEnter && active && active.tagName === "BUTTON") {
        event.preventDefault();
        active.click();
        return;
      }
      if (key === "ArrowDown" || key === "ArrowUp") {
        event.preventDefault();
        moveSettingsFocus(active, key === "ArrowDown" ? 1 : -1);
        return;
      }
      if (activeDropdown && (key === "ArrowLeft" || key === "ArrowRight")) {
        event.preventDefault();
        closeDropdown();
        return;
      }
      return;
    }

    if ((key === "ArrowUp" || key === "ArrowDown") && active !== el.searchInput) {
      if (moveVerticalFocus(active, key === "ArrowDown" ? 1 : -1)) {
        event.preventDefault();
        return;
      }
    }

    if (key === "ArrowRight" && active === el.countryButton) {
      event.preventDefault();
      focusWithScroll(el.searchFocus, el.channelScroll);
      return;
    }
    if (key === "ArrowRight" && active && active.classList &&
        active.classList.contains("category-tile")) {
      var categoryId = active.getAttribute("data-category");
      var targetSection = byId("section-" + categoryId);
      if (targetSection) {
        var targetRow = targetSection.querySelector(".channel-row");
        if (targetRow) {
          event.preventDefault();
          focusWithScroll(targetRow, el.channelScroll);
        }
      }
      return;
    }

    if (key === "ArrowLeft" && active && active.classList &&
        active.classList.contains("channel-row")) {
      var parentSection = active.parentNode;
      var sectionCategory = parentSection && parentSection.getAttribute("data-section-category");
      var categoryButtons = el.categoryRail.querySelectorAll(".category-tile");
      for (var j = 0; j < categoryButtons.length; j++) {
        if (categoryButtons[j].getAttribute("data-category") === sectionCategory) {
          event.preventDefault();
          focusWithScroll(categoryButtons[j], el.categoryRail);
          break;
        }
      }
    }

    if (key === "MediaStop" || code === 413) closePlayer();
  }

  function refreshProgramRows(force) {
    var rows = channelRows;
    for (var i = 0; i < rows.length; i++) {
      var channel = rows[i]._tvChannel;
      if (!channel || !rows[i].firstChild) continue;
      if (!force && (!state.epg || !state.epg.programsByChannel[channel.epgId])) continue;
      var track = rows[i].querySelector(".program-track");
      if (track) {
        track.innerHTML = "";
        renderTimeline(track, channel);
      }
      var tag = rows[i].querySelector(".channel-tag");
      if (tag) {
        var current = state.epg && global.TVGuideEPG ?
          global.TVGuideEPG.getNowNext(state.epg, channel.epgId) : null;
        if (current && current.current) tag.textContent = "NU · " + current.current.title;
        else if (current && current.next) tag.textContent = "NÆSTE · " + current.next.title;
        else tag.textContent = channel.epgId ? "Programguide" : "Programinfo ikke tilgængelig";
      }
    }
  }

  function updateClock() {
    if (state.playerOpen) return;
    var now = new Date();
    if (guideRefresh && now.getTime() >= guideRefresh) loadEPG(false);
    el.clockTime.textContent = formatTime(now);
    el.clockDate.textContent = formatDate(now);
    var minute = now.getHours() * 60 + now.getMinutes();
    if (minute !== lastTimelineMinute) {
      lastTimelineMinute = minute;
      updateTimeHeader();
      refreshProgramRows();
    }
  }

  function init() {
    el.categoryRail = byId("categoryRail");
    el.sections = byId("channelSections");
    el.statusLine = byId("statusLine");
    el.guideMeta = byId("guideMeta");
    el.clockTime = byId("clockTime");
    el.clockDate = byId("clockDate");
    el.timeGrid = byId("timeGrid");
    el.channelScroll = byId("channelScroll");
    el.channelScroll.addEventListener("scroll", scheduleCategoryScrollUpdate);
    el.searchWrap = byId("searchWrap");
    el.searchFocus = byId("searchFocus");
    el.searchInput = byId("searchInput");
    el.emptyState = byId("emptyState");
    el.settingsOverlay = byId("settingsOverlay");
    el.settingsClose = byId("settingsClose");
    el.qualitySelect = byId("qualitySelect");
    el.qualityDropdownTrigger = byId("qualityDropdownTrigger");
    el.qualityDropdownMenu = byId("qualityDropdownMenu");
    el.qualityDropdownValue = byId("qualityDropdownValue");
    el.qualitySaved = byId("qualitySaved");
    el.playbackSelect = byId("playbackSelect");
    el.playbackDropdownTrigger = byId("playbackDropdownTrigger");
    el.playbackDropdownMenu = byId("playbackDropdownMenu");
    el.playbackDropdownValue = byId("playbackDropdownValue");
    el.playbackSaved = byId("playbackSaved");
    el.soundToggle = byId("soundToggle");
    el.soundToggleLabel = byId("soundToggleLabel");
    el.soundSaved = byId("soundSaved");
    el.soundTestButton = byId("soundTestButton");
    el.epgStatus = byId("epgStatus");
    el.epgRefresh = byId("epgRefresh");
    el.options = byId("options");
    favorites = readList("tv-favorites");
    recent = readList("tv-recent");
    var savedHome = cacheRead("tv-home-country");
    if (Object.prototype.hasOwnProperty.call(countries, savedHome)) homeCountry = savedHome;
    drawHome();
    byId("homeCountry").onclick = function () { countryMenu(true); };
    includeMusic = cacheRead("tv-music") === "true";
    var musicSwitch = byId("musicSwitch");
    function musicUI() {
      musicSwitch.setAttribute("aria-pressed", String(includeMusic));
      byId("musicLabel").textContent = includeMusic ? "Til" : "Fra";
    }
    musicUI();
    musicSwitch.onclick = function () {
      includeMusic = !includeMusic;
      cacheWrite("tv-music", String(includeMusic));
      musicUI();
      loadMusic();
      applyChannelFilters();
      loadEPG(false);
    };
    byId("appVersion").textContent = global.tvVersion || "Installeret version";
    el.playerOverlay = byId("playerOverlay");
    el.playerHint = byId("playerHint");
    el.subtitleToggle = byId("subtitleToggle");
    el.subtitleToggle.addEventListener("click", toggleSubtitles);
    el.subtitleToggle.addEventListener("focus", drawSubtitleButton);
    el.subtitleToggle.addEventListener("blur", function () {
      // Blur can run before activeElement has changed on older TVs.
      Promise.resolve().then(drawSubtitleButton);
    });
    el.playerTitle = byId("playerTitle");
    el.playerLogo = byId("playerLogo");
    el.playerStatus = byId("playerStatus");
    el.toast = byId("toast");
    el.uiSound = byId("uiSound");
    if (el.uiSound) {
      el.uiSound.volume = 0.30;
      el.uiSound.load();
      prepareClick();
    }

    el.settingsOverlay.addEventListener("focusin", function (event) {
      if (event.target.tagName === "BUTTON") soundTick();
    });
    el.searchFocus.addEventListener("focus", function () {
      el.searchWrap.classList.add("focused");
      soundTick();
    });
    el.searchFocus.addEventListener("blur", function () {
      if (!state.searchOpen) el.searchWrap.classList.remove("focused");
    });
    el.searchInput.addEventListener("focus", function () {
      el.searchWrap.classList.add("focused");
    });
    el.searchInput.addEventListener("blur", function () {
      if (!state.searchOpen) el.searchWrap.classList.remove("focused");
    });

    setZoom(cacheRead(ZOOM_KEY));
    setupDropdown(byId("zoomTrigger"), byId("zoomMenu"), function (value) {
      setZoom(value);
      cacheWrite(ZOOM_KEY, value);
      showToast("Zoom gemt: " + value + " %");
    });

    var savedQuality = cacheRead(QUALITY_KEY) || "highest";
    if (savedQuality === "HIGHEST") savedQuality = "highest";
    if (savedQuality === "AVERAGE") savedQuality = "auto";
    if (savedQuality === "LOWEST") savedQuality = "360";
    if (!QUALITY_LABELS[savedQuality]) savedQuality = "highest";
    var savedPlayback = cacheRead(PLAYBACK_KEY) || "ok";
    if (!PLAYBACK_LABELS[savedPlayback]) savedPlayback = "ok";
    state.sounds = cacheRead(SOUND_KEY) !== "false";

    setQuality(savedQuality, false);
    setPlayback(savedPlayback, false);
    updateSoundUI();

    el.searchFocus.addEventListener("click", openSearch);
    el.searchInput.addEventListener("input", renderGuide);
    el.searchInput.addEventListener("change", function () {
      if (state.searchOpen) finishSearch();
    });
    el.searchInput.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeSearch();
      }
    });

    el.settingsClose.addEventListener("click", closeSettings);
    el.qualityDropdownTrigger.addEventListener("click", function () {});
    el.playbackDropdownTrigger.addEventListener("click", function () {});
    setupDropdown(el.qualityDropdownTrigger, el.qualityDropdownMenu, function (value) {
      setQuality(value, true);
    });
    setupDropdown(el.playbackDropdownTrigger, el.playbackDropdownMenu, function (value) {
      setPlayback(value, true);
    });

    var geoToggle = byId("geoToggle");
    function updateGeoToggle() {
      geoToggle.setAttribute("aria-pressed", String(hideGeo));
      byId("geoLabel").textContent = hideGeo ? "Til" : "Fra";
    }
    hideGeo = cacheRead(GEO_KEY) === "true";
    updateGeoToggle();
    geoToggle.addEventListener("click", function () {
      hideGeo = !hideGeo;
      cacheWrite(GEO_KEY, String(hideGeo));
      updateGeoToggle();
      applyChannelFilters();
      soundTick();
    });

    el.soundToggle.addEventListener("click", function () {
      setSoundEnabled(!state.sounds);
    });
    el.soundTestButton.addEventListener("click", function () {
      soundTick();
      showToast(state.sounds ? "Kliklyd afspillet." : "Slå lydeffekter til for at afprøve lyden.");
    });
    el.epgRefresh.addEventListener("click", function () {
      loadEPG(true);
    });

    document.addEventListener("keydown", handleKey);
    global.addEventListener("blur", function () {
      global.clearTimeout(longTimer);
      heldRow = null;
    });
    document.addEventListener("keyup", function (event) {
      if (event.key !== "Enter" && event.keyCode !== 13) return;
      global.clearTimeout(longTimer);
      var row = heldRow;
      heldRow = null;
      if (row && document.activeElement === row && !state.playerOpen && !dialog) {
        event.preventDefault();
        openPlayer(row._tvChannel);
      }
    });
    registerRemoteKeys();
    fetchText(exportURL + "countries.json").then(function (raw) {
      availableCountries = JSON.parse(raw);
    }).catch(function () {});
    updateClock();
    global.setInterval(updateClock, 15000);

    var savedCountry = cacheRead("tv-country");
    chooseCountry(Object.prototype.hasOwnProperty.call(countries, savedCountry) ? savedCountry : "dk", true);
    global.tvStarted = true;
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
}(window));
