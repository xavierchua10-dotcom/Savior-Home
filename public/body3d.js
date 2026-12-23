/* Savior home: the real SaviorFit 3D body (same model.glb and muscle zones as the app's muscle picker).
   Loads three.js only when the page is idle, paints the 12 muscle zones onto the mesh once, and lets them glow. */
(function () {
  'use strict';
  var host = document.getElementById('b3');
  if (!host) return;
  var scr = host.closest('.scr');
  var coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  var NAMES = ['Chest', 'Back', 'Shoulders', 'Traps', 'Biceps', 'Triceps', 'Forearms', 'Abs', 'Quads', 'Hamstrings', 'Glutes', 'Calves'];
  var PAIR = { Chest: 1, Shoulders: 1, Biceps: 1, Triceps: 1, Forearms: 1, Quads: 1, Hamstrings: 1, Glutes: 1, Calves: 1 };
  function mir(cx, cy, rx, ry, rot) { rot = rot || 0; return [[cx, cy, rx, ry, rot], [410 - cx, cy, rx, ry, -rot]]; }
  // zones measured off the real model (screen px, figure centred on x=205, feet at y=727.5, 325.6 px per model unit)
  var ZF = {
    Chest: mir(177, 293, 28, 24, -4), Shoulders: mir(132, 269, 20, 24), Traps: [[205, 240, 34, 10, 0]],
    Biceps: mir(118, 324, 13, 27, 5), Forearms: mir(105, 400, 13, 36, 4), Abs: [[205, 385, 26, 50, 0]],
    Quads: mir(172, 536, 28, 66, 0), Calves: mir(166, 652, 15, 34)
  };
  var ZB = {
    Traps: [[205, 262, 38, 30, 0]], Back: mir(180, 350, 27, 46, 10), Shoulders: mir(132, 269, 20, 24),
    Triceps: mir(117, 324, 13, 28, 5), Forearms: mir(105, 400, 13, 36, 4), Glutes: mir(178, 452, 26, 28, 0),
    Hamstrings: mir(170, 538, 27, 52, 0), Calves: mir(166, 652, 15, 34)
  };
  var S = 325.6, X0 = 205, YF = 727.5;

  // how hard each muscle was worked this week (matches the bars on the phone screen)
  var LEVEL = { Chest: 0.82, Shoulders: 0.64, Biceps: 0.71, Triceps: 0.71 };

  function smooth(a, b, x) { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }
  function ell(px, py, e) {
    var dx = px - e[0], dy = py - e[1], r = -e[4] * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r);
    var u = (dx * cs - dy * sn) / e[2], v = (dx * sn + dy * cs) / e[3], d = Math.sqrt(u * u + v * v);
    return 1 - smooth(0.72, 1.05, d);
  }
  function load(src) {
    return new Promise(function (ok, bad) {
      var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s);
    });
  }
  function webgl() {
    try { var c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl'))); } catch (e) { return false; }
  }

  var st = { on: false, seen: true, raf: 0, t0: 0, last: 0, ang: -0.5, vel: 0, drag: null, ready: false, started: false };
  var T = {}; // three objects

  function start() {
    if (st.started || !webgl()) return;
    st.started = true;
    load('lib/three.min.js').then(function () { return load('lib/GLTFLoader.js'); })
      .then(function () { return load('lib/DRACOLoader.js'); })
      .then(build).catch(function (e) { console.warn('3D body unavailable', e); });
  }

  function build() {
    var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setClearColor(0x000000, 0);
    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    var key = new THREE.DirectionalLight(0xffffff, 0.95); key.position.set(2, 3, 2);
    var fill = new THREE.DirectionalLight(0xaeb8c2, 0.5); fill.position.set(-3, 1, -1);
    var near = new THREE.DirectionalLight(0xffffff, 0.25); near.position.set(0.5, 1.7, 0.9);
    var rim = new THREE.DirectionalLight(0xe3b94d, 2.4); rim.position.set(-1.5, 2, -3);
    var hemi = new THREE.HemisphereLight(0x9b9b9b, 0x404040, 0.45);
    scene.add(key, fill, near, rim, hemi);
    T = { renderer: renderer, scene: scene, camera: camera, pivot: new THREE.Group(), tgt: new THREE.Vector3(0, 0.9, 0) };
    scene.add(T.pivot);

    var loader = new THREE.GLTFLoader(), dr = new THREE.DRACOLoader();
    dr.setDecoderPath('draco/'); loader.setDRACOLoader(dr);
    loader.load('model.glb?v=3', function (gltf) {
      try {
        var model = gltf.scene, box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
        var sc = 1.8 / size.y; model.scale.setScalar(sc); model.position.set(-c.x * sc, -box.min.y * sc, -c.z * sc);
        T.pivot.add(model); model.updateMatrixWorld(true);
        var mesh = null; model.traverse(function (n) { if (n.isMesh && !mesh) mesh = n; });
        var orig = mesh.material;
        mesh.material = new THREE.MeshStandardMaterial({ color: 0x25252b, roughness: 0.72, metalness: 0, normalMap: orig.normalMap || null });
        T.mesh = mesh;
        zones(mesh);
        host.appendChild(renderer.domElement);
        resize();
        host.classList.add('ready', 'fresh'); setTimeout(function () { host.classList.remove('fresh'); }, 1000);
        st.ready = true;
        if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(host);
        update();
      } catch (e) { console.warn('3D body build failed', e); }
    }, null, function (e) { console.warn('3D body load failed', e); });
  }

  function zones(mesh) {
    var g = mesh.geometry, pos = g.attributes.position, nrm = g.attributes.normal, n = pos.count, i, r;
    var M = []; for (r = 0; r < 12; r++) M.push(new Float32Array(n));
    var mw = mesh.matrixWorld, v = new THREE.Vector3(), nv = new THREE.Vector3();
    var zl = [];
    [ZF, ZB].forEach(function (Z, side) {
      Object.keys(Z).forEach(function (k) {
        zl.push({ side: side, ri: NAMES.indexOf(k), name: k, els: Z[k].map(function (e) { return { e: e, R: Math.max(e[2], e[3]) * 1.1 }; }) });
      });
    });
    for (i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mw); nv.fromBufferAttribute(nrm, i).transformDirection(mw);
      var py = YF - v.y * S, ff = smooth(0.08, 0.5, nv.z), fb = smooth(0.08, 0.5, -nv.z);
      var pxF = X0 + v.x * S, pxB = X0 - v.x * S;
      for (var q = 0; q < zl.length; q++) {
        var z = zl[q], facing = z.side ? fb : ff; if (facing <= 0.001) continue;
        var px = z.side ? pxB : pxF, best = 0;
        for (var w = 0; w < z.els.length; w++) {
          var el = z.els[w];
          if (Math.abs(px - el.e[0]) > el.R || Math.abs(py - el.e[1]) > el.R) continue;
          var m = ell(px, py, el.e); if (m > best) best = m;
        }
        if (best <= 0) continue;
        best *= facing; if (best > M[z.ri][i]) M[z.ri][i] = best;
      }
    }
    var og = new THREE.BufferGeometry();
    og.setAttribute('position', pos); og.setAttribute('normal', nrm); if (g.index) og.setIndex(g.index);
    for (var a = 0; a < 3; a++) {
      var arr = new Float32Array(n * 4);
      for (i = 0; i < n; i++) for (var c = 0; c < 4; c++) arr[i * 4 + c] = M[a * 4 + c][i];
      og.setAttribute('m' + a, new THREE.BufferAttribute(arr, 4));
    }
    var acc = getComputedStyle(host).getPropertyValue('--ac').trim() || '#E3B94D';
    var uni = { uA: { value: new THREE.Vector4() }, uB: { value: new THREE.Vector4() }, uC: { value: new THREE.Vector4() }, uFaint: { value: 1 }, uTime: { value: 0 }, uAcc: { value: new THREE.Color(acc) } };
    var mat = new THREE.ShaderMaterial({
      uniforms: uni, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'attribute vec4 m0;attribute vec4 m1;attribute vec4 m2;uniform vec4 uA;uniform vec4 uB;uniform vec4 uC;varying float vSel;varying float vAny;varying vec3 vN;varying vec3 vV;' +
        'void main(){vSel=dot(m0,uA)+dot(m1,uB)+dot(m2,uC);vAny=max(max(max(m0.x,m0.y),max(m0.z,m0.w)),max(max(max(m1.x,m1.y),max(m1.z,m1.w)),max(max(m2.x,m2.y),max(m2.z,m2.w))));' +
        'vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.0);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
      fragmentShader: 'uniform float uFaint;uniform float uTime;uniform vec3 uAcc;varying float vSel;varying float vAny;varying vec3 vN;varying vec3 vV;' +
        'void main(){float rim=pow(1.0-abs(dot(normalize(vN),normalize(vV))),2.0);float s=clamp(vSel,0.0,1.0);' +
        'float pulse=0.86+0.14*sin(uTime*3.2);float a=s*(0.2+0.62*s+0.25*rim)*pulse+uFaint*vAny*0.11*(1.0-s);' +
        'vec3 col=mix(uAcc,vec3(1.0,0.9,0.6),s*0.45+rim*0.25);if(a<0.004)discard;gl_FragColor=vec4(col,a);}'
    });
    var ov = new THREE.Mesh(og, mat); ov.frustumCulled = false; mesh.add(ov);
    T.uni = uni;
  }

  function resize() {
    if (!T.renderer) return;
    var w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    var asp = w / h, t = 2 * Math.tan(THREE.MathUtils.degToRad(22.5));
    var dist = Math.max(1.85 / t, 1.3 / (t * asp)), elev = dist * 0.1;
    T.camera.aspect = asp; T.camera.updateProjectionMatrix();
    T.camera.position.set(0, T.tgt.y + elev, dist); T.camera.lookAt(T.tgt);
    T.renderer.setSize(w, h);
    draw(performance.now());
  }

  function setLevels(k) {
    if (!T.uni) return;
    var a = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    NAMES.forEach(function (nm, i) { a[i] = (LEVEL[nm] || 0) * k; });
    T.uni.uA.value.set(a[0], a[1], a[2], a[3]); T.uni.uB.value.set(a[4], a[5], a[6], a[7]); T.uni.uC.value.set(a[8], a[9], a[10], a[11]);
  }

  function draw(now) {
    if (!st.ready) return;
    var k = reduce ? 1 : smooth(0.15, 1.3, (now - st.t0) / 1000);
    setLevels(k);
    T.uni.uTime.value = now / 1000;
    T.pivot.rotation.y = st.ang;
    T.renderer.render(T.scene, T.camera);
  }

  function frame(now) {
    st.raf = 0;
    if (!st.on) return;
    if (coarse && st.last && now - st.last < 30) { st.raf = requestAnimationFrame(frame); return; }   // phones: about 30 fps
    var dt = Math.min(0.05, (now - (st.last || now)) / 1000); st.last = now;
    if (!st.drag) {
      var auto = reduce ? 0 : 0.55;
      st.ang += (st.vel + auto) * dt;
      st.vel *= Math.pow(0.04, dt);
    }
    draw(now);
    st.raf = requestAnimationFrame(frame);
  }

  // run only while this screen is the visible one, on screen, in a visible tab
  function update() {
    var on = st.ready && st.seen && !document.hidden && scr && scr.classList.contains('act');
    if (on && !st.on) { st.t0 = performance.now(); st.ang = -0.5; st.vel = 0; st.last = 0; }
    st.on = !!on;
    if (st.on && !st.raf) st.raf = requestAnimationFrame(frame);
  }

  // drag to turn the body
  host.addEventListener('pointerdown', function (e) {
    if (e.target.tagName !== 'CANVAS') return;
    st.drag = { x: e.clientX, id: e.pointerId }; st.vel = 0;
    try { e.target.setPointerCapture(e.pointerId); } catch (x) {}
    host.classList.add('grab');
  });
  host.addEventListener('pointermove', function (e) {
    var d = st.drag; if (!d) return;
    var dx = e.clientX - d.x; d.x = e.clientX;
    st.ang += dx * 0.013; st.vel = dx * 0.013 * 50 * 0.5;
    if (!st.on) draw(performance.now());
  });
  function up() { st.drag = null; host.classList.remove('grab'); }
  host.addEventListener('pointerup', up); host.addEventListener('pointercancel', up);

  if (scr && typeof MutationObserver !== 'undefined') new MutationObserver(update).observe(scr, { attributes: true, attributeFilter: ['class'] });
  if (typeof IntersectionObserver !== 'undefined') new IntersectionObserver(function (es) { st.seen = es[0].isIntersecting; update(); }).observe(host);
  document.addEventListener('visibilitychange', update);

  // wait until the page has finished its own work, then fetch the 3D parts
  var go = function () { (window.requestIdleCallback || function (f) { setTimeout(f, 600); })(start, { timeout: 2500 }); };
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go);
  window.__body3d = { start: start };
})();
