/* UI for the Bacteria Shape Classifier. Depends on core.js and gen.js.
   API_URL: paste the Apps Script Web App URL here after deploying backend/Code.gs.
   It is an endpoint, not a secret. Never put ADMIN_KEY or any password in this file. */
(function () {
  'use strict';

  var API_URL = 'https://script.google.com/macros/s/AKfycbzNL9P0RvHMO0yxL5JsBcgDCsMZODfhxqwzXHx1Y2cDE7HUO2yof3DCDGg1Sy-dkd6IOw/exec';            // e.g. 'https://script.google.com/macros/s/XXXX/exec'
  var W = 720, H = 480, MATCH_PX = 14;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var COL = { Cocci: [245, 158, 11], Bacilli: [20, 184, 166], Spirilla: [139, 92, 246] };
  var $ = function (id) { return document.getElementById(id); };

  var slide = $('slide'), ov = $('overlay');
  var sctx = slide.getContext('2d', { willReadFrequently: true }), octx = ov.getContext('2d');
  var state = { truth: null, last: null, busy: false, sample: false };

  /* ---------- reveal on scroll ---------- */
  var io = ('IntersectionObserver' in window) ? new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { threshold: 0.12 }) : null;
  document.querySelectorAll('.reveal, .pstep').forEach(function (el) {
    if (io && !reduce) io.observe(el); else el.classList.add('in');
  });

  /* ---------- sample slide ---------- */
  function paintFromCanvas(cv) { sctx.clearRect(0, 0, W, H); sctx.drawImage(cv, 0, 0, W, H); }
  function clearOverlay() { octx.clearRect(0, 0, W, H); ov.classList.remove('hide'); }
  function newSample() {
    var s = BacteriaGen.makeSlide(W, H, { n: [24, 32], scale: [0.9, 1.15], noise: 12, illum: 0.25, blur: 0.8 });
    paintFromCanvas(s.canvas);
    state.truth = s.truth; state.sample = true; state.last = null;
    clearOverlay(); resetResults();
    setLog(['New sample slide with ' + s.truth.length + ' shapes drawn.', 'Press "Classify" to run the steps.']);
  }
  function loadFile(file) {
    var im = new Image();
    im.onload = function () {
      sctx.fillStyle = '#ffffff'; sctx.fillRect(0, 0, W, H);
      var s = Math.min(W / im.width, H / im.height), w = im.width * s, h = im.height * s;
      sctx.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
      URL.revokeObjectURL(im.src);
      state.truth = null; state.sample = false; state.last = null;
      clearOverlay(); resetResults();
      setLog(['Image loaded (' + im.width + ' × ' + im.height + ' px).', 'Press "Classify" to run the steps.']);
    };
    im.onerror = function () { setLog(['Could not read that file. Please use a JPEG, PNG or WebP image.']); };
    im.src = URL.createObjectURL(file);
  }

  /* ---------- logs, steps, counters ---------- */
  function setLog(lines, done) {
    var el = $('log'); el.textContent = '';
    lines.forEach(function (l, i) {
      var d = document.createElement('div'); d.textContent = l;
      if (done) d.className = 'ok';
      el.appendChild(d);
    });
  }
  function litStep(i) {
    var steps = document.querySelectorAll('#pipe .pstep');
    steps.forEach(function (s) { s.classList.remove('lit'); });
    if (steps[i]) steps[i].classList.add('lit');
  }
  function countTo(el, to) {
    if (reduce) { el.textContent = to; return; }
    var t0 = performance.now(), dur = 700;
    (function tick(now) {
      var k = Math.min(1, (now - t0) / dur);
      el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(tick);
    })(t0);
  }
  function resetResults() {
    ['kTotal', 'kCocci', 'kBacilli', 'kSpirilla'].forEach(function (id) { $(id).textContent = '0'; });
    ['pCocci', 'pBacilli', 'pSpirilla'].forEach(function (id) { $(id).textContent = ''; });
    $('bC').style.width = $('bB').style.width = $('bS').style.width = '0';
    $('acc').style.display = 'none';
    $('tablewrap').style.display = 'none';
    $('btnCsv').disabled = true; $('btnCopy').disabled = true;
  }

  /* ---------- classify ---------- */
  function drawOverlay(objs) {
    var img = octx.createImageData(W, H), d = img.data;
    objs.forEach(function (o) {
      var c = COL[o.cls];
      o.px.forEach(function (p) { var j = p * 4; d[j] = c[0]; d[j + 1] = c[1]; d[j + 2] = c[2]; d[j + 3] = 150; });
    });
    octx.clearRect(0, 0, W, H); octx.putImageData(img, 0, 0);
  }
  function accuracyOf(res) {
    if (!state.sample || !state.truth || !state.truth.length) return null;
    var correct = 0;
    state.truth.forEach(function (tr) {
      var best = null, bd = 1e9;
      res.objects.forEach(function (ob) { var d = Math.hypot(ob.cx - tr.x, ob.cy - tr.y); if (d < bd) { bd = d; best = ob; } });
      if (best && bd <= MATCH_PX && best.cls === tr.label) correct++;
    });
    return { correct: correct, truth: state.truth.length };
  }
  function pct(n, t) { return t ? (100 * n / t).toFixed(1) + '%' : '0%'; }

  function classify() {
    if (state.busy) return;
    state.busy = true; $('btnRun').disabled = true;
    $('scan').classList.add('on');
    setLog(['Running…']);
    var min = +$('min').value, dark = $('dark').checked;
    setTimeout(function () {
      var data = sctx.getImageData(0, 0, W, H).data;
      var res = BacteriaCore.analyse(data, W, H, { minArea: min, darkObjects: dark });
      state.last = res;
      drawOverlay(res.objects);
      var lines = [
        '1. Grayscale: done',
        '2. Smoothing (3 × 3): done',
        '3. Uneven light corrected, Otsu threshold t = ' + res.threshold,
        '4. Erosion then dilation: removed ' + res.noisePixels + ' noise pixels',
        '5. Outlines: ' + res.total + ' counted, ' + res.tooSmall + ' too small, ' + res.edgeSkipped + ' cut by edge',
        '6. Measures: aspect ratio, fill, circularity',
        '7. Classes: ' + res.counts.Cocci + ' Cocci, ' + res.counts.Bacilli + ' Bacilli, ' + res.counts.Spirilla + ' Spirilla'
      ];
      var i = 0;
      (function next() {
        if (i < lines.length) {
          litStep(Math.min(i, 7));
          setLog(lines.slice(0, i + 1));
          i++;
          setTimeout(next, reduce ? 0 : 170);
        } else {
          document.querySelectorAll('#pipe .pstep').forEach(function (s) { s.classList.remove('lit'); });
          setLog(lines, true);
          $('scan').classList.remove('on');
          showResults(res);
          state.busy = false; $('btnRun').disabled = false;
          saveRemote(res);
        }
      })();
    }, reduce ? 0 : 900);
  }

  function showResults(res) {
    var t = res.total;
    countTo($('kTotal'), t);
    countTo($('kCocci'), res.counts.Cocci);
    countTo($('kBacilli'), res.counts.Bacilli);
    countTo($('kSpirilla'), res.counts.Spirilla);
    $('pCocci').textContent = pct(res.counts.Cocci, t);
    $('pBacilli').textContent = pct(res.counts.Bacilli, t);
    $('pSpirilla').textContent = pct(res.counts.Spirilla, t);
    var seg = function (k) { return t ? (100 * res.counts[k] / t) + '%' : '0%'; };
    setTimeout(function () {
      $('bC').style.width = seg('Cocci'); $('bB').style.width = seg('Bacilli'); $('bS').style.width = seg('Spirilla');
    }, 60);
    var acc = accuracyOf(res);
    if (acc) {
      $('acc').style.display = 'block';
      $('acc').textContent = 'Checked against the shapes drawn on this sample: ' + acc.correct + ' of ' + acc.truth +
        ' correct (' + (100 * acc.correct / acc.truth).toFixed(1) + '%). Detected: ' + t + '. Synthetic slide, so this is not a real-slide accuracy.';
    } else {
      $('acc').style.display = 'none';
    }
    $('rows').innerHTML = '';
    res.objects.forEach(function (o) {
      var tr = document.createElement('tr');
      tr.innerHTML = '<td>' + o.id + '</td><td><span class="sw" style="background:' + 'rgb(' + COL[o.cls].join(',') + ')' + '"></span> ' + o.cls + '</td>' +
        '<td>' + o.area + '</td><td>' + o.AR.toFixed(2) + '</td><td>' + o.fill.toFixed(2) + '</td><td>' + o.circ.toFixed(2) + '</td>';
      $('rows').appendChild(tr);
    });
    $('tablewrap').style.display = t ? 'block' : 'none';
    $('btnCsv').disabled = false; $('btnCopy').disabled = false;
  }

  /* ---------- export ---------- */
  function resultRows(res) {
    var t = res.total, c = res.counts;
    var head = ['# bacteria shape classification', '# total=' + t,
      'cocci=' + c.Cocci + ' (' + pct(c.Cocci, t) + ')', 'bacilli=' + c.Bacilli + ' (' + pct(c.Bacilli, t) + ')',
      'spirilla=' + c.Spirilla + ' (' + pct(c.Spirilla, t) + ')'];
    var acc = accuracyOf(res);
    if (acc) head.push('# accuracy_on_sample=' + acc.correct + '/' + acc.truth);
    var cols = ['id', 'class', 'area_px', 'perimeter_px', 'aspect_ratio', 'fill_ratio', 'circularity', 'centroid_x', 'centroid_y'];
    var rows = res.objects.map(function (o) {
      return [o.id, o.cls, o.area, o.perim, o.AR.toFixed(3), o.fill.toFixed(3), o.circ.toFixed(3), o.cx.toFixed(1), o.cy.toFixed(1)].join(',');
    });
    return head.join('\n') + '\n' + cols.join(',') + '\n' + rows.join('\n') + '\n';
  }
  function status(msg) { $('status').textContent = msg; }

  $('btnCsv').addEventListener('click', function () {
    if (!state.last) return;
    var blob = new Blob([resultRows(state.last)], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'bacteria-shape-results.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    status('CSV downloaded. Open it in Excel or Google Sheets.');
  });
  $('btnCopy').addEventListener('click', function () {
    if (!state.last) return;
    var text = resultRows(state.last);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { status('Results copied.'); },
        function () { status('Copy was blocked. Use Download CSV instead.'); });
    } else { status('Copy is not supported here. Use Download CSV instead.'); }
  });

  /* ---------- optional backend ---------- */
  function saveRemote(res) {
    if (!API_URL) { status('Results stay on this device. The results sheet is not connected yet.'); return; }
    var acc = accuracyOf(res);
    var payload = {
      v: 1, source: state.sample ? 'sample' : 'upload',
      total: res.total, cocci: res.counts.Cocci, bacilli: res.counts.Bacilli, spirilla: res.counts.Spirilla,
      accuracy: acc ? +(acc.correct / acc.truth).toFixed(4) : null,
      arCocci: BacteriaCore.DEFAULTS.arCocci, fillSpiral: BacteriaCore.DEFAULTS.fillSpiral,
      minArea: +$('min').value, threshold: res.threshold
    };
    status('Saving anonymous counts…');
    fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (j) { status(j && j.ok ? 'Counts saved. No image is sent.' : 'Could not save this run. Results are still on screen.'); })
      .catch(function () { status('Could not reach the results service. Results are still on screen.'); });
  }

  /* ---------- wiring ---------- */
  $('btnSample').addEventListener('click', newSample);
  $('btnRun').addEventListener('click', classify);
  $('file').addEventListener('change', function (e) { if (e.target.files[0]) loadFile(e.target.files[0]); e.target.value = ''; });
  $('cam').addEventListener('change', function (e) { if (e.target.files[0]) loadFile(e.target.files[0]); e.target.value = ''; });
  $('min').addEventListener('input', function () { $('minVal').textContent = this.value + ' px'; });
  $('dark').addEventListener('change', function () { if (state.last) classify(); });

  newSample();
})();
