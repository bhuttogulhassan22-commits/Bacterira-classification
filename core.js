/* Bacteria shape classifier core: pure functions, no DOM.
   Pipeline: grayscale -> 3x3 smoothing -> (optional) background correction
   -> Otsu threshold -> opening (erode, dilate) -> 4-connected components
   -> shape features -> rule-based class. */
(function (root) {
  'use strict';

  var DEFAULTS = {
    arCocci: 1.4,      // aspect ratio below this => Cocci
    fillSpiral: 0.65,  // fill ratio below this (and AR >= arCocci) => Spirilla
    minArea: 30,       // pixels; smaller blobs are noise
    maxAreaFrac: 0.2,  // blobs covering more than this share of the image are ignored
    bgCorrect: true,   // divide out slow illumination changes before thresholding
    darkObjects: true  // bacteria stained darker than background
  };

  function boxBlur(src, W, H, r) {
    var S = new Float64Array((W + 1) * (H + 1));
    for (var y = 0; y < H; y++) {
      var row = 0;
      for (var x = 0; x < W; x++) {
        row += src[y * W + x];
        S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row;
      }
    }
    var out = new Float32Array(W * H);
    for (var yy = 0; yy < H; yy++) {
      for (var xx = 0; xx < W; xx++) {
        var x0 = Math.max(0, xx - r), x1 = Math.min(W, xx + r + 1);
        var y0 = Math.max(0, yy - r), y1 = Math.min(H, yy + r + 1);
        var s = S[y1 * (W + 1) + x1] - S[y0 * (W + 1) + x1] - S[y1 * (W + 1) + x0] + S[y0 * (W + 1) + x0];
        out[yy * W + xx] = s / ((x1 - x0) * (y1 - y0));
      }
    }
    return out;
  }

  function otsu(hist, N) {
    var sum = 0, i;
    for (i = 0; i < 256; i++) sum += i * hist[i];
    var sumB = 0, wB = 0, best = 0, t = 127;
    for (i = 0; i < 256; i++) {
      wB += hist[i];
      if (!wB) continue;
      var wF = N - wB;
      if (!wF) break;
      sumB += i * hist[i];
      var mB = sumB / wB, mF = (sum - sumB) / wF;
      var v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; t = i; }
    }
    return t;
  }

  function morph(mask, W, H, erode) {
    var out = new Uint8Array(W * H);
    for (var y = 1; y < H - 1; y++) {
      for (var x = 1; x < W - 1; x++) {
        var v = erode ? 1 : 0;
        for (var dy = -1; dy <= 1; dy++) {
          for (var dx = -1; dx <= 1; dx++) {
            var m = mask[(y + dy) * W + x + dx];
            if (erode && !m) v = 0;
            if (!erode && m) v = 1;
          }
        }
        out[y * W + x] = v;
      }
    }
    return out;
  }

  function components(mask, W, H) {
    var N = W * H, lab = new Int32Array(N).fill(-1), comps = [], stack = new Int32Array(N);
    for (var s = 0; s < N; s++) {
      if (!mask[s] || lab[s] !== -1) continue;
      var id = comps.length, px = [], sp = 0;
      stack[sp++] = s; lab[s] = id;
      while (sp > 0) {
        var p = stack[--sp]; px.push(p);
        var x = p % W, y = (p - x) / W;
        var q;
        if (x > 0)     { q = p - 1; if (mask[q] && lab[q] < 0) { lab[q] = id; stack[sp++] = q; } }
        if (x < W - 1) { q = p + 1; if (mask[q] && lab[q] < 0) { lab[q] = id; stack[sp++] = q; } }
        if (y > 0)     { q = p - W; if (mask[q] && lab[q] < 0) { lab[q] = id; stack[sp++] = q; } }
        if (y < H - 1) { q = p + W; if (mask[q] && lab[q] < 0) { lab[q] = id; stack[sp++] = q; } }
      }
      comps.push(px);
    }
    return comps;
  }

  function features(px, mask, W, H) {
    var n = px.length, xs = new Float32Array(n), ys = new Float32Array(n), sx = 0, sy = 0, i;
    for (i = 0; i < n; i++) {
      var p = px[i], x = p % W, y = (p - x) / W;
      xs[i] = x; ys[i] = y; sx += x; sy += y;
    }
    var mx = sx / n, my = sy / n, cxx = 0, cxy = 0, cyy = 0, bnd = 0;
    for (i = 0; i < n; i++) {
      var dx = xs[i] - mx, dy = ys[i] - my;
      cxx += dx * dx; cxy += dx * dy; cyy += dy * dy;
      var X = xs[i], Y = ys[i];
      if (X === 0 || Y === 0 || X === W - 1 || Y === H - 1 ||
          !mask[Y * W + X - 1] || !mask[Y * W + X + 1] || !mask[(Y - 1) * W + X] || !mask[(Y + 1) * W + X]) bnd++;
    }
    cxx /= n; cxy /= n; cyy /= n;
    var th = 0.5 * Math.atan2(2 * cxy, cxx - cyy), c = Math.cos(th), s = Math.sin(th);
    var umin = 1e9, umax = -1e9, vmin = 1e9, vmax = -1e9;
    for (i = 0; i < n; i++) {
      var ddx = xs[i] - mx, ddy = ys[i] - my;
      var u = ddx * c + ddy * s, v = -ddx * s + ddy * c;
      if (u < umin) umin = u; if (u > umax) umax = u;
      if (v < vmin) vmin = v; if (v > vmax) vmax = v;
    }
    var Lm = umax - umin + 1, Wm = vmax - vmin + 1;
    var major = Math.max(Lm, Wm), minor = Math.min(Lm, Wm);
    var P = Math.max(bnd, 1);
    return {
      area: n, cx: mx, cy: my,
      AR: major / minor,
      fill: n / (Lm * Wm),
      perim: P,
      circ: Math.min(1, 4 * Math.PI * n / (P * P))
    };
  }

  function classify(f, o) {
    if (f.AR < o.arCocci) return 'Cocci';
    if (f.fill < o.fillSpiral) return 'Spirilla';
    return 'Bacilli';
  }

  /* rgba: Uint8ClampedArray/Uint8Array of RGBA pixels, length W*H*4 */
  function analyse(rgba, W, H, opts) {
    var o = Object.assign({}, DEFAULTS, opts || {});
    var N = W * H, i;
    var g = new Float32Array(N);
    for (i = 0; i < N; i++) g[i] = 0.299 * rgba[4 * i] + 0.587 * rgba[4 * i + 1] + 0.114 * rgba[4 * i + 2];
    g = boxBlur(g, W, H, 1);
    if (o.bgCorrect) {
      var bg = boxBlur(g, W, H, 15), mean = 0;
      for (i = 0; i < N; i++) mean += bg[i];
      mean /= N;
      for (i = 0; i < N; i++) g[i] = g[i] / Math.max(bg[i], 1) * mean;
    }
    var hist = new Array(256).fill(0);
    for (i = 0; i < N; i++) hist[Math.max(0, Math.min(255, Math.round(g[i])))]++;
    var t = otsu(hist, N);
    var mask = new Uint8Array(N);
    for (i = 0; i < N; i++) mask[i] = o.darkObjects ? (g[i] <= t ? 1 : 0) : (g[i] > t ? 1 : 0);
    var before = 0; for (i = 0; i < N; i++) before += mask[i];
    mask = morph(morph(mask, W, H, true), W, H, false);
    var after = 0; for (i = 0; i < N; i++) after += mask[i];

    var comps = components(mask, W, H), objects = [], tooSmall = 0, edgeSkipped = 0;
    for (var k = 0; k < comps.length; k++) {
      var px = comps[k];
      if (px.length < o.minArea) { tooSmall++; continue; }
      if (px.length > o.maxAreaFrac * N) { tooSmall++; continue; }
      var touches = false;
      for (var j = 0; j < px.length; j++) {
        var x = px[j] % W, y = (px[j] - x) / W;
        if (x === 0 || y === 0 || x === W - 1 || y === H - 1) { touches = true; break; }
      }
      if (touches) { edgeSkipped++; continue; }
      var f = features(px, mask, W, H);
      f.cls = classify(f, o);
      f.px = px;
      objects.push(f);
    }
    objects.forEach(function (ob, idx) { ob.id = idx + 1; });
    var counts = { Cocci: 0, Bacilli: 0, Spirilla: 0 };
    objects.forEach(function (ob) { counts[ob.cls]++; });
    return {
      objects: objects, counts: counts, total: objects.length,
      threshold: t, noisePixels: before - after, tooSmall: tooSmall, edgeSkipped: edgeSkipped
    };
  }

  root.BacteriaCore = { analyse: analyse, DEFAULTS: DEFAULTS };
})(typeof window !== 'undefined' ? window : globalThis);
