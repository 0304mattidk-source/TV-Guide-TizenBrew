// Fixed bootstrap. Only the HTTPS release feed of this repository is trusted.
// Run the packaged app if the feed, Web Crypto or blob scripts are unavailable.
(function () {
  "use strict";
  var installed = Number("BUILD_NUMBER") || 0;
  var root = "https://raw.githubusercontent.com/0304mattidk-source/TV-Guide-TizenBrew/tv-updates/";
  var committed = false;
  function script(src, done, failed) {
    var node = document.createElement("script");
    node.src = src;
    node.onload = done;
    node.onerror = failed;
    document.head.appendChild(node);
  }
  function local() {
    if (committed) return;
    committed = true;
    window.tvVersion = "Installeret version" + (installed ? " · " + installed : "");
    script("js/epg.js", function () { script("js/app.js"); });
  }
  function rollback() {
    // A cold reload also removes any listeners installed by a partial boot.
    location.replace(location.href.split("#")[0]+"#local");
    location.reload();
  }
  function mount(pack, version) {
    if (committed) return;
    if (!pack.markup || !pack.css || !pack.js) throw Error("Incomplete bundle");
    var url = URL.createObjectURL(new Blob([pack.js], {type:"text/javascript"}));
    committed = true;
    try {
      document.body.innerHTML = pack.markup;
      var style = document.createElement("style");
      style.textContent = pack.css;
      document.head.appendChild(style);
      document.querySelector('link[rel="stylesheet"]').disabled = true;
      window.tvVersion = "Automatisk opdateret · " + version;
      var guard = setTimeout(rollback, 5000);
      script(url, function () {
        clearTimeout(guard);
        URL.revokeObjectURL(url);
        if (!window.tvStarted) rollback();
      }, rollback);
    } catch (error) { rollback(); }
  }
  function request(file) {
    return fetch(root + file, {cache:"no-store", credentials:"omit", redirect:"error"}).then(function (res) {
      if (!res.ok) throw Error("Update unavailable");
      return res;
    });
  }
  function check() {
    if (location.hash === "#local" || !window.crypto || !window.crypto.subtle ||
        !window.TextDecoder || !window.fetch) return local();
    setTimeout(local, 4500);
    request("latest.json").then(function (res) { return res.json(); }).then(function (meta) {
      if (committed || meta.format !== 1 || !Number.isSafeInteger(meta.build) ||
          meta.build <= installed || !/^[0-9a-f]{64}$/.test(meta.sha256)) return local();
      return request(meta.sha256+".json").then(function (res) { return res.arrayBuffer(); }).then(function (bytes) {
        if (bytes.byteLength > 1048576) throw Error("Bundle too big");
        return window.crypto.subtle.digest("SHA-256", bytes).then(function (hash) {
          var hex = Array.prototype.map.call(new Uint8Array(hash), function (b) {
            return ("0" + b.toString(16)).slice(-2);
          }).join("");
          if (hex !== meta.sha256) throw Error("Integrity mismatch");
          mount(JSON.parse(new TextDecoder().decode(bytes)), meta.build);
        });
      });
    }).catch(local);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", check);
  else check();
}());
