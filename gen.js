/* Synthetic slide generator with ground truth. Used by the demo and the benchmark.
   opts: n [min,max] objects, scale [min,max] size factor, ink rgb, noise (0-255 std-ish),
   illum (0-1 darkening towards one side), blur (px), dense (bool, tighter packing). */
(function (root) {
  'use strict';
  var rnd = function (a, b) { return a + Math.random() * (b - a); };

  function drawShape(ctx, kind, x, y, a, p, ink) {
    ctx.save();
    ctx.fillStyle = ink; ctx.strokeStyle = ink; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (kind === 'Cocci') {
      ctx.beginPath(); ctx.arc(x, y, p.r, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'Bacilli') {
      var d = (p.L - p.T) / 2;
      ctx.lineWidth = p.T; ctx.beginPath();
      ctx.moveTo(x - Math.cos(a) * d, y - Math.sin(a) * d);
      ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
      ctx.stroke();
    } else {
      ctx.lineWidth = p.T; ctx.beginPath();
      for (var t = 0; t <= p.L; t += 1) {
        var u = t - p.L / 2, v = p.A * Math.sin(2 * Math.PI * t / p.P);
        var px = x + u * Math.cos(a) - v * Math.sin(a), py = y + u * Math.sin(a) + v * Math.cos(a);
        if (t === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  /* Draws one slide into a fresh canvas of size W x H. Returns {canvas, truth}. */
  function makeSlide(W, H, opts) {
    var o = Object.assign({ n: [24, 32], scale: [1, 1], ink: [74, 42, 92], noise: 0, illum: 0, blur: 0,
                            dense: false, pairFrac: 0, paper: [243, 239, 230] }, opts || {});
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = 'rgb(' + o.paper.join(',') + ')'; ctx.fillRect(0, 0, W, H);
    for (var s = 0; s < 260; s++) {
      ctx.fillStyle = 'rgba(70,60,50,' + rnd(0.12, 0.3).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(rnd(0, W), rnd(0, H), rnd(0.6, 1.5), 0, Math.PI * 2); ctx.fill();
    }
    var ink = 'rgb(' + o.ink.join(',') + ')';
    var target = o.n[0] + Math.floor(rnd(0, o.n[1] - o.n[0] + 1));
    var gap = o.dense ? 4 : 8, boxes = [], truth = [], tries = 0;
    while (truth.length < target && tries < 6000) {
      tries++;
      var r0 = Math.random(), kind = r0 < 0.4 ? 'Cocci' : (r0 < 0.75 ? 'Bacilli' : 'Spirilla');
      var sc = rnd(o.scale[0], o.scale[1]), a = rnd(0, Math.PI), p = {}, R;
      if (kind === 'Cocci' && o.pairFrac && Math.random() < o.pairFrac) {
        // two touching cocci: a known hard case, the classifier sees one blob
        p.r = 8 * sc; R = 2 * p.r + 3;
        var px1 = rnd(R + 6, W - R - 6), py1 = rnd(R + 6, H - R - 6);
        var clash2 = false;
        for (var bq = 0; bq < boxes.length; bq++) {
          if (Math.abs(boxes[bq].x - px1) < boxes[bq].R + R + gap && Math.abs(boxes[bq].y - py1) < boxes[bq].R + R + gap) { clash2 = true; break; }
        }
        if (clash2) continue;
        boxes.push({ x: px1, y: py1, R: R });
        var dx2 = Math.cos(a) * p.r * 1.9, dy2 = Math.sin(a) * p.r * 1.9;
        truth.push({ label: 'Cocci', x: px1 - dx2 / 2, y: py1 - dy2 / 2 });
        truth.push({ label: 'Cocci', x: px1 + dx2 / 2, y: py1 + dy2 / 2 });
        drawShape(ctx, 'Cocci', px1 - dx2 / 2, py1 - dy2 / 2, a, p, ink);
        drawShape(ctx, 'Cocci', px1 + dx2 / 2, py1 + dy2 / 2, a, p, ink);
        continue;
      }
      if (kind === 'Cocci') { p.r = 8 * sc; R = p.r + 3; }
      else if (kind === 'Bacilli') { p.L = 32 * sc; p.T = 10 * sc; R = p.L / 2 + 6; }
      else { p.L = 42 * sc; p.A = 5.5 * sc; p.P = 13 * sc; p.T = 4.5 * sc; R = p.L / 2 + p.A + 4; }
      var x = rnd(R + 6, W - R - 6), y = rnd(R + 6, H - R - 6);
      var clash = false;
      for (var b = 0; b < boxes.length; b++) {
        if (Math.abs(boxes[b].x - x) < boxes[b].R + R + gap && Math.abs(boxes[b].y - y) < boxes[b].R + R + gap) { clash = true; break; }
      }
      if (clash) continue;
      boxes.push({ x: x, y: y, R: R });
      truth.push({ label: kind, x: x, y: y });
      drawShape(ctx, kind, x, y, a, p, ink);
    }
    var out = cv;
    if (o.blur > 0) {
      var c2 = document.createElement('canvas'); c2.width = W; c2.height = H;
      var x2 = c2.getContext('2d');
      x2.filter = 'blur(' + o.blur + 'px)'; x2.drawImage(cv, 0, 0); x2.filter = 'none';
      out = c2;
    }
    var c3 = out.getContext('2d', { willReadFrequently: true });
    var img = c3.getImageData(0, 0, W, H), d = img.data;
    for (var i = 0; i < W * H; i++) {
      var px = i % W, f = 1;
      if (o.illum) f = 1 - o.illum * (px / W);
      for (var k = 0; k < 3; k++) {
        var v = d[i * 4 + k] * f;
        if (o.noise) v += (Math.random() + Math.random() + Math.random() - 1.5) * o.noise;
        d[i * 4 + k] = v < 0 ? 0 : (v > 255 ? 255 : v);
      }
    }
    c3.putImageData(img, 0, 0);
    return { canvas: out, truth: truth };
  }

  root.BacteriaGen = { makeSlide: makeSlide };
})(typeof window !== 'undefined' ? window : globalThis);
