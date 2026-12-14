/* Scene for the personal site
   - The sky follows the real sun position at UConn. Drag across the sky (or scroll
     sideways, or use the arrow keys on the home page) to move the time of day; colours
     blend smoothly between night, dawn, day and dusk.
   - A rain cell over the headwaters feeds a river that runs down to a lake.
   - The lake is a 2D wave equation: rain and clicks make ripples, and the sun or moon
     is reflected in it.
   - The bottom line always shows the real time at UConn. After the sky has been moved,
     "Back to now" brings it back to match. */
(function () {
  'use strict';

  var root = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isHome = document.body.classList.contains('home');
  var LAT = 41.8084, LON = -72.2495, TZ = 'America/New_York';
  var VB_W = 1600, VB_H = 1000, LAKE_Y = 800;
  var MOON_RGB = [242, 234, 214];

  /* ---------------- Palettes: one per time of day, blended in OKLab ---------------- */
  var PALETTES = {
    night: {
      'sky-0': '#0a0f24', 'sky-1': '#161d42', 'sky-2': '#2f3566',
      'far': '#2b3160', 'mid1': '#20264f', 'mid2': '#191e43', 'floor': '#12163a',
      'river-0': '#4a5490', 'river-1': '#2a3166', 'lake-0': '#2c3262', 'lake-1': '#0b0e26',
      'glow': '#f2ead6', 'cloud': '#2d3462', 'raincloud': '#262c56', 'rain': 'rgba(205,212,255,0.32)',
      'ink': '#f3efe8', 'ink-2': '#cfcbd8', 'dim': 'rgba(9,12,32,0.74)', reflect: 0.45
    },
    dawn: {
      'sky-0': '#1b2450', 'sky-1': '#6a5a8d', 'sky-2': '#e8a582',
      'far': '#9a7b93', 'mid1': '#67557f', 'mid2': '#48406b', 'floor': '#332f55',
      'river-0': '#f0b898', 'river-1': '#7b6589', 'lake-0': '#c99689', 'lake-1': '#24223f',
      'glow': '#ffd8a6', 'cloud': '#8d7398', 'raincloud': '#6f5a83', 'rain': 'rgba(255,228,214,0.35)',
      'ink': '#fbf6ee', 'ink-2': '#ebe3dc', 'dim': 'rgba(27,29,60,0.76)', reflect: 0.7
    },
    day: {
      'sky-0': '#1f5480', 'sky-1': '#4a88b4', 'sky-2': '#b6d4e2',
      'far': '#8eabbb', 'mid1': '#6b8e79', 'mid2': '#4f745f', 'floor': '#3b5e4a',
      'river-0': '#d4ebf3', 'river-1': '#7db0c7', 'lake-0': '#98c3d6', 'lake-1': '#1f4a62',
      'glow': '#fff3d2', 'cloud': '#e8eef2', 'raincloud': '#8796a6', 'rain': 'rgba(232,240,248,0.5)',
      'ink': '#fbf8f2', 'ink-2': '#f1ede5', 'dim': 'rgba(18,46,70,0.8)', reflect: 0.5
    },
    dusk: {
      'sky-0': '#191b45', 'sky-1': '#7b4872', 'sky-2': '#f09b5c',
      'far': '#8b5b78', 'mid1': '#5a3f68', 'mid2': '#3c2d55', 'floor': '#2a2145',
      'river-0': '#f4a96f', 'river-1': '#6c4467', 'lake-0': '#cf8866', 'lake-1': '#1b1631',
      'glow': '#ffc56c', 'cloud': '#6e4669', 'raincloud': '#573858', 'rain': 'rgba(255,214,196,0.35)',
      'ink': '#fbf3ea', 'ink-2': '#ece0d8', 'dim': 'rgba(25,21,52,0.76)', reflect: 0.75
    }
  };

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(t) { return t * t * (3 - 2 * t); }

  function parseColor(c) {
    if (c.charAt(0) === '#') {
      var n = parseInt(c.slice(1), 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
    }
    var m = c.match(/[\d.]+/g).map(Number);
    return [m[0], m[1], m[2], m.length > 3 ? m[3] : 1];
  }
  function toLin(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  function toSrgb(v) {
    v = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(0, v), 1 / 2.4) - 0.055;
    return clamp(Math.round(v * 255), 0, 255);
  }
  function rgbToLab(c) {
    var r = toLin(c[0]), g = toLin(c[1]), b = toLin(c[2]);
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    var m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    var s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  }
  function labToRgb(p) {
    var l = p[0] + 0.3963377774 * p[1] + 0.2158037573 * p[2];
    var m = p[0] - 0.1055613458 * p[1] - 0.0638541728 * p[2];
    var s = p[0] - 0.0894841775 * p[1] - 1.2914855480 * p[2];
    l = l * l * l; m = m * m * m; s = s * s * s;
    return [toSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
            toSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
            toSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)];
  }

  // Convert every palette colour to OKLab once.
  var LAB = {};
  Object.keys(PALETTES).forEach(function (name) {
    var src = PALETTES[name], out = {};
    Object.keys(src).forEach(function (k) {
      if (typeof src[k] === 'number') { out[k] = src[k]; return; }
      var c = parseColor(src[k]);
      out[k] = { lab: rgbToLab(c), a: c[3] };
    });
    LAB[name] = out;
  });

  function hex2(n) { return (n < 16 ? '0' : '') + n.toString(16); }

  function mixPalettes(a, b, t) {
    var A = LAB[a], B = LAB[b], css = {}, rgb = {}, reflect = 0;
    Object.keys(A).forEach(function (k) {
      if (typeof A[k] === 'number') { reflect = A[k] + (B[k] - A[k]) * t; return; }
      var la = A[k].lab, lb = B[k].lab;
      var c = labToRgb([la[0] + (lb[0] - la[0]) * t, la[1] + (lb[1] - la[1]) * t, la[2] + (lb[2] - la[2]) * t]);
      var alpha = A[k].a + (B[k].a - A[k].a) * t;
      rgb[k] = c;
      css[k] = alpha < 1 ? 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + alpha.toFixed(3) + ')'
                         : '#' + hex2(c[0]) + hex2(c[1]) + hex2(c[2]);
    });
    return { css: css, rgb: rgb, reflect: reflect };
  }

  // Night below -10 deg sun elevation, twilight from -10 to 0, into day by +8 deg.
  function paletteAt(elev, morning) {
    var twi = morning ? 'dawn' : 'dusk';
    if (elev >= 8) return mixPalettes('day', 'day', 0);
    if (elev >= 0) return mixPalettes(twi, 'day', smooth(elev / 8));
    if (elev >= -10) return mixPalettes('night', twi, smooth((elev + 10) / 10));
    return mixPalettes('night', 'night', 0);
  }

  /* ---------------- Sun position (NOAA approximation) ---------------- */
  function sunPosition(date) {
    var start = Date.UTC(date.getUTCFullYear(), 0, 1);
    var doy = Math.floor((date.getTime() - start) / 864e5) + 1;
    var hr = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
    var g = 2 * Math.PI / 365 * (doy - 1 + (hr - 12) / 24);
    var eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
      - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    var decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g)
      - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g)
      - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    var ha = (hr * 60 + eqt + 4 * LON) / 4 - 180;
    ha = ((ha % 360) + 540) % 360 - 180;
    var rad = Math.PI / 180, lat = LAT * rad;
    var cz = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha * rad);
    var elev = 90 - Math.acos(clamp(cz, -1, 1)) / rad;
    return { elev: elev, ha: ha, decl: decl / rad };
  }

  /* ---------------- State and time offset ---------------- */
  var state = {
    offset: 0,                       // minutes added to the real time
    lake0: [44, 50, 98], lake1: [11, 14, 38],
    refl: { x: 0, rgb: MOON_RGB, amp: 0.45 }
  };
  // Keep a moved sky when going from page to page; a reload or a new visit starts at now.
  try {
    var nav = performance.getEntriesByType('navigation')[0];
    var samesite = document.referrer.indexOf(location.origin + '/') === 0;
    if (samesite && !(nav && nav.type === 'reload')) state.offset = parseFloat(sessionStorage.getItem('timeOffset')) || 0;
    else sessionStorage.removeItem('timeOffset');
  } catch (e) { /* storage off */ }

  function normOffset(v) { v = ((v % 1440) + 1440) % 1440; return v > 720 ? v - 1440 : v; }
  function shownDate() { return new Date(Date.now() + state.offset * 60000); }
  function saveOffset() {
    state.offset = normOffset(state.offset);
    try { sessionStorage.setItem('timeOffset', String(Math.round(state.offset))); } catch (e) { /* storage off */ }
  }

  /* ---------------- Scene markup ---------------- */
  function rng(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function starsSVG() {
    var r = rng(11), out = '';
    for (var i = 0; i < 120; i++) {
      var x = r() * VB_W, y = r() * 540, rad = 0.5 + r() * r() * 1.5;
      var tw = r() < 0.25 ? ' class="tw" style="animation-delay:-' + (r() * 5).toFixed(2) + 's"' : '';
      out += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + rad.toFixed(2) + '"' + tw + '/>';
    }
    return '<g class="stars">' + out + '</g>';
  }

  function rainSVG() {
    var out = '';
    for (var i = 0; i < 13; i++) {
      var x = 568 + i * 12;
      out += '<line x1="' + x + '" y1="414" x2="' + (x - 18) + '" y2="548" style="animation-delay:-' + ((i * 0.29) % 0.8).toFixed(2) + 's"/>';
    }
    return '<g class="rain">' + out + '</g>';
  }

  function backSVG() {
    return '' +
      '<svg class="scene-back" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMax slice">' +
      '<defs>' +
      '<linearGradient id="sc-sky" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" style="stop-color:var(--sky-0)"/><stop offset=".55" style="stop-color:var(--sky-1)"/><stop offset=".8" style="stop-color:var(--sky-2)"/>' +
      '</linearGradient>' +
      '<linearGradient id="sc-river" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" style="stop-color:var(--river-0)"/><stop offset="1" style="stop-color:var(--river-1)"/>' +
      '</linearGradient>' +
      '<radialGradient id="sc-shalo"><stop offset="0" style="stop-color:var(--glow);stop-opacity:.32"/><stop offset="1" style="stop-color:var(--glow);stop-opacity:0"/></radialGradient>' +
      '<radialGradient id="sc-mhalo"><stop offset="0" stop-color="#f2ead6" stop-opacity=".24"/><stop offset="1" stop-color="#f2ead6" stop-opacity="0"/></radialGradient>' +
      '</defs>' +
      '<rect width="1600" height="1000" fill="url(#sc-sky)"/>' +
      starsSVG() +
      '<g class="moon"><circle r="95" fill="url(#sc-mhalo)"/><circle class="moon-disc" r="22"/>' +
      '<circle class="mare" cx="-7" cy="-5" r="5"/><circle class="mare" cx="6" cy="6" r="4"/><circle class="mare" cx="5" cy="-9" r="2.6"/></g>' +
      '<g class="sun"><circle r="110" fill="url(#sc-shalo)"/><circle class="sun-disc" r="30"/></g>' +
      '<g class="wisp drift-a"><path d="M1060 236c34-14 78-16 112-10 34-12 92-10 124 6-34 12-196 16-236 4z"/></g>' +
      '<g class="wisp drift-b"><path d="M1290 132c30-12 70-14 100-8 30-10 80-8 108 6-30 10-172 14-208 2z"/></g>' +
      '<g class="raincell" transform="translate(120 6)">' + rainSVG() +
      '<path class="raincloud" d="M560 412c-13 0-21-11-14-22 3-12 21-18 33-12 6-18 28-26 46-18 12-16 40-16 52 0 18-6 38 6 36 22 16 0 26 14 18 26-4 6-12 8-20 8H572c-6 0-10-2-12-4z"/>' +
      '</g>' +
      '<path class="far" d="M0 600l80-40 70 30 90-90 60 40 80-70 80 70 80-35 80 55 80-30 80 45 100-55 80 40 80-60 80 45 90-65 80 50 90-35 80 55 80-30 60 40v240H0z"/>' +
      '<path class="mid1" d="M0 650c120-40 220-50 330-20s230 60 370 30 220-60 360-20 260 60 400 10c70-25 120-20 140-10v180H0z"/>' +
      '<path class="mid2" d="M0 715c140-25 300-25 440-7 120 14 220-8 260-13l18 5 18-6c64-4 164 11 284 18 160 10 320-14 580-7v95H0z"/>' +
      '<path class="floor" d="M0 760c200-20 420-12 600 2 80 6 100 8 120 8 40 0 180-18 340-22 180-4 360 8 540 2v50H0z"/>' +
      '<path class="river" fill="url(#sc-river)" d="M712 698c-12 22 28 37 23 54-7 20-45 30-75 48h200c-40-16-70-30-70-48 0-18-42-30-66-54z"/>' +
      '<path class="flow" d="M718 701c-6 18 34 31 39 51 5 20-17 34 3 48"/>' +
      '<path class="flow flow-2" d="M722 704c-2 18 40 28 48 48 8 20-6 30 30 48"/>' +
      '</svg>';
  }

  function frontSVG() {
    var ticks = '';
    for (var k = 0; k < 7; k++) ticks += '<line x1="0" y1="' + (6 + k * 7) + '" x2="' + (k % 2 ? 3 : 5) + '" y2="' + (6 + k * 7) + '"/>';
    return '' +
      '<svg class="scene-front" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMax slice">' +
      '<g class="staff" transform="translate(1388 852)"><rect width="7" height="58" rx="1"/><g class="staff-ticks">' + ticks + '</g></g>' +
      '</svg>';
  }

  function buildScene() {
    var wrap = document.createElement('div');
    wrap.className = 'scene';
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML = backSVG() + '<canvas class="lake"></canvas>' + frontSVG() + '<div class="grain"></div>';
    document.body.insertBefore(wrap, document.body.firstChild);
    return wrap;
  }

  /* ---------------- Sky: colours, sun, moon ---------------- */
  var sunEl, moonEl, rainEl, geo = null, lake = null;
  var HORIZON_Y = 560;   // SVG y of an orb at 0 deg elevation: just behind the far ridges

  function scale() { return Math.max(window.innerWidth / VB_W, window.innerHeight / VB_H); }

  // Screen box of an element's text (not its full block width).
  function textRect(sel) {
    var el = document.querySelector(sel);
    if (!el || !document.createRange) return null;
    var r = document.createRange();
    r.selectNodeContents(el);
    var b = r.getBoundingClientRect();
    return b.width ? b : null;
  }

  // Put the rain cell over the headwaters, or where it stays clear of the text.
  // Returns its box on screen.
  function placeRain(text, s, vw, vh, rpx, gap) {
    var bb = rainEl.getBBox(), visLeft = 800 - vw / (2 * s);
    var leftEdge = Math.min(120, Math.round(visLeft + 16 / s - bb.x));
    function put(tx, ty) {
      rainEl.setAttribute('transform', 'translate(' + tx.toFixed(1) + ' ' + ty.toFixed(1) + ')');
      return rainEl.getBoundingClientRect();
    }
    // Tall screens: the text fills the width, so start from the left edge to leave
    // room for the sun and moon beside it.
    var tx = vw < vh ? leftEdge : 120, ty = 6;
    var box = put(tx, ty);
    if (!text || box.left >= text.right + 12 || box.top >= text.bottom + 12) return box;

    // Beside the text, if the sun and moon still fit to its right...
    var dx = text.right + gap - box.left;
    if (box.right + dx + gap + 3 * rpx <= vw - gap - rpx - 8) return put(tx + dx / s, ty);
    // ...otherwise at the left edge, just below the links.
    box = put(leftEdge, ty);
    return put(leftEdge, ty + Math.max(0, text.bottom + 12 - box.top) / s);
  }

  // Work out the path of the sun and moon: up from behind the hill at the left end,
  // across the sky, and down behind the hill at the right end.
  function measureSky() {
    var s = scale(), vw = window.innerWidth, vh = window.innerHeight;
    var rpx = 32 * s, gap = 24;

    var text = null;
    if (isHome) {
      ['.name', '.tagline', '.links'].forEach(function (q) {
        var b = textRect(q);
        if (!b) return;
        text = text || { right: 0, bottom: 0, boxes: [] };
        text.right = Math.max(text.right, b.right);
        text.bottom = Math.max(text.bottom, b.bottom);
        text.boxes.push(b);
      });
    }
    placeRain(text, s, vw, vh, rpx, gap);

    function svgY(px) { return VB_H - (vh - px) / s; }
    var g = { s: s, vw: vw, vh: vh, rpx: rpx, xA: rpx, xB: vw - rpx, boxes: text ? text.boxes : [], under: null, xc: 0, fc: 0 };
    var topPx = Math.max(0.14 * vh, 56) + rpx;
    if (text) {
      var xc = text.right + gap + rpx;                       // first x clear of the text
      if (g.xB - xc < 4 * rpx) {
        topPx = Math.max(topPx, text.bottom + gap + rpx);    // text fills the width: stay below it
      } else {
        // Text on the left only: pass it early, in the first part of the day (or night).
        g.xc = xc;
        g.fc = Math.min(0.16, (xc - g.xA) / (g.xB - g.xA));
        // Pass under the links where there is sky between them and the ridges.
        var y = svgY(text.bottom + 14 + rpx);
        if (y <= 500) g.under = y;
      }
    }
    g.yTop = Math.min(svgY(topPx), HORIZON_Y - 80);
    geo = g;
  }

  // Screen x along the path. frac runs 0 -> 1 from rising (left end) to setting (right end).
  function pathX(g, f) {
    f = clamp(f, 0, 1);
    if (!g.fc) return g.xA + f * (g.xB - g.xA);
    // Two smooth pieces that meet at (fc, xc) with the same slope.
    var h0 = g.fc, h1 = 1 - g.fc, d0 = (g.xc - g.xA) / h0, d1 = (g.xB - g.xc) / h1;
    var m = 2 * d0 * d1 / (d0 + d1);
    function piece(t, h, p0, p1, m0, m1) {
      var t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * h * m0 + (3 * t2 - 2 * t3) * p1 + (t3 - t2) * h * m1;
    }
    return f < h0 ? piece(f / h0, h0, g.xA, g.xc, d0, m) : piece((f - h0) / h1, h1, g.xc, g.xB, m, d1);
  }

  // How clear of the text an orb is: 1 in open sky, down to 0.22 right behind the words,
  // so the words stay readable while it passes.
  function textFade(g, px, py) {
    var d = Infinity;
    g.boxes.forEach(function (b) {
      var dx = Math.max(b.left - px, 0, px - b.right), dy = Math.max(b.top - py, 0, py - b.bottom);
      d = Math.min(d, Math.sqrt(dx * dx + dy * dy));
    });
    return 0.22 + 0.78 * smooth(clamp((d - 0.9 * g.rpx) / (0.7 * g.rpx), 0, 1));
  }

  // Place an orb. Height is elevation as a share of that day's highest point, so it
  // clears the hills soon after rising.
  function orbAt(frac, elev, peak) {
    var g = geo, px = pathX(g, frac);
    var y = elev >= 0
      ? HORIZON_Y - (HORIZON_Y - g.yTop) * Math.pow(clamp(elev / peak, 0, 1), 0.6)
      : HORIZON_Y - elev * 10;
    if (g.under !== null) {
      var low = g.under + (g.yTop - g.under) * smooth(clamp((px - g.xc) / (0.22 * g.vw), 0, 1));
      var k = 14, a = y - low;                               // smooth maximum of y and low
      y = low + (a + Math.sqrt(a * a + k * k)) / 2;
    }
    return { x: (px - g.vw / 2) / g.s + 800, y: y, sx: px, clear: textFade(g, px, g.vh - (VB_H - y) * g.s) };
  }

  function applySky() {
    var sp = sunPosition(shownDate());
    var e = sp.elev;
    var pal = paletteAt(e, sp.ha < 0);
    var k;
    for (k in pal.css) root.style.setProperty('--' + k, pal.css[k]);
    root.style.setProperty('--stars', clamp((-e - 2) / 8, 0, 1).toFixed(3));

    // Half the length of the day as an hour angle (sunrise at -H0, sunset at +H0).
    var rad = Math.PI / 180;
    var H0 = Math.acos(clamp(-Math.tan(LAT * rad) * Math.tan(sp.decl * rad), -1, 1)) / rad;
    var sun = orbAt((sp.ha + H0) / (2 * H0), e, 90 - Math.abs(LAT - sp.decl));
    var sunOp = clamp((e + 5) / 5, 0, 1) * sun.clear;
    // The moon is drawn opposite the sun, as a full moon would be: it rises at sunset.
    var mha = sp.ha > 0 ? sp.ha - 180 : sp.ha + 180, Hm = 180 - H0;
    var moon = orbAt((mha + Hm) / (2 * Hm), -e, 90 - Math.abs(LAT + sp.decl));
    var moonOp = clamp(-e / 5, 0, 1) * moon.clear;

    if (sunEl) {
      sunEl.setAttribute('transform', 'translate(' + sun.x.toFixed(1) + ' ' + sun.y.toFixed(1) + ')');
      sunEl.style.opacity = sunOp.toFixed(3);
      moonEl.setAttribute('transform', 'translate(' + moon.x.toFixed(1) + ' ' + moon.y.toFixed(1) + ')');
      moonEl.style.opacity = moonOp.toFixed(3);
    }

    var sunAmp = pal.reflect * clamp((e + 3) / 6, 0, 1) * sun.clear, moonAmp = 0.45 * moonOp;
    state.refl = sunAmp >= moonAmp
      ? { x: sun.sx, rgb: pal.rgb.glow, amp: sunAmp }
      : { x: moon.sx, rgb: MOON_RGB, amp: moonAmp };
    state.lake0 = pal.rgb['lake-0'];
    state.lake1 = pal.rgb['lake-1'];
    if (lake) lake.recolor();
    tickClock();
  }

  /* ---------------- Lake: 2D wave equation ---------------- */
  function initLake(canvas) {
    var ctx = canvas.getContext && canvas.getContext('2d', { alpha: false });
    if (!ctx) return null;
    var CX = 3, CY = 1.4, DAMP = 0.986;   // CY < CX flattens ripples into ellipses (low viewing angle)
    var W = 0, H = 0, cur, prev, img, data, rowBase, rowBand;
    var running = false;

    function readColors() {
      if (!rowBase) return;
      var a = state.lake0, b = state.lake1;
      for (var y = 0; y < H; y++) {
        var t = Math.pow(y / Math.max(1, H - 1), 0.7);
        rowBase[y * 3] = a[0] + (b[0] - a[0]) * t;
        rowBase[y * 3 + 1] = a[1] + (b[1] - a[1]) * t;
        rowBase[y * 3 + 2] = a[2] + (b[2] - a[2]) * t;
      }
    }

    function layout() {
      var vw = window.innerWidth, vh = window.innerHeight, s = scale();
      var lakeH = Math.ceil((VB_H - LAKE_Y) * s) + 1;
      canvas.style.top = (vh - lakeH + 1) + 'px';
      canvas.style.height = lakeH + 'px';
      W = Math.max(8, Math.ceil(vw / CX));
      H = Math.max(8, Math.ceil(lakeH / CY));
      canvas.width = W;
      canvas.height = H;
      cur = new Float32Array(W * H);
      prev = new Float32Array(W * H);
      img = ctx.createImageData(W, H);
      data = img.data;
      for (var i = 3; i < data.length; i += 4) data[i] = 255;
      rowBase = new Float32Array(H * 3);
      rowBand = new Float32Array(H);
      for (var y = 0; y < H; y++) rowBand[y] = 0.55 + 0.45 * Math.sin(y * 1.9 + Math.sin(y * 0.37) * 3);
      readColors();
    }

    function disturb(gx, gy, rad, strength) {
      gx = gx | 0; gy = gy | 0;
      for (var y = -rad; y <= rad; y++) {
        for (var x = -rad; x <= rad; x++) {
          var d2 = x * x + y * y;
          if (d2 > rad * rad) continue;
          var px = gx + x, py = gy + y;
          if (px < 1 || py < 1 || px >= W - 1 || py >= H - 1) continue;
          var c = Math.cos(Math.sqrt(d2) / rad * Math.PI / 2);
          cur[py * W + px] += strength * c * c;
        }
      }
    }

    function step() {
      for (var y = 1; y < H - 1; y++) {
        var i = y * W + 1;
        for (var x = 1; x < W - 1; x++, i++) {
          var n = (cur[i - 1] + cur[i + 1] + cur[i - W] + cur[i + W]) * 0.5 - prev[i];
          prev[i] = n * DAMP;
        }
      }
      var tmp = cur; cur = prev; prev = tmp;
    }

    function render(time) {
      var mx = state.refl.x / CX, amp = state.refl.amp, g = state.refl.rgb;
      for (var y = 0; y < H; y++) {
        var f = y / H, w = 3 + 24 * f, inv = 1 / (w * w);
        var shim = amp * rowBand[y] * (0.75 + 0.25 * Math.sin(time * 0.0016 + y * 0.7)) * (1 - 0.35 * f);
        var br = rowBase[y * 3], bg = rowBase[y * 3 + 1], bb = rowBase[y * 3 + 2];
        var edgeRow = y === 0 || y === H - 1;
        for (var x = 0, i = y * W; x < W; x++, i++) {
          var sx = 0, sy = 0;
          if (!edgeRow && x > 0 && x < W - 1) {
            sx = cur[i - 1] - cur[i + 1];
            sy = cur[i - W] - cur[i + W];
          }
          var shade = (sx + sy * 1.6) * 24;
          var dx = x + sx * 10 - mx;
          var rf = shim * Math.exp(-dx * dx * inv);
          var k = i * 4;
          data[k] = br + shade + g[0] * rf;
          data[k + 1] = bg + shade + g[1] * rf;
          data[k + 2] = bb + shade * 1.1 + g[2] * rf;
        }
      }
      ctx.putImageData(img, 0, 0);
    }

    function frame(time) {
      if (Math.random() < 0.08) disturb(Math.random() * W, 2 + Math.random() * (H - 4), 1, 1.2 + Math.random() * 1.4);
      step();
      render(time);
      requestAnimationFrame(frame);
    }

    function toGrid(e) {
      var r = canvas.getBoundingClientRect();
      return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H];
    }

    var lx = -99, ly = -99;
    canvas.addEventListener('pointermove', function (e) {
      if (reduce || e.pointerType === 'touch') return;
      var p = toGrid(e);
      if (Math.abs(p[0] - lx) + Math.abs(p[1] - ly) > 3) {
        disturb(p[0], p[1], 2, 1.1);
        lx = p[0]; ly = p[1];
      }
    });
    canvas.addEventListener('pointerdown', function (e) {
      if (reduce) return;
      var p = toGrid(e);
      disturb(p[0], p[1], 5, 15);
    });

    layout();
    for (var k = 0; k < 6; k++) disturb(Math.random() * W, Math.random() * H, 2, 3);
    for (var s = 0; s < 30; s++) step();
    render(0);
    if (!reduce) { running = true; requestAnimationFrame(frame); }

    return {
      relayout: function () { layout(); render(performance.now()); },
      recolor: function () { readColors(); if (!running) render(0); }
    };
  }

  /* ---------------- Bottom line: time at UConn ---------------- */
  var clockFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
  var nowBtn = null;

  function tickClock() {
    var el = document.getElementById('clock');
    if (!el) return;
    var t = clockFmt.format(new Date()).replace(/[\s ]*(AM|PM)$/i, function (m, p) { return ' ' + p.toLowerCase(); });
    el.textContent = 'It’s ' + t + ' at UConn';
    if (nowBtn) nowBtn.hidden = Math.abs(normOffset(state.offset)) < 1;
  }

  function setupNowButton() {
    var status = document.querySelector('.status');
    if (!status) return;
    nowBtn = document.createElement('button');
    nowBtn.type = 'button';
    nowBtn.className = 'now';
    nowBtn.textContent = 'Back to now';
    nowBtn.hidden = true;
    nowBtn.addEventListener('click', resetTime);
    status.appendChild(nowBtn);
  }

  /* ---------------- Moving the time of day ---------------- */
  var pending = false;
  function setOffset(v) {
    state.offset = v;
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; applySky(); });
  }

  function resetTime() {
    var from = normOffset(state.offset);
    if (reduce) { setOffset(0); saveOffset(); return; }
    var t0 = performance.now(), dur = 800;
    (function anim(t) {
      var k = clamp((t - t0) / dur, 0, 1);
      k = 1 - Math.pow(1 - k, 3);
      setOffset(from * (1 - k));
      if (k < 1) requestAnimationFrame(anim); else { state.offset = 0; saveOffset(); applySky(); }
    })(t0);
  }

  function setupTimeControls(scene) {
    var sky = scene.querySelector('.scene-back');
    var drag = null, saveTimer;

    // Drag across the sky: the full width of the screen is 24 hours.
    sky.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      drag = { x: e.clientX, off: state.offset, id: e.pointerId };
      try { sky.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      root.classList.add('scrubbing');
    });
    sky.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      setOffset(drag.off + (e.clientX - drag.x) / window.innerWidth * 1440);
    });
    function endDrag(e) {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      root.classList.remove('scrubbing');
      saveOffset();
    }
    sky.addEventListener('pointerup', endDrag);
    sky.addEventListener('pointercancel', endDrag);

    // Sideways scroll (trackpad); on the home page vertical scroll too.
    window.addEventListener('wheel', function (e) {
      var d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : (isHome ? e.deltaY : 0);
      if (!d) return;
      if (e.deltaMode === 1) d *= 16;
      setOffset(state.offset + d * 1.2);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(saveOffset, 300);
    }, { passive: true });

    // Arrow keys on the home page: 20 minutes per press.
    if (isHome) {
      window.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        setOffset(state.offset + (e.key === 'ArrowRight' ? 20 : -20));
        clearTimeout(saveTimer);
        saveTimer = setTimeout(saveOffset, 300);
      });
    }
  }

  /* ---------------- Start ---------------- */
  var scene = buildScene();
  sunEl = scene.querySelector('.sun');
  moonEl = scene.querySelector('.moon');
  rainEl = scene.querySelector('.raincell');
  setupNowButton();
  measureSky();
  applySky();
  lake = initLake(scene.querySelector('.lake'));
  setupTimeControls(scene);

  setInterval(applySky, 20000);

  function remeasure() { measureSky(); applySky(); }
  var rt;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(function () { remeasure(); if (lake) lake.relayout(); }, 120);
  });
  window.addEventListener('load', remeasure);
  // The name's width changes once the web fonts arrive.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(remeasure);
})();
