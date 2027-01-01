/* Couch Browser - a TizenBrew module.
 * TizenBrew evaluates this file in every page and iframe the TV opens.
 * Must stay compatible with Chromium 76 (no ?. ?? replaceAll, no flex gap). */
(function () {
  'use strict';

  /* ---------- EDIT ME: tiles shown on the home screen ---------- */
  var SITES = [
    { name: 'Internet Archive', url: 'https://archive.org/details/movies' },
    { name: 'Plex', url: 'https://watch.plex.tv' },
    { name: 'Pluto TV', url: 'https://pluto.tv' }
  ];
  /* ---------- EDIT ME: extra ad domains to block ---------- */
  var AD_HOSTS = ('doubleclick.net googlesyndication.com googleadservices.com adservice.google.com ' +
    'amazon-adsystem.com adnxs.com adsrvr.org rubiconproject.com pubmatic.com openx.net criteo.com criteo.net ' +
    'taboola.com outbrain.com mgid.com revcontent.com media.net smartadserver.com casalemedia.com ' +
    'popads.net popcash.net popunder.net propellerads.com propu.sh adsterra.com adsterratech.com ' +
    'exoclick.com exosrv.com exdynsrv.com juicyads.com trafficjunky.net trafficstars.com hilltopads.net ' +
    'hilltopads.com clickadu.com clickadilla.com adcash.com monetag.com onclickads.net onclkds.com ' +
    'highperformanceformat.com profitableratecpm.com effectivegatecpm.com a-ads.com ero-advertising.com ' +
    'bidvertiser.com yllix.com admaven.com ad-maven.com richads.com evadav.com zeropark.com').split(' ');

  if (window.__couch === document) return;
  window.__couch = document;

  var HOME = 'http://127.0.0.1:8081/couch';
  var TAG = '__couch1';
  var isTop = window === window.top;
  var isHome = isTop && location.href.split(/[?#]/)[0] === HOME;
  var blocking = true;
  var realReplace = function (u) { location.replace(u); };

  /* ================= helpers ================= */
  function siteOf(host) {
    host = String(host || '').toLowerCase();
    if (/^[\d.]+$/.test(host)) return host;
    var p = host.split('.');
    var n = p.length > 2 && p[p.length - 1].length === 2 && /^(co|com|net|org|gov|ac|edu)$/.test(p[p.length - 2]) ? 3 : 2;
    return p.slice(-n).join('.');
  }
  function parse(u) { try { return new URL(u, document.baseURI); } catch (e) { return null; } }
  function isWeb(u) { return !!u && /^https?:$/.test(u.protocol); }
  var AD_MAP = {};
  AD_HOSTS.forEach(function (d) { AD_MAP[d] = 1; });
  function isAd(u) { // runs for every script and request, so no URL parsing
    if (!blocking || !u) return false;
    var m = /^(?:https?:)?\/\/([^\/:?#]+)/i.exec(u);
    for (var h = m && m[1].toLowerCase(); h; h = h.slice(h.indexOf('.') + 1)) {
      if (AD_MAP[h] === 1) return true;
      if (h.indexOf('.') === -1) return false;
    }
    return false;
  }
  function onRoot(fn) {
    if (document.documentElement) return fn();
    new MutationObserver(function (_, o) {
      if (document.documentElement) { o.disconnect(); fn(); }
    }).observe(document, { childList: true });
  }
  function onBody(fn) {
    if (document.readyState !== 'loading') fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }
  function post(win, msg) { msg[TAG] = 1; try { win.postMessage(msg, '*'); } catch (e) {} }
  function frames() { return [].slice.call(document.querySelectorAll('iframe')); }
  function toFrames(msg) { frames().forEach(function (f) { if (f.contentWindow) post(f.contentWindow, msg); }); }
  function notify(text) { if (isTop) toast(text); else post(window.top, { t: 'toast', text: text }); }

  /* ================= session (survives page changes in window.name) ================= */
  var S = null;
  function saveSession() { if (isTop && S) window.name = TAG + JSON.stringify(S); }
  function loadSession() {
    try {
      if (window.name.indexOf(TAG) === 0) {
        var s = JSON.parse(window.name.slice(TAG.length));
        if (s && typeof s.url === 'string' && Array.isArray(s.hosts)) return s;
      }
    } catch (e) {}
    return null;
  }
  function allowed(host) { return S.hosts.indexOf(siteOf(host)) !== -1; }

  /* ================= popup + ad blocking (every frame) ================= */
  function sameSite(u) { return isWeb(u) && siteOf(u.hostname) === siteOf(location.hostname); }

  var realOpen = window.open;
  window.open = function (url) {
    if (!blocking) return realOpen.apply(window, arguments);
    var u = url ? parse(url) : null;
    if (isTop && u && sameSite(u)) { location.href = u.href; return window; }
    notify('Blocked popup' + (isWeb(u) ? ': ' + u.hostname : ''));
    // A harmless stand-in, so the page carries on as if the popup opened.
    return { closed: false, opener: null, location: {}, document: { write: function () {}, close: function () {} },
      focus: function () {}, blur: function () {}, postMessage: function () {}, close: function () { this.closed = true; } };
  };

  // Links that would open another window, which the TV cannot show.
  function guardLink(a, e) {
    var u = parse(a.href);
    var target = (a.getAttribute('target') || '').toLowerCase();
    if (!blocking || !isWeb(u) || !target || target === '_self') return;
    if (isAd(u.href) || (!isTop && !sameSite(u))) {
      e.preventDefault(); e.stopImmediatePropagation();
      notify('Blocked link: ' + u.hostname);
    } else if (target !== '_top' && target !== '_parent') {
      e.preventDefault();
      location.href = u.href; // another site still has to pass the redirect guard
    }
  }
  window.addEventListener('click', function (e) {
    var path = e.composedPath();
    for (var i = 0; i < path.length; i++) if (path[i].tagName === 'A' && path[i].href) return guardLink(path[i], e);
  }, true);
  var anchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.isConnected || !blocking || !this.target || this.target === '_self') return anchorClick.call(this);
    var u = parse(this.href); // detached <a target=_blank>.click() is a popup trick
    if (isTop && sameSite(u)) location.href = u.href;
    else notify('Blocked popup');
  };

  var realFetch = window.fetch;
  if (realFetch) window.fetch = function (r) {
    var u = typeof r === 'string' ? r : (r && (r.url || r.href));
    return isAd(u) ? Promise.reject(new TypeError('Failed to fetch')) : realFetch.apply(window, arguments);
  };
  var xhrOpen = XMLHttpRequest.prototype.open, xhrSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__ad = isAd(String(u)); return xhrOpen.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    var x = this;
    if (x.__ad) { setTimeout(function () { x.dispatchEvent(new Event('error')); }); return; }
    return xhrSend.apply(x, arguments);
  };
  [HTMLScriptElement, HTMLIFrameElement].forEach(function (C) {
    var d = Object.getOwnPropertyDescriptor(C.prototype, 'src');
    Object.defineProperty(C.prototype, 'src', { configurable: true, enumerable: true, get: d.get,
      set: function (v) {
        if (isAd(String(v))) { var el = this; setTimeout(function () { el.dispatchEvent(new Event('error')); }); return; }
        d.set.call(this, v);
      } });
  });
  function dropAds(nodes) {
    for (var i = nodes.length - 1; i >= 0; i--) if (isAd(nodes[i].src)) nodes[i].remove();
  }
  new MutationObserver(function (list) {
    if (!blocking) return;
    for (var i = 0; i < list.length; i++) {
      var added = list[i].addedNodes;
      for (var j = 0; j < added.length; j++) {
        var n = added[j];
        if (n.nodeType !== 1) continue;
        if (n.tagName === 'IFRAME' || n.tagName === 'SCRIPT') { if (isAd(n.src)) n.remove(); }
        else if (n.firstElementChild) { dropAds(n.getElementsByTagName('iframe')); dropAds(n.getElementsByTagName('script')); }
      }
    }
  }).observe(document, { childList: true, subtree: true });

  /* ================= fill the screen (replaces real fullscreen) ================= */
  // Real fullscreen needs a genuine mouse click, which a remote cannot give.
  var filled = null, fsEl = null;
  var PAGE_CSS =
    '.__couch_fill{position:fixed!important;top:0!important;left:0!important;width:100vw!important;height:100vh!important;' +
    'max-width:none!important;max-height:none!important;min-width:0!important;min-height:0!important;margin:0!important;padding:0!important;' +
    'border:0!important;transform:none!important;z-index:2147483646!important;background:#000!important}' +
    'video.__couch_fill{object-fit:contain!important}' +
    '.__couch_up{transform:none!important;filter:none!important;perspective:none!important;contain:none!important;' +
    'will-change:auto!important;clip-path:none!important;z-index:2147483646!important;overflow:visible!important;opacity:1!important}' +
    '*{backdrop-filter:none!important;text-shadow:none!important}' + // costly on TV graphics
    'ins.adsbygoogle,[id^="google_ads_"],[id^="div-gpt-ad"]{display:none!important}';
  function addCss(root, css) {
    try {
      var sh = new CSSStyleSheet(); sh.replaceSync(css); // not subject to the site's CSP
      root.adoptedStyleSheets = [].slice.call(root.adoptedStyleSheets).concat(sh);
    } catch (e) {
      var st = document.createElement('style'); st.textContent = css; (root.head || root.documentElement || root).appendChild(st);
    }
  }
  onRoot(function () { addCss(document, PAGE_CSS); });

  function fill(el) {
    if (filled === el) return;
    if (filled) unfill(true);
    filled = el;
    el.classList.add('__couch_fill');
    for (var p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) p.classList.add('__couch_up');
    if (isTop) setWatch(true); else post(window.parent, { t: 'filled' });
  }
  function unfill(quiet) {
    if (!filled) return;
    var was = filled; filled = null;
    was.classList.remove('__couch_fill');
    [].forEach.call(document.querySelectorAll('.__couch_up'), function (e) { e.classList.remove('__couch_up'); });
    if (was.tagName === 'IFRAME' && was.contentWindow) post(was.contentWindow, { t: 'unfill' });
    if (fsEl) { var f = fsEl; fsEl = null; fsEvent(f); }
    if (quiet) return;
    if (isTop) setWatch(false); else post(window.parent, { t: 'unfilled' });
  }
  function fsEvent(el) {
    setTimeout(function () {
      ['fullscreenchange', 'webkitfullscreenchange'].forEach(function (n) {
        (el.isConnected ? el : document).dispatchEvent(new Event(n, { bubbles: true }));
      });
    });
  }
  function enterFs() { fsEl = this; fill(this); fsEl = this; fsEvent(this); return Promise.resolve(); }
  function exitFs() { unfill(); return Promise.resolve(); }
  function getter(o, n, f) { try { Object.defineProperty(o, n, { configurable: true, get: f }); } catch (e) {} }
  ['requestFullscreen', 'webkitRequestFullscreen', 'webkitRequestFullScreen'].forEach(function (n) { Element.prototype[n] = enterFs; });
  ['webkitEnterFullscreen', 'webkitEnterFullScreen'].forEach(function (n) { HTMLVideoElement.prototype[n] = enterFs; });
  ['exitFullscreen', 'webkitExitFullscreen', 'webkitCancelFullScreen'].forEach(function (n) { Document.prototype[n] = exitFs; });
  ['fullscreenElement', 'webkitFullscreenElement', 'webkitCurrentFullScreenElement'].forEach(function (n) { getter(Document.prototype, n, function () { return fsEl; }); });
  ['fullscreenEnabled', 'webkitFullscreenEnabled'].forEach(function (n) { getter(Document.prototype, n, function () { return true; }); });
  getter(Document.prototype, 'webkitIsFullScreen', function () { return !!fsEl; });

  /* ================= video commands (run in whichever frame has the video) ================= */
  function mainVideo() {
    var best = null, area = 20000;
    [].forEach.call(document.querySelectorAll('video'), function (v) {
      var r = v.getBoundingClientRect(), a = r.width * r.height;
      if (a > area) { area = a; best = v; }
    });
    return best;
  }
  function clock(s) {
    if (!isFinite(s)) return 'live';
    s = Math.floor(s); var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (x < 10 ? '0' : '') + x;
  }
  function video(cmd) {
    var v = mainVideo();
    if (!v) return toFrames({ t: 'video', cmd: cmd });
    if (cmd === 'fill') return fill(v);
    if (cmd === 'toggle') cmd = v.paused ? 'play' : 'pause';
    if (cmd === 'play') {
      var p = v.play();
      if (p) p.then(function () { notify('▶ Playing'); }, function () { notify('The site refused to start playback'); });
    } else if (cmd === 'pause') { v.pause(); notify('❚❚ Paused  ' + clock(v.currentTime) + ' / ' + clock(v.duration)); }
    else {
      var to = Math.max(0, v.currentTime + cmd);
      if (isFinite(v.duration)) to = Math.min(v.duration, to);
      v.currentTime = to;
      notify((cmd > 0 ? '» ' : '« ') + clock(to) + ' / ' + clock(v.duration));
    }
  }

  /* ================= mouse simulation (every frame) ================= */
  function pick(x, y) {
    var el = document.elementFromPoint(x, y);
    while (el && el.shadowRoot) { var i = el.shadowRoot.elementFromPoint(x, y); if (!i || i === el) break; el = i; }
    return el;
  }
  // Invisible full-page layers exist only to catch the first click and open an ad.
  function isTrap(el) {
    if (!blocking || !el || el === document.body || el === document.documentElement) return false;
    if (/^(VIDEO|CANVAS|IFRAME|IMG|INPUT|BUTTON)$/.test(el.tagName) || el.children.length || el.textContent.trim()) return false;
    var r = el.getBoundingClientRect();
    if (r.width < innerWidth * 0.9 || r.height < innerHeight * 0.9) return false;
    var c = getComputedStyle(el);
    if (!/^(fixed|absolute)$/.test(c.position) || c.backgroundImage !== 'none') return false;
    var a = /^rgba\(.*, ?([\d.]+)\)$/.exec(c.backgroundColor);
    var clear = Number(c.opacity) < 0.05 || (a && Number(a[1]) < 0.05);
    return clear && (el.tagName === 'A' || Number(c.zIndex) > 999);
  }
  function fire(el, type, x, y, buttons) {
    var C = type.indexOf('pointer') === 0 ? PointerEvent : MouseEvent;
    return el.dispatchEvent(new C(type, { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y,
      screenX: x, screenY: y, button: 0, buttons: buttons || 0, detail: 1, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
  }
  function intoFrame(f, x, y, msg) {
    var r = f.getBoundingClientRect();
    msg.x = x - r.left - f.clientLeft; msg.y = y - r.top - f.clientTop;
    post(f.contentWindow, msg);
  }
  function isText(el) {
    return !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' ||
      (el.tagName === 'INPUT' && !/^(button|submit|reset|checkbox|radio|range|color|file|image|hidden)$/.test(el.type)));
  }
  function clickAt(x, y) {
    var el = pick(x, y);
    for (var i = 0; i < 5 && isTrap(el); i++) { el.remove(); el = pick(x, y); }
    if (!el) return;
    if (el.tagName === 'IFRAME') return intoFrame(el, x, y, { t: 'click' });
    fire(el, 'pointerdown', x, y, 1); fire(el, 'mousedown', x, y, 1);
    var f = el.closest('input,textarea,select,button,a,[tabindex],[contenteditable]');
    if (f) f.focus();
    fire(el, 'pointerup', x, y); fire(el, 'mouseup', x, y);
    if (el.tagName === 'SELECT' && !el.disabled) return chooseOption(el);
    fire(el, 'click', x, y);
  }
  function chooseOption(sel) {
    function set(i) {
      sel.selectedIndex = i;
      sel.dispatchEvent(new Event('input', { bubbles: true }));
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (!isTop) return set((sel.selectedIndex + 1) % sel.options.length);
    openPanel('Choose', [].map.call(sel.options, function (o, i) { return { label: o.text, run: function () { set(i); } }; }), sel.selectedIndex);
  }
  var hovered = null;
  function hoverAt(x, y) {
    var el = pick(x, y);
    if (!el) return;
    if (el !== hovered) {
      if (hovered && hovered.isConnected) { fire(hovered, 'mouseout', x, y); fire(hovered, 'pointerout', x, y); }
      fire(el, 'pointerover', x, y); fire(el, 'mouseover', x, y);
      hovered = el;
    }
    if (el.tagName === 'IFRAME') return intoFrame(el, x, y, { t: 'hover' });
    fire(el, 'pointermove', x, y); fire(el, 'mousemove', x, y);
  }
  // Smooth scrolling runs on the compositor, so it stays fluid while the page is busy.
  function canScroll(el, dx, dy) {
    if (dy) return dy < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    return dx < 0 ? el.scrollLeft > 0 : el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
  }
  function scrollAt(x, y, dx, dy) {
    var el = pick(x, y);
    if (el && el.tagName === 'IFRAME' && !el.classList.contains('__couch_fill')) intoFrame(el, x, y, { t: 'scroll', dx: dx, dy: dy });
    for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement || (el.getRootNode() || {}).host) {
      if (!canScroll(el, dx, dy)) continue;
      var c = getComputedStyle(el);
      if (/auto|scroll/.test(dy ? c.overflowY : c.overflowX)) return el.scrollBy({ left: dx, top: dy, behavior: 'smooth' });
    }
    window.scrollBy({ left: dx, top: dy, behavior: 'smooth' });
  }

  /* ================= messages between frames ================= */
  window.addEventListener('message', function (e) {
    var m = e.data;
    if (!m || typeof m !== 'object' || m[TAG] !== 1) return;
    e.stopImmediatePropagation();
    if (!isTop && e.source === window.parent) {
      if (m.t === 'click') clickAt(m.x, m.y);
      else if (m.t === 'hover') hoverAt(m.x, m.y);
      else if (m.t === 'scroll') scrollAt(m.x, m.y, m.dx, m.dy);
      else if (m.t === 'video') video(m.cmd);
      else if (m.t === 'unfill') unfill();
      else if (m.t === 'blocking') { blocking = !!m.on; toFrames({ t: 'blocking', on: blocking }); }
      return;
    }
    if (m.t === 'filled' || m.t === 'unfilled' || m.t === 'hello') {
      var f = frames().filter(function (x) { return x.contentWindow === e.source; })[0];
      if (!f) return;
      if (m.t === 'hello') post(e.source, { t: 'blocking', on: blocking });
      else if (m.t === 'filled') fill(f);
      else if (filled === f) unfill();
    } else if (isTop && m.t === 'toast') toast(String(m.text).slice(0, 120));
    else if (isTop && m.t === 'key') key(m.code, m.down, m.repeat);
  }, true);

  /* ================= remote keys ================= */
  var K = { LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, OK: 13, BACK: 10009, PLAYPAUSE: 10252, PLAY: 415, PAUSE: 19, FF: 417, RW: 412,
    CHUP: 427, CHDOWN: 428, RED: 403, DONE: 65376, CANCEL: 65385 };
  var HANDLED = Object.keys(K).map(function (k) { return K[k]; });
  function active() { var a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a; }
  function onKey(e) {
    var code = e.keyCode, down = e.type === 'keydown';
    if (HANDLED.indexOf(code) === -1) return;
    var a = active();
    if (isText(a)) {
      // Typing: leave editing keys to the TV keyboard; Up/Down/Back return to the cursor.
      if (code === K.LEFT || code === K.RIGHT) return;
      if (code === K.OK) { if (a.__done && down) { e.preventDefault(); a.__done(); } return; }
      if (down) { a.blur(); if (a.__cancel && code !== K.DONE) a.__cancel(); else if (a.__done && code === K.DONE) a.__done(); }
      e.preventDefault(); e.stopImmediatePropagation();
      return;
    }
    e.preventDefault(); e.stopImmediatePropagation();
    if (isTop) key(code, down, e.repeat); else post(window.top, { t: 'key', code: code, down: down, repeat: e.repeat });
  }
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);

  if (!isTop) { post(window.parent, { t: 'hello' }); return; }

  /* =====================================================================
   * Everything below runs only in the main page.
   * ===================================================================== */
  var host, root, cursor, toastEl, panel = null, watch = false, steering = false;
  var x = innerWidth / 2, y = innerHeight / 2, held = {}, move = null, edge = 0, idle = 0, okTimer = 0, okUsed = false;

  var UI_CSS = ':host{all:initial}*{box-sizing:border-box;font-family:SamsungOne,Roboto,"Segoe UI",Arial,sans-serif}' +
    '#c{position:fixed;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:4px solid #fff;background:rgba(255,176,32,.9);' +
    'box-shadow:0 0 0 3px rgba(0,0,0,.65),0 4px 14px rgba(0,0,0,.6);pointer-events:none;will-change:transform;z-index:3}' +
    '#c.hit{background:#fff}#c.off{display:none}' +
    '#t{position:fixed;left:50%;bottom:64px;transform:translateX(-50%);padding:16px 28px;border-radius:12px;background:rgba(15,17,22,.94);color:#fff;' +
    'font-size:28px;pointer-events:none;opacity:0;transition:opacity .2s;max-width:80vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;z-index:4}#t.on{opacity:1}' +
    '.shade{position:fixed;left:0;top:0;width:100vw;height:100vh;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;z-index:2}' +
    '.box{width:760px;max-height:86vh;overflow:hidden;padding:36px;border-radius:20px;background:#171a21;color:#f2f3f5}' +
    '.box h2{margin:0 0 8px;font-size:36px;font-weight:600}.box p{margin:0 0 20px;font-size:26px;line-height:1.4;color:#b4bac6;overflow-wrap:anywhere}' +
    '.list{max-height:58vh;overflow:hidden;padding:4px}' +
    '.b{display:block;width:100%;margin:0 0 10px;padding:18px 24px;border:0;border-radius:12px;background:#262b36;color:#f2f3f5;font-size:28px;text-align:left;outline:0}' +
    '.b.f{background:#ffb020;color:#14161b}' +
    'input{width:100%;padding:18px 22px;margin:0 0 18px;border:3px solid #ffb020;border-radius:12px;background:#0e1015;color:#fff;font-size:30px;outline:0}' +
    '.home{position:fixed;left:0;top:0;width:100vw;height:100vh;padding:70px 90px;background:#0e1015;color:#f2f3f5;overflow:hidden;z-index:1}' +
    '.home h1{margin:0;font-size:52px;font-weight:600}.home .sub{margin:10px 0 44px;font-size:26px;color:#b4bac6}' +
    '.grid{display:grid;grid-template-columns:repeat(4,1fr);grid-gap:28px}' +
    '.tile{height:200px;padding:28px;border:0;border-radius:18px;background:#1d212a;color:#f2f3f5;text-align:left;outline:0;display:flex;flex-direction:column;justify-content:flex-end;overflow:hidden}' +
    '.tile b{font-size:32px;font-weight:600}.tile span{margin-top:8px;font-size:22px;color:#b4bac6;white-space:nowrap}' +
    '.tile.f{background:#ffb020;color:#14161b}.tile.f span{color:#3b2c0c}';

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function buildUi() {
    host = document.createElement('div');
    host.style.cssText = 'all:initial!important;position:fixed!important;left:0!important;top:0!important;width:0!important;height:0!important;z-index:2147483647!important;display:block!important';
    root = host.attachShadow({ mode: 'open' });
    addCss(root, UI_CSS);
    cursor = el('div', isHome ? 'off' : ''); cursor.id = 'c'; root.appendChild(cursor);
    toastEl = el('div'); toastEl.id = 't'; root.appendChild(toastEl);
    document.documentElement.appendChild(host);
    // Pages that rebuild themselves can drop our layer; put it back on top.
    setInterval(function () { if (!host.isConnected || host !== document.documentElement.lastElementChild) document.documentElement.appendChild(host); }, 1000);
    paint();
  }
  function paint() { if (cursor) cursor.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'; }
  var toastTimer;
  function toast(text) {
    if (!toastEl) return;
    toastEl.textContent = text; toastEl.className = 'on';
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastEl.className = ''; }, 2200);
  }

  /* ---------- D-pad focus for our own screens ---------- */
  function Nav(box, items, start) {
    var i = Math.max(0, Math.min(start || 0, items.length - 1));
    function show() {
      items.forEach(function (n, j) { n.classList.toggle('f', j === i); });
      if (items[i]) items[i].scrollIntoView({ block: 'nearest' });
    }
    show();
    return {
      current: function () { return items[i]; },
      move: function (code) {
        var a = items[i].getBoundingClientRect(), best = -1, score = 1e9;
        items.forEach(function (n, j) {
          var r = n.getBoundingClientRect(), dx = r.left - a.left, dy = r.top - a.top;
          var v = code === K.LEFT || code === K.RIGHT, main = v ? dx : dy, side = Math.abs(v ? dy : dx);
          if (code === K.LEFT || code === K.UP) main = -main;
          if (main > 4 && (!v || side < 4) && main + side * 3 < score) { score = main + side * 3; best = j; }
        });
        if (best !== -1) { i = best; show(); }
      }
    };
  }

  function closePanel() { if (panel) { clearInterval(panel.timer); panel.node.remove(); panel = null; } }
  function openPanel(title, items, start, text, onBack) {
    closePanel();
    var shade = el('div', 'shade'), box = el('div', 'box'), list = el('div', 'list');
    box.appendChild(el('h2', '', title));
    if (text) box.appendChild(el('p', '', text));
    var btns = items.map(function (it) { var b = el('div', 'b', it.label); b.run = it.run; list.appendChild(b); return b; });
    box.appendChild(list); shade.appendChild(box); root.appendChild(shade);
    panel = { node: shade, nav: Nav(list, btns, start), back: onBack, buttons: btns };
  }
  function askText(title, text, value, done) {
    closePanel();
    var shade = el('div', 'shade'), box = el('div', 'box'), inp = el('input');
    box.appendChild(el('h2', '', title)); box.appendChild(el('p', '', text));
    inp.type = 'text'; inp.value = value || ''; inp.setAttribute('autocapitalize', 'off');
    box.appendChild(inp); shade.appendChild(box); root.appendChild(shade);
    panel = { node: shade, nav: null };
    inp.__done = function () { var v = inp.value.trim(); closePanel(); if (v) done(v); };
    inp.__cancel = closePanel;
    inp.focus();
  }

  /* ---------- watch mode ---------- */
  function setWatch(on) {
    watch = on; steering = false; clearTimeout(idle);
    if (cursor) cursor.className = on ? 'off' : '';
    if (on) toast('◀ ▶ skip 10s   OK pause   ▲ show cursor   Back exit');
  }
  function steer(on) {
    steering = on; cursor.className = on ? '' : 'off'; clearTimeout(idle);
    if (on) idle = setTimeout(function () { if (watch) steer(false); }, 5000);
  }

  /* ---------- cursor movement ---------- */
  // While an arrow is held, one animation glides the cursor to the screen edge. The browser plays it on
  // the graphics thread, so it stays smooth even when the page is blocking everything else.
  var V0 = 260, V1 = 1500, RAMP = 0.9; // px/s at first, px/s at full speed, seconds to get there
  function travelled(t) {
    var a = (V1 - V0) / RAMP;
    return t < RAMP ? V0 * t + a * t * t / 2 : (V0 + V1) / 2 * RAMP + V1 * (t - RAMP);
  }
  function at(t) {
    var d = travelled(t);
    return [Math.max(4, Math.min(innerWidth - 4, move.x + move.dx * d)), Math.max(4, Math.min(innerHeight - 4, move.y + move.dy * d))];
  }
  function css(p) { return 'translate3d(' + p[0] + 'px,' + p[1] + 'px,0)'; }
  function stopMove() {
    clearTimeout(edge);
    if (!move) return;
    var p = at(Math.min(move.end, (move.anim.currentTime || 0) / 1000)); // where it is on screen now
    x = p[0]; y = p[1]; paint(); move.anim.cancel(); move = null;
  }
  function steerCursor() {
    var dx = (held[K.RIGHT] ? 1 : 0) - (held[K.LEFT] ? 1 : 0), dy = (held[K.DOWN] ? 1 : 0) - (held[K.UP] ? 1 : 0);
    stopMove();
    if (!dx && !dy) { hoverAt(x, y); return; }
    move = { x: x, y: y, dx: dx, dy: dy, end: 0 };
    var far = Math.max(dx ? (dx > 0 ? innerWidth - 4 - x : x - 4) : 0, dy ? (dy > 0 ? innerHeight - 4 - y : y - 4) : 0);
    var frames = [], STEP = 0.05, n = 0;
    while (travelled(n * STEP) < far) n++;
    if (!n) { move = null; return pushEdge(dx, dy); }
    move.end = n * STEP;
    for (var i = 0; i <= n; i++) frames.push({ transform: css(at(i * STEP)) });
    move.anim = cursor.animate(frames, { duration: move.end * 1000, fill: 'forwards' });
    edge = setTimeout(function () { stopMove(); pushEdge(dx, dy); }, move.end * 1000);
  }
  function pushEdge(dx, dy) {
    var ex = dx && (x <= 4 || x >= innerWidth - 4) ? dx : 0, ey = dy && (y <= 4 || y >= innerHeight - 4) ? dy : 0;
    if (!ex && !ey) return;
    scrollAt(Math.max(5, Math.min(innerWidth - 20, x)), Math.max(5, Math.min(innerHeight - 5, y)), ey ? 0 : ex * innerWidth * 0.3, ey * innerHeight * 0.4);
    edge = setTimeout(function () { pushEdge(dx, dy); }, 320);
  }
  window.addEventListener('blur', function () {
    held = {}; stopMove(); clearTimeout(okTimer); okTimer = 0;
    // Keep the remote talking to this page after a player grabs focus.
    setTimeout(function () { var a = document.activeElement; if (a && a.tagName === 'IFRAME') { a.blur(); window.focus(); } }, 50);
  });

  /* ---------- key routing ---------- */
  function key(code, down, repeat) {
    if (!root) return;
    if (code === K.OK) return okKey(down, repeat);
    if (!down) { if (held[code]) { delete held[code]; steerCursor(); } return; }
    var arrow = code >= 37 && code <= 40;
    if (panel || isHome) {
      var nav = panel ? panel.nav : homeNav;
      if (panel && panel.timer) { clearInterval(panel.timer); panel.timer = 0; }
      if (arrow && nav) nav.move(code);
      else if (code === K.BACK && !repeat) {
        if (panel) { var b = panel.back; closePanel(); if (b) b(); }
        else try { window.tizen.application.getCurrentApplication().exit(); } catch (e) {}
      }
      return;
    }
    if (arrow) {
      if (watch && !steering) {
        if (code === K.LEFT) video(-10); else if (code === K.RIGHT) video(10); else if (!repeat) steer(true);
        return;
      }
      if (held[code]) return; // key repeat: the glide is already running
      if (watch) steer(true);
      held[code] = 1; steerCursor();
      return;
    }
    if (code === K.FF) return video(30);
    if (code === K.RW) return video(-30);
    if (code === K.CHUP || code === K.CHDOWN) return scrollAt(x, y, 0, (code === K.CHUP ? -1 : 1) * innerHeight * 0.7);
    if (repeat) return;
    if (code === K.BACK) {
      if (watch && steering) steer(false); else if (filled) unfill(); else if (watch) setWatch(false); else history.back();
    } else if (code === K.PLAYPAUSE) video('toggle');
    else if (code === K.PLAY) video('play');
    else if (code === K.PAUSE) video('pause');
    else if (code === K.RED) menu();
  }
  // Short press clicks, holding OK opens the menu.
  function okKey(down, repeat) {
    if (down) {
      if (repeat || okTimer) return;
      held = {}; stopMove();
      okUsed = false;
      okTimer = setTimeout(function () { okUsed = true; if (isHome) homeMenu(); else menu(); }, 650);
      return;
    }
    if (!okTimer) return;
    clearTimeout(okTimer); okTimer = 0;
    if (okUsed) return;
    if (panel || isHome) {
      var nav = panel ? panel.nav : homeNav, b = nav && nav.current();
      if (b) { if (panel) closePanel(); b.run(); }
    } else if (watch && !steering) video('toggle');
    else {
      if (watch) steer(true);
      cursor.classList.add('hit'); setTimeout(function () { cursor.classList.remove('hit'); }, 120);
      clickAt(x, y);
    }
  }

  /* ---------- in-page menu ---------- */
  function goHome() { saveSession(); location.href = HOME; }
  function menu() {
    if (panel) return;
    openPanel('Menu', [
      { label: filled ? 'Exit full screen' : 'Video full screen', run: function () { if (filled) unfill(); else video('fill'); } },
      { label: 'Play / pause', run: function () { video('toggle'); } },
      { label: 'Ad and popup blocking: ' + (blocking ? 'on' : 'off'), run: function () { S.block = !blocking; saveSession(); location.reload(); } },
      { label: 'Reload page', run: function () { location.reload(); } },
      { label: 'Home screen', run: goHome }
    ], 0, location.hostname);
  }

  /* ---------- redirect guard ---------- */
  function startGuard() {
    S = loadSession() || { url: location.href, hosts: [siteOf(location.hostname)], block: true };
    blocking = S.block !== false;
    // The first page may legitimately forward to its real address (example.com -> example.tv).
    if (S.fresh) { S.hosts.push(siteOf(location.hostname)); S.fresh = false; }
    window.addEventListener('pagehide', saveSession); // pages sometimes overwrite window.name
    if (blocking && !allowed(location.hostname)) { window.stop(); return false; }
    S.last = location.href; S.bounces = 0;
    saveSession();
    window.addEventListener('beforeunload', function () { S.last = location.href; saveSession(); });
    return true;
  }
  function showBlocked() {
    [].forEach.call(document.querySelectorAll('video,audio'), function (v) { v.pause(); });
    cursor.className = 'off';
    S.bounces = (S.bounces || 0) + 1; saveSession();
    function back() { realReplace(S.last || HOME); }
    openPanel('Redirect blocked', [
      { label: 'Go back', run: back },
      { label: 'Allow ' + siteOf(location.hostname), run: function () { S.hosts.push(siteOf(location.hostname)); saveSession(); location.reload(); } },
      { label: 'Home screen', run: goHome }
    ], 0, 'This page tried to send you to ' + location.hostname, back);
    if (S.bounces > 2) return; // the site insists: wait for a decision rather than loop
    var left = 4;
    panel.timer = setInterval(function () {
      left--; panel.buttons[0].textContent = 'Go back (' + left + ')';
      if (left <= 0) { clearInterval(panel.timer); back(); }
    }, 1000);
  }

  /* ---------- home screen ---------- */
  var homeNav = null, homeEl = null, store = { added: [], hidden: [], hosts: {}, noBlock: {} };
  function saveStore() { localStorage.setItem('couch', JSON.stringify(store)); }
  function sites() { return SITES.filter(function (s) { return store.hidden.indexOf(s.url) === -1; }).concat(store.added); }
  function openSite(s) {
    var h = siteOf(new URL(s.url).hostname);
    S = { url: s.url, hosts: [h].concat(store.hosts[s.url] || []), block: !store.noBlock[s.url], fresh: true };
    saveSession(); location.href = s.url;
  }
  function addSite() {
    askText('Add a website', 'Type its address, for example archive.org', '', function (v) {
      var u = parse(/^https?:\/\//i.test(v) ? v : 'https://' + v);
      if (!isWeb(u) || (u.hostname.indexOf('.') === -1 && u.hostname !== 'localhost')) return toast('That is not a web address');
      store.added.push({ name: u.hostname.replace(/^www\./, ''), url: u.href }); saveStore(); drawHome(sites().length - 1);
    });
  }
  function homeMenu() {
    var s = homeNav && homeNav.current().site;
    if (panel || !s) return;
    openPanel(s.name, [
      { label: 'Open', run: function () { openSite(s); } },
      { label: 'Remove from home', run: function () {
        if (store.added.indexOf(s) !== -1) store.added.splice(store.added.indexOf(s), 1); else store.hidden.push(s.url);
        delete store.hosts[s.url]; delete store.noBlock[s.url]; saveStore(); drawHome(0);
      } },
      { label: 'Forget allowed redirects', run: function () { delete store.hosts[s.url]; saveStore(); toast('Done'); } }
    ], 0, s.url);
  }
  function drawHome(start) {
    if (homeEl) homeEl.remove();
    homeEl = el('div', 'home');
    homeEl.appendChild(el('h1', '', 'Couch Browser'));
    homeEl.appendChild(el('div', 'sub', 'OK opens a site. Hold OK for options.'));
    var grid = el('div', 'grid'), tiles = [];
    function tile(name, sub, run, site) {
      var t = el('div', 'tile'); t.appendChild(el('b', '', name)); t.appendChild(el('span', '', sub));
      t.run = run; t.site = site; grid.appendChild(t); tiles.push(t);
    }
    sites().forEach(function (s) { tile(s.name, new URL(s.url).hostname, function () { openSite(s); }, s); });
    tile('+ Add website', 'Type any address', addSite);
    homeEl.appendChild(grid); root.insertBefore(homeEl, root.firstChild);
    homeNav = Nav(grid, tiles, start);
  }
  function startHome() {
    try { var o = JSON.parse(localStorage.getItem('couch')); if (o) store = Object.assign(store, o); } catch (e) {}
    var s = loadSession(); // remember choices made while browsing
    if (s) { store.hosts[s.url] = s.hosts.slice(1); store.noBlock[s.url] = s.block === false; saveStore(); }
    window.name = '';
    document.title = 'Couch Browser';
    if (document.body) document.body.textContent = '';
    drawHome(0);
  }

  var okToBrowse = isHome || startGuard();
  onRoot(function () {
    buildUi();
    if (isHome) onBody(startHome);
    else if (!okToBrowse) showBlocked();
  });
})();
