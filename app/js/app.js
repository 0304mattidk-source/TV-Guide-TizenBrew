(function (global) {
  "use strict";

  var CHANNEL_REPO = "https://raw.githubusercontent.com/0304mattidk-source/kanal-liste-iptv/main/";
  var CHANNEL_CACHE_KEY = "tv-guide-channels-cache-v1";
  var EPG_CACHE_KEY = "tv-guide-epg-cache-v1";
  var QUALITY_KEY = "tv-guide-quality-v1";
  var SOUND_KEY = "tv-guide-sounds-v1";
  var CATEGORY_ICONS = {
    "danske-kanaler":"🇩🇰","nyheder":"◉","sport":"◌","underholdning":"✦",
    "reality":"◇","crime-and-cops":"⌕","film":"▣","dokumentar":"◫",
    "serier":"▤","komedie":"☺","boern":"✧","livsstil":"⌂",
    "kultur":"✺","politik":"▥","religion":"✦","motor":"◈","internationale":"◎"
  };

  var state = {
    categories: [],
    epg: null,
    quality: "HIGHEST",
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

  function byId(id) { return document.getElementById(id); }

  function cacheRead(key) {
    try { return global.localStorage.getItem(key); } catch (error) { return null; }
  }

  function cacheWrite(key, value) {
    try { global.localStorage.setItem(key, value); } catch (error) {}
  }

  function showToast(message) {
    el.toast.textContent = message;
    el.toast.classList.remove("hidden");
    if (toastTimer) global.clearTimeout(toastTimer);
    toastTimer = global.setTimeout(function () { el.toast.classList.add("hidden"); }, 2600);
  }

  function soundTick() {
    if (!state.sounds) return;
    try {
      var AudioContextClass = global.AudioContext || global.webkitAudioContext;
      if (!AudioContextClass) return;
      var context = new AudioContextClass();
      var oscillator = context.createOscillator();
      var gain = context.createGain();
      oscillator.frequency.value = 620;
      gain.gain.value = 0.025;
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.035);
      oscillator.onended = function () { context.close(); };
    } catch (error) {}
  }

  function fetchText(url) {
    return global.fetch(url, { cache: "no-store" }).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status + " for " + url);
      return response.text();
    });
  }

  function parseChannelList(text, category) {
    var channels = [];
    var lines = text.split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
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
        logo: logo,
        epgId: epgId,
        categoryId: category.id,
        categoryName: category.name
      });
    }
    return channels;
  }

  function loadChannels() {
    var cached = cacheRead(CHANNEL_CACHE_KEY);
    if (cached) {
      try {
        var saved = JSON.parse(cached);
        if (saved && saved.categories && saved.categories.length) {
          state.categories = saved.categories;
          state.allChannels = saved.allChannels || [];
          renderGuide();
        }
      } catch (error) {}
    }

    return fetchText(CHANNEL_REPO + "categories.json").then(function (raw) {
      var categories = JSON.parse(raw);
      if (!Array.isArray(categories) || !categories.length) throw new Error("Kategorilisten er tom.");
      var jobs = [];
      categories.forEach(function (category) {
        jobs.push(fetchText(CHANNEL_REPO + category.path).then(function (text) {
          category.channels = parseChannelList(text, category);
          return category;
        }));
      });
      return Promise.all(jobs);
    }).then(function (categories) {
      state.categories = categories;
      state.allChannels = [];
      categories.forEach(function (category) {
        category.channels.forEach(function (channel) {
          state.allChannels.push(channel);
        });
      });
      cacheWrite(CHANNEL_CACHE_KEY, JSON.stringify({
        savedAt: Date.now(),
        categories: categories,
        allChannels: state.allChannels
      }));
      renderGuide();
      return categories;
    }).catch(function (error) {
      if (state.categories.length) {
        showToast("Kanallisten kunne ikke opdateres. Viser gemte data.");
        return state.categories;
      }
      throw error;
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

  function renderTimeline(container, channel) {
    var now = new Date();
    var startWindow = now.getTime() - 30 * 60 * 1000;
    var endWindow = now.getTime() + 90 * 60 * 1000;
    var totalWindow = endWindow - startWindow;
    var programs = state.epg && global.TVGuideEPG ?
      global.TVGuideEPG.getPrograms(state.epg, channel.epgId) : [];
    var shown = [];
    for (var i = 0; i < programs.length; i++) {
      var start = Date.parse(programs[i].start);
      var stop = Date.parse(programs[i].stop);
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
      block.className = "program" + (entry.start <= now.getTime() && entry.stop > now.getTime() ? " current" : "");
      block.style.flexGrow = String(duration / totalWindow * 100);
      block.style.flexBasis = "0";
      var time = document.createElement("time");
      time.textContent = formatTime(new Date(clippedStart));
      var title = document.createElement("strong");
      title.textContent = entry.item.title || "Program";
      block.appendChild(time);
      block.appendChild(title);
      if (entry.item.subtitle) {
        var subtitle = document.createElement("small");
        subtitle.textContent = entry.item.subtitle;
        block.appendChild(subtitle);
      }
      container.appendChild(block);
    });

    var marker = document.createElement("div");
    marker.className = "now-marker";
    marker.style.left = "25%";
    var label = document.createElement("span");
    label.className = "now-label";
    label.textContent = "NU";
    marker.appendChild(label);
    container.appendChild(marker);
  }

  function createChannelRow(channel) {
    var button = document.createElement("button");
    button.type = "button";
    button.className = "channel-row focusable";
    button.setAttribute("data-channel-name", channel.name);
    button.setAttribute("aria-label", "Afspil " + channel.name);

    var logo = document.createElement("span");
    logo.className = "channel-logo";
    if (channel.logo) {
      var image = document.createElement("img");
      image.src = channel.logo;
      image.alt = "";
      image.onerror = function () {
        logo.innerHTML = "";
        var fallback = document.createElement("span");
        fallback.className = "logo-fallback";
        fallback.textContent = channel.name.substring(0, 2).toUpperCase();
        logo.appendChild(fallback);
      };
      logo.appendChild(image);
    } else {
      var fallbackLogo = document.createElement("span");
      fallbackLogo.className = "logo-fallback";
      fallbackLogo.textContent = channel.name.substring(0, 2).toUpperCase();
      logo.appendChild(fallbackLogo);
    }

    var info = document.createElement("span");
    info.className = "channel-info";
    var name = document.createElement("span");
    name.className = "channel-name";
    name.textContent = channel.name;
    var current = state.epg && global.TVGuideEPG ?
      global.TVGuideEPG.getNowNext(state.epg, channel.epgId) : null;
    var sub = document.createElement("span");
    sub.className = "channel-sub";
    if (current && current.current) {
      sub.textContent = "NU · " + current.current.title;
    } else if (current && current.next) {
      sub.textContent = "NÆSTE · " + current.next.title;
    } else {
      sub.textContent = channel.epgId ? "Programguide" : "Ingen EPG-ID";
    }
    info.appendChild(name);
    info.appendChild(sub);

    var timeline = document.createElement("span");
    timeline.className = "timeline";
    renderTimeline(timeline, channel);

    button.appendChild(logo);
    button.appendChild(info);
    button.appendChild(timeline);
    button.addEventListener("click", function () {
      soundTick();
      openPlayer(channel);
    });
    return button;
  }

  function updateNavSelection(categoryId) {
    state.selectedCategory = categoryId;
    var buttons = el.categoryRail.querySelectorAll(".category-tile");
    for (var i = 0; i < buttons.length; i++) {
      var selected = buttons[i].getAttribute("data-category") === categoryId;
      if (selected) buttons[i].classList.add("selected");
      else buttons[i].classList.remove("selected");
    }
  }

  function renderGuide() {
    el.categoryRail.innerHTML = "";
    el.sections.innerHTML = "";
    var query = el.searchInput.value.toLowerCase().replace(/^\s+|\s+$/g, "");
    var visibleCount = 0;

    state.categories.forEach(function (category) {
      var count = category.channels ? category.channels.length : 0;
      var navButton = document.createElement("button");
      navButton.type = "button";
      navButton.className = "category-tile focusable" + (state.selectedCategory === category.id ? " selected" : "");
      navButton.setAttribute("data-category", category.id);
      var icon = document.createElement("span");
      icon.className = "category-icon";
      icon.textContent = CATEGORY_ICONS[category.id] || "◦";
      var labels = document.createElement("span");
      var strong = document.createElement("strong");
      strong.textContent = category.name;
      var small = document.createElement("small");
      small.textContent = count + (count === 1 ? " kanal" : " kanaler");
      labels.appendChild(strong);
      labels.appendChild(small);
      navButton.appendChild(icon);
      navButton.appendChild(labels);
      navButton.addEventListener("click", function () {
        soundTick();
        updateNavSelection(category.id);
        var target = byId("section-" + category.id);
        if (target) target.scrollIntoView();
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
      heading.className = "section-heading";
      var title = document.createElement("h2");
      title.textContent = category.name;
      var countLabel = document.createElement("span");
      countLabel.textContent = filtered.length + (filtered.length === 1 ? " kanal" : " kanaler");
      heading.appendChild(title);
      heading.appendChild(countLabel);
      section.appendChild(heading);
      filtered.forEach(function (channel) {
        section.appendChild(createChannelRow(channel));
      });
      el.sections.appendChild(section);
    });

    // Keep Settings inside the same scrollable category rail, after all categories.
    el.categoryRail.appendChild(el.settingsButton);

    el.emptyState.classList.toggle("hidden", visibleCount > 0);
    if (!state.selectedCategory && state.categories.length) updateNavSelection(state.categories[0].id);
    var total = state.allChannels.length;
    el.statusLine.textContent = total + " kanalplaceringer · " +
      (state.epg ? ((state.epg.channels || []).length + " med programdata") : "EPG indlæses");
  }

  function focusFirstChannel(categoryId) {
    var section = byId("section-" + categoryId);
    if (!section) return;
    var row = section.querySelector(".channel-row");
    if (row) row.focus();
  }

  function moveVerticalFocus(active, direction) {
    if (!active) return false;

    if (active.classList && (active.classList.contains("category-tile") || active === el.settingsButton)) {
      var railItems = el.categoryRail.querySelectorAll(".category-tile, .settings-tile");
      var railIndex = -1;
      for (var r = 0; r < railItems.length; r++) {
        if (railItems[r] === active) { railIndex = r; break; }
      }
      var railNext = railIndex + direction;
      if (railNext >= 0 && railNext < railItems.length) {
        railItems[railNext].focus();
        railItems[railNext].scrollIntoView();
        return true;
      }
      return false;
    }

    if (active === el.searchFocus && direction > 0) {
      var firstRow = el.sections.querySelector(".channel-row");
      if (firstRow) {
        firstRow.focus();
        firstRow.scrollIntoView();
        return true;
      }
      return false;
    }

    if (active && active.classList && active.classList.contains("channel-row")) {
      var rows = el.sections.querySelectorAll(".channel-row");
      var rowIndex = -1;
      for (var i = 0; i < rows.length; i++) {
        if (rows[i] === active) { rowIndex = i; break; }
      }
      var nextIndex = rowIndex + direction;
      if (nextIndex >= 0 && nextIndex < rows.length) {
        rows[nextIndex].focus();
        rows[nextIndex].scrollIntoView();
        return true;
      }
      if (direction < 0 && rowIndex === 0) {
        el.searchFocus.focus();
        return true;
      }
      return false;
    }

    return false;
  }

  function loadEPG(force) {
    if (!global.TVGuideEPG) {
      el.epgStatus.textContent = "EPG-modulet kunne ikke indlæses";
      return Promise.resolve(null);
    }
    if (force) {
      try { global.localStorage.removeItem(EPG_CACHE_KEY); } catch (error) {}
    }
    el.epgStatus.textContent = "Henter programdata…";
    return global.TVGuideEPG.load({ cacheTtlMs: 6 * 60 * 60 * 1000 }).then(function (data) {
      state.epg = data;
      var count = (data.channels || []).length;
      el.epgStatus.textContent = count + " kanaler med programdata · " + formatTime(data.updatedAt);
      renderGuide();
      return data;
    }).catch(function (error) {
      el.epgStatus.textContent = "Programdata kan ikke hentes lige nu";
      showToast("EPG kunne ikke hentes. Prøv igen senere.");
      return null;
    });
  }

  function openSettings() {
    el.settingsOverlay.classList.remove("hidden");
    el.settingsButton.blur();
    el.settingsClose.focus();
  }

  function closeSettings() {
    el.settingsOverlay.classList.add("hidden");
    el.settingsButton.focus();
  }

  function applyQuality(player) {
    if (!player || typeof player.setStreamingProperty !== "function") return;
    try {
      player.setStreamingProperty("ADAPTIVE_INFO", "STARTBITRATE=" + state.quality);
    } catch (error) {}
  }

  function setPlayerStatus(message) {
    el.playerStatus.textContent = message;
  }

  function openPlayer(channel) {
    state.currentChannel = channel;
    state.playerOpen = true;
    el.playerTitle.textContent = channel.name;
    el.playerOverlay.classList.remove("hidden");
    setPlayerStatus("Forbinder til stream…");
    soundTick();

    if (global.webapis && global.webapis.avplay) {
      avplay = global.webapis.avplay;
      try {
        try {
          var oldState = avplay.getState();
          if (oldState && oldState !== "NONE") {
            if (oldState === "PLAYING" || oldState === "PAUSED") avplay.stop();
            avplay.close();
          }
        } catch (ignore) {}
        avplay.open(channel.stream);
        if (typeof avplay.setListener === "function") {
          avplay.setListener({
            onbufferingstart: function () { setPlayerStatus("Indlæser…"); },
            onbufferingcomplete: function () { setPlayerStatus("Live"); },
            oncurrentplaytime: function () {},
            onstreamcompleted: function () { closePlayer(); },
            onerror: function (error) {
              setPlayerStatus("Afspilningsfejl");
              showToast("Streamen kunne ikke afspilles på TV'et.");
            }
          });
        }
        applyQuality(avplay);
        // AVPlay coordinates always use a 1920x1080 base, regardless of
        // the Web App viewport size. Convert the full-screen CSS viewport.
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
        avplay.prepareAsync(function () {
          try {
            avplay.play();
            setPlayerStatus("Live");
          } catch (playError) {
            setPlayerStatus("Kunne ikke starte streamen");
            showToast("TV'et kunne ikke starte denne stream.");
          }
        }, function () {
          setPlayerStatus("Streamen kunne ikke indlæses");
          showToast("Streamen svarede ikke eller er ikke understøttet af TV'et.");
        });
      } catch (error) {
        setPlayerStatus("AVPlay-fejl");
        showToast("Samsung AVPlay kunne ikke åbne denne stream.");
      }
      return;
    }

    setPlayerStatus("AVPlay er ikke tilgængelig");
    showToast("Samsung AVPlay blev ikke indlæst. Kontrollér, at appen er installeret som en selvstændig Samsung Tizen-app.");
  }

  function closePlayer() {
    if (!state.playerOpen) return;
    state.playerOpen = false;
    try {
      if (avplay) {
        var playerState = avplay.getState();
        if (playerState === "PLAYING" || playerState === "PAUSED") avplay.stop();
        avplay.close();
      }
    } catch (error) {}
    avplay = null;
    el.playerOverlay.classList.add("hidden");
    if (state.currentChannel) {
      var rows = el.sections.querySelectorAll(".channel-row");
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].getAttribute("data-channel-name") === state.currentChannel.name) {
          rows[i].focus();
          break;
        }
      }
    }
    state.currentChannel = null;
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

  function openSearch() {
    state.searchOpen = true;
    el.searchFocus.classList.add("hidden");
    el.searchInput.classList.remove("hidden");
    el.searchInput.focus();
  }

  function closeSearch() {
    state.searchOpen = false;
    el.searchInput.value = "";
    el.searchInput.classList.add("hidden");
    el.searchFocus.classList.remove("hidden");
    renderGuide();
    el.searchFocus.focus();
  }

  function registerRemoteKeys() {
    if (!global.tizen || !global.tizen.tvinputdevice) return;
    var keys = ["MediaPlayPause", "MediaStop", "MediaFastForward", "MediaRewind", "ChannelUp", "ChannelDown"];
    for (var i = 0; i < keys.length; i++) {
      try { global.tizen.tvinputdevice.registerKey(keys[i]); } catch (error) {}
    }
  }

  function handleKey(event) {
    var key = event.key || "";
    var code = event.keyCode || event.which;
    var active = document.activeElement;
    var isBack = key === "Escape" || key === "Backspace" || code === 10009;
    var isEnter = key === "Enter" || code === 13;

    if (isBack) {
      if (state.playerOpen) {
        event.preventDefault();
        closePlayer();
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
      if (key === "MediaPlayPause" || code === 10252 || key === " ") {
        event.preventDefault();
        togglePlayback();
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

    if ((key === "ArrowUp" || key === "ArrowDown") &&
        el.settingsOverlay.classList.contains("hidden") &&
        active !== el.searchInput) {
      if (moveVerticalFocus(active, key === "ArrowDown" ? 1 : -1)) {
        event.preventDefault();
        return;
      }
    }

    if (key === "ArrowRight" && active && active.classList &&
        active.classList.contains("category-tile")) {
      var categoryId = active.getAttribute("data-category");
      var targetSection = byId("section-" + categoryId);
      if (targetSection) {
        var targetRow = targetSection.querySelector(".channel-row");
        if (targetRow) {
          event.preventDefault();
          targetRow.focus();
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
          categoryButtons[j].focus();
          break;
        }
      }
    }

    if (key === "MediaStop" || code === 413) {
      closePlayer();
    }
  }

  function updateClock() {
    var now = new Date();
    el.clock.textContent = formatTime(now);
  }

  function init() {
    el.categoryRail = byId("categoryRail");
    el.sections = byId("channelSections");
    el.statusLine = byId("statusLine");
    el.clock = byId("clock");
    el.searchFocus = byId("searchFocus");
    el.searchInput = byId("searchInput");
    el.emptyState = byId("emptyState");
    el.settingsButton = byId("settingsButton");
    el.settingsOverlay = byId("settingsOverlay");
    el.settingsClose = byId("settingsClose");
    el.qualitySelect = byId("qualitySelect");
    el.soundToggle = byId("soundToggle");
    el.epgStatus = byId("epgStatus");
    el.epgRefresh = byId("epgRefresh");
    el.playerOverlay = byId("playerOverlay");
    el.playerTitle = byId("playerTitle");
    el.playerStatus = byId("playerStatus");
    el.toast = byId("toast");

    state.quality = cacheRead(QUALITY_KEY) || "HIGHEST";
    state.sounds = cacheRead(SOUND_KEY) !== "false";
    el.qualitySelect.value = state.quality;
    el.soundToggle.checked = state.sounds;

    el.searchFocus.addEventListener("click", openSearch);
    el.searchInput.addEventListener("input", renderGuide);
    el.searchInput.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeSearch();
      }
    });
    el.settingsButton.addEventListener("click", function () { soundTick(); openSettings(); });
    el.settingsClose.addEventListener("click", closeSettings);
    el.qualitySelect.addEventListener("change", function () {
      state.quality = el.qualitySelect.value;
      cacheWrite(QUALITY_KEY, state.quality);
      showToast("Billedkvalitet gemt. Gælder næste kanalstart.");
    });
    el.soundToggle.addEventListener("change", function () {
      state.sounds = !!el.soundToggle.checked;
      cacheWrite(SOUND_KEY, String(state.sounds));
      soundTick();
    });
    el.epgRefresh.addEventListener("click", function () {
      loadEPG(true);
    });

    document.addEventListener("keydown", handleKey);
    registerRemoteKeys();
    updateClock();
    global.setInterval(updateClock, 15000);

    loadChannels().then(function () {
      el.statusLine.textContent = state.allChannels.length + " kanalplaceringer · opdateret fra GitHub";
      if (state.categories.length) updateNavSelection(state.categories[0].id);
    }).catch(function () {
      el.statusLine.textContent = "Kanallisten kunne ikke hentes";
      showToast("Kanallisten fra GitHub kunne ikke indlæses.");
    });

    loadEPG(false);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
}(window));
