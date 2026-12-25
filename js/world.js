/* 雪夜狂飙 —— 圣诞雪夜场景：天空、雪地赛道、护栏、彩灯、圣诞树、木屋、礼物、雪人、降雪 */
(function () {
  'use strict';

  var THREE = window.THREE;

  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  /* 程序化雪地纹理 */
  function makeSnowTexture() {
    var cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
    var c = cv.getContext('2d');
    c.fillStyle = '#eef4fb'; c.fillRect(0, 0, 256, 256);
    var r = rng(7);
    for (var i = 0; i < 2600; i++) {
      var x = r() * 256, y = r() * 256, a = r() * 0.12;
      c.fillStyle = r() > 0.5 ? 'rgba(190,210,235,' + a + ')' : 'rgba(255,255,255,' + a + ')';
      c.fillRect(x, y, 1 + r() * 3, 1 + r() * 2);
    }
    /* 车辙痕迹 */
    c.strokeStyle = 'rgba(160,182,210,0.20)'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(70, 0); c.bezierCurveTo(85, 90, 55, 160, 70, 256); c.stroke();
    c.beginPath(); c.moveTo(186, 0); c.bezierCurveTo(170, 90, 200, 160, 186, 256); c.stroke();
    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  function makeIceTexture() {
    var cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
    var c = cv.getContext('2d');
    var g = c.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, '#9fd4f5'); g.addColorStop(0.5, '#c9e9ff'); g.addColorStop(1, '#8cc6ee');
    c.fillStyle = g; c.fillRect(0, 0, 256, 256);
    var r = rng(31);
    c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 1.5;
    for (var i = 0; i < 26; i++) {
      var x = r() * 256, y = r() * 256, l = 30 + r() * 70;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + l, y + l * 0.4); c.stroke();
    }
    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  function makeCheckerTexture() {
    var cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
    var c = cv.getContext('2d');
    var n = 16;
    for (var i = 0; i < n; i++) for (var j = 0; j < 4; j++) {
      c.fillStyle = ((i + j) % 2 === 0) ? '#f5f7fa' : '#11161f';
      c.fillRect(i * 256 / n, j * 16, 256 / n, 16);
    }
    var tex = new THREE.CanvasTexture(cv);
    return tex;
  }

  function World(scene, renderer, quality) {
    this.scene = scene;
    this.renderer = renderer;
    this.quality = quality;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.snow = null;
    this.snowCount = 0;
    this.disposables = [];
    this.trackGroup = null;
    this.lightList = [];
  }

  World.prototype._add = function (obj) { this.group.add(obj); return obj; };

  World.prototype._dispose = function () {
    var g = this.group;
    g.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        var mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) { if (m.map) m.map.dispose(); m.dispose(); });
      }
    });
    while (g.children.length) g.remove(g.children[0]);
    this.trackGroup = null;
    this.snow = null;
    this.lightList = [];
  };

  /* ================= 天空与光照 ================= */
  World.prototype.setupSky = function (theme) {
    var scene = this.scene;
    /* 渐变天空穹顶 */
    var geo = new THREE.SphereGeometry(900, 24, 14);
    var mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(theme.sky.top) },
        mid: { value: new THREE.Color(theme.sky.mid) },
        bottom: { value: new THREE.Color(theme.sky.bottom) }
      },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 c = h > 0.0 ? mix(mid, top, pow(clamp(h,0.0,1.0), 0.6)) : mix(mid, bottom, clamp(-h*3.0,0.0,1.0)); gl_FragColor = vec4(c,1.0); }'
    });
    var sky = new THREE.Mesh(geo, mat);
    sky.renderOrder = -10;
    this._add(sky);

    scene.fog = new THREE.FogExp2(theme.sky.fog, 0.0016);
    scene.background = new THREE.Color(theme.sky.top);

    /* 月亮 */
    var moon = new THREE.Mesh(new THREE.SphereGeometry(26, 20, 16), new THREE.MeshBasicMaterial({ color: 0xf6f1d8, fog: false }));
    moon.position.set(-320, 300, -520);
    this._add(moon);
    var halo = new THREE.Mesh(new THREE.SphereGeometry(46, 20, 16), new THREE.MeshBasicMaterial({ color: 0xbcd4ff, transparent: true, opacity: 0.12, fog: false, depthWrite: false }));
    halo.position.copy(moon.position);
    this._add(halo);

    /* 星空 */
    var starCount = 700;
    var pos = new Float32Array(starCount * 3);
    var r = rng(123);
    for (var i = 0; i < starCount; i++) {
      var th = r() * Math.PI * 2, ph = Math.acos(r() * 0.85 + 0.1);
      var rad = 780;
      pos[i * 3] = Math.sin(ph) * Math.cos(th) * rad;
      pos[i * 3 + 1] = Math.cos(ph) * rad + 40;
      pos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * rad;
    }
    var sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xe8f2ff, size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.9 }));
    this._add(stars);
  };

  World.prototype.setupLights = function (theme, quality) {
    var scene = this.scene;
    var grp = this.group;
    var hemi = new THREE.HemisphereLight(0x6f9ad6, 0x101c30, 0.36);
    grp.add(hemi);
    this.hemi = hemi;

    var moon = new THREE.DirectionalLight(0x9fc0ff, 0.62);
    moon.position.set(-140, 220, -120);
    moon.castShadow = quality.shadows;
    if (quality.shadows) {
      var size = quality.shadowSize || 1024;
      moon.shadow.mapSize.set(size, size);
      moon.shadow.camera.left = -70; moon.shadow.camera.right = 70;
      moon.shadow.camera.top = 70; moon.shadow.camera.bottom = -70;
      moon.shadow.camera.near = 10; moon.shadow.camera.far = 520;
      moon.shadow.bias = -0.0012;
      moon.shadow.normalBias = 0.03;
    }
    grp.add(moon);
    grp.add(moon.target);
    this.moonLight = moon;

    /* 暖色补光（跟随玩家，模拟圣诞灯串的暖光氛围） */
    var warm = new THREE.PointLight(0xffa850, 0.42, 55, 2);
    warm.position.set(0, 12, 0);
    grp.add(warm);
    this.warmLight = warm;

    grp.add(new THREE.AmbientLight(0x1c2c44, 0.22));
  };

  /* ================= 雪地地面 ================= */
  World.prototype.setupGround = function (track) {
    var tex = makeSnowTexture();
    tex.repeat.set(70, 70);
    var geo = new THREE.PlaneGeometry(2600, 2600, 1, 1);
    var mat = new THREE.MeshStandardMaterial({ color: 0x4c688c, map: tex, roughness: 0.92, metalness: 0.0 });
    var ground = new THREE.Mesh(geo, mat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.06;
    ground.receiveShadow = this.quality.shadows;
    this._add(ground);

    /* 远处雪丘（环形起伏，营造山脊感） */
    var r = rng(77);
    var hillMat = new THREE.MeshStandardMaterial({ color: 0x3c5478, roughness: 0.95 });
    for (var i = 0; i < 26; i++) {
      var a = (i / 26) * Math.PI * 2 + r() * 0.2;
      var rad = 560 + r() * 120;
      var h = 40 + r() * 70;
      var hill = new THREE.Mesh(new THREE.ConeGeometry(120 + r() * 90, h, 10), hillMat);
      hill.position.set(Math.cos(a) * rad, h / 2 - 6, Math.sin(a) * rad);
      hill.rotation.y = r() * 3;
      this._add(hill);
    }
  };

  /* ================= 赛道带 ================= */
  World.prototype.buildTrack = function (track) {
    var M = track.count, hw = track.halfWidth;
    var tex = makeSnowTexture();
    tex.repeat.set(2, Math.max(8, Math.round(track.total / 14)));
    var pos = [], uv = [], idx = [];
    var texRepeatV = Math.max(8, Math.round(track.total / 14));
    for (var i = 0; i <= M; i++) {
      var p = track.sample(i === M ? 0 : track.lengths[i]);
      var lx = p.x + p.nx * hw, lz = p.z + p.nz * hw;
      var rx = p.x - p.nx * hw, rz = p.z - p.nz * hw;
      var y = 0.02;
      pos.push(lx, y, lz, rx, y, rz);
      var v = i / M;
      uv.push(0, v * texRepeatV, 1, v * texRepeatV);
    }
    for (var i2 = 0; i2 < M; i2++) {
      var a = i2 * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    var mat = new THREE.MeshStandardMaterial({ color: 0x7d99bd, map: tex, roughness: 0.85, metalness: 0.0 });
    var mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = this.quality.shadows;
    this.trackGroup = new THREE.Group();
    this._add(this.trackGroup);
    this.trackGroup.add(mesh);
    this.roadMesh = mesh;

    /* 冰面区域 */
    if (track.iceZones.length) {
      var iceTex = makeIceTexture();
      iceTex.repeat.set(2, 3);
      var iceMat = new THREE.MeshStandardMaterial({ color: 0xbfe4ff, map: iceTex, roughness: 0.15, metalness: 0.25, envMapIntensity: 1.2, transparent: true, opacity: 0.92, polygonOffset: true, polygonOffsetFactor: -1 });
      for (var z = 0; z < track.iceZones.length; z++) {
        var zone = track.iceZones[z];
        var s0 = zone[0] * track.total, s1 = zone[1] * track.total;
        var segs = 26;
        var ipos = [], iuv = [], iidx = [];
        for (var k = 0; k <= segs; k++) {
          var ss = s0 + (s1 - s0) * (k / segs);
          var sp = track.sample(ss);
          ipos.push(sp.x + sp.nx * hw, 0.035, sp.z + sp.nz * hw, sp.x - sp.nx * hw, 0.035, sp.z - sp.nz * hw);
          iuv.push(0, k / 4, 1, k / 4);
        }
        for (var k2 = 0; k2 < segs; k2++) { var aa = k2 * 2; iidx.push(aa, aa + 2, aa + 1, aa + 1, aa + 2, aa + 3); }
        var ig = new THREE.BufferGeometry();
        ig.setAttribute('position', new THREE.Float32BufferAttribute(ipos, 3));
        ig.setAttribute('uv', new THREE.Float32BufferAttribute(iuv, 2));
        ig.setIndex(iidx); ig.computeVertexNormals();
        this.trackGroup.add(new THREE.Mesh(ig, iceMat));
      }
    }

    /* 起跑线黑白格 */
    var checkerTex = makeCheckerTexture();
    var cpos = [], cuv = [], cidx = [];
    var startLen = 3.2;
    for (var j = 0; j < 2; j++) {
      var sp2 = track.sample(j * startLen);
      cpos.push(sp2.x + sp2.nx * hw, 0.04, sp2.z + sp2.nz * hw, sp2.x - sp2.nx * hw, 0.04, sp2.z - sp2.nz * hw);
      cuv.push(0, 1 - j, 1, 1 - j);
    }
    cidx.push(0, 2, 1, 1, 2, 3);
    var cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cpos, 3));
    cg.setAttribute('uv', new THREE.Float32BufferAttribute(cuv, 2));
    cg.setIndex(cidx); cg.computeVertexNormals();
    var check = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.6 }));
    this.trackGroup.add(check);

    /* 起终点拱门 + 圣诞横幅 */
    try {
      var bcv = document.createElement('canvas'); bcv.width = 1024; bcv.height = 192;
      var bx = bcv.getContext('2d');
      var bg = bx.createLinearGradient(0, 0, 0, 192);
      bg.addColorStop(0, '#a3182b'); bg.addColorStop(1, '#7c0f1f');
      bx.fillStyle = bg; bx.fillRect(0, 0, 1024, 192);
      bx.strokeStyle = '#ffd24a'; bx.lineWidth = 8; bx.strokeRect(10, 10, 1004, 172);
      bx.fillStyle = '#fff4d0'; bx.font = 'bold 92px "Microsoft YaHei", "PingFang SC", sans-serif';
      bx.textAlign = 'center'; bx.textBaseline = 'middle';
      bx.fillText('圣诞快乐 · 雪夜狂飙', 512, 100);
      var btex = new THREE.CanvasTexture(bcv);
      var bmat = new THREE.MeshBasicMaterial({ map: btex });
      var bgeo = new THREE.PlaneGeometry(hw * 2 + 1.2, 2.6);
      var sp0 = track.sample(0);
      var banner = new THREE.Mesh(bgeo, bmat);
      banner.position.set(sp0.x, 8.4, sp0.z);
      banner.rotation.y = Math.atan2(sp0.tx, sp0.tz);
      this.trackGroup.add(banner);
      var bannerBack = new THREE.Mesh(bgeo, bmat);
      bannerBack.position.copy(banner.position); bannerBack.rotation.y = banner.rotation.y + Math.PI;
      this.trackGroup.add(bannerBack);
      /* 门柱 */
      var postMat = new THREE.MeshStandardMaterial({ color: 0xe23b4e, roughness: 0.5, metalness: 0.2 });
      var postMat2 = new THREE.MeshStandardMaterial({ color: 0xf7fbff, roughness: 0.5 });
      for (var ps = -1; ps <= 1; ps += 2) {
        var post = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 8.2, 10), postMat);
        post.position.set(sp0.x + sp0.nx * (hw + 1.1) * ps, 4.1, sp0.z + sp0.nz * (hw + 1.1) * ps);
        this.trackGroup.add(post);
        for (var k = 0; k < 6; k++) {
          var ring = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.5, 10), postMat2);
          ring.position.set(post.position.x, 1.0 + k * 1.2, post.position.z);
          this.trackGroup.add(ring);
        }
      }
    } catch (e) { /* 忽略 */ }

    /* 路缘灯带：两侧红/绿/金相间的小灯点（使用 InstancedMesh） */
    this.buildBarriers(track);
    this.buildRoadLights(track);
  };

  World.prototype.buildBarriers = function (track) {
    var M = track.count, hw = track.halfWidth;
    var spacing = 9;
    var count = Math.floor(track.total / spacing);
    var stripGeo = new THREE.BoxGeometry(0.28, 0.72, spacing * 0.86);
    var colors = [0xe23b4e, 0x2e8f5b, 0xffd24a];
    var mats = colors.map(function (c) { return new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.1, emissive: c, emissiveIntensity: 0.12 }); });
    var dummy = new THREE.Object3D();
    var inst = [mats.map(function (m) { return new THREE.InstancedMesh(stripGeo, m, count); })];
    var counters = [0, 0, 0];
    for (var side = -1; side <= 1; side += 2) {
      for (var i = 0; i < count; i++) {
        var s = i * spacing + 1.5;
        var p = track.offsetPoint(s, side * (hw + 0.9));
        var col = (i + (side > 0 ? 1 : 0)) % 3;
        if (counters[col] >= count) continue;
        dummy.position.set(p.x, 0.38, p.z);
        dummy.rotation.set(0, Math.atan2(p.tx, p.tz), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        inst[0][col].setMatrixAt(counters[col]++, dummy.matrix);
      }
    }
    for (var c = 0; c < 3; c++) {
      inst[0][c].count = counters[c];
      inst[0][c].instanceMatrix.needsUpdate = true;
      inst[0][c].castShadow = false; inst[0][c].receiveShadow = false;
      this.trackGroup.add(inst[0][c]);
    }

    /* 护栏顶部积雪条 */
    var snowGeo = new THREE.BoxGeometry(0.34, 0.1, spacing * 0.86);
    var snowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    for (var side2 = -1; side2 <= 1; side2 += 2) {
      var sim = new THREE.InstancedMesh(snowGeo, snowMat, count);
      var cc = 0;
      for (var i2 = 0; i2 < count; i2++) {
        var s2 = i2 * spacing + 1.5;
        var p2 = track.offsetPoint(s2, side2 * (hw + 0.9));
        dummy.position.set(p2.x, 0.79, p2.z);
        dummy.rotation.set(0, Math.atan2(p2.tx, p2.tz), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        sim.setMatrixAt(cc++, dummy.matrix);
      }
      sim.instanceMatrix.needsUpdate = true;
      this.trackGroup.add(sim);
    }
  };

  /* 路边串灯：两侧每 6 米一对发光小灯泡（仅中/高画质） */
  World.prototype.buildRoadLights = function (track) {
    if (this.quality.level === 'low') return;
    var hw = track.halfWidth;
    var step = 6.5;
    var count = Math.floor(track.total / step) * 2;
    var geo = new THREE.SphereGeometry(0.11, 8, 6);
    var colors = [0xffe08a, 0xff5a5a, 0x7fffb0, 0x8fd4ff, 0xffb060];
    var groups = colors.map(function () { return []; });
    var total = Math.floor(track.total / step);
    for (var i = 0; i < total; i++) {
      for (var side = -1; side <= 1; side += 2) {
        var s = i * step;
        var p = track.offsetPoint(s, side * (hw + 0.55));
        var col = (i + (side > 0 ? 2 : 0)) % colors.length;
        groups[col].push(p);
      }
    }
    for (var c = 0; c < colors.length; c++) {
      var arr = groups[c];
      if (!arr.length) continue;
      var mat = new THREE.MeshBasicMaterial({ color: colors[c] });
      var im = new THREE.InstancedMesh(geo, mat, arr.length);
      var d = new THREE.Object3D();
      for (var k = 0; k < arr.length; k++) {
        d.position.set(arr[k].x, 1.06, arr[k].z);
        d.updateMatrix();
        im.setMatrixAt(k, d.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
      this.trackGroup.add(im);
    }
  };

  /* ================= 圣诞装饰 ================= */
  function makeTreeParts(sh) {
    var trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.9 });
    var leafMats = [
      new THREE.MeshStandardMaterial({ color: 0x0f5236, roughness: 0.85, emissive: 0x06261a, emissiveIntensity: 0.4 }),
      new THREE.MeshStandardMaterial({ color: 0x156a45, roughness: 0.85, emissive: 0x06261a, emissiveIntensity: 0.4 })
    ];
    var snowMat = new THREE.MeshStandardMaterial({ color: 0xc9dbf0, roughness: 0.9 });
    sh.trunkMat = trunkMat; sh.leafMats = leafMats; sh.treeSnowMat = snowMat;
    sh.trunkGeo = new THREE.CylinderGeometry(0.32, 0.42, 2.2, 6, 1, true);
    sh.coneGeos = [
      new THREE.ConeGeometry(3.1, 3.6, 8, 1, true),
      new THREE.ConeGeometry(2.5, 3.2, 8, 1, true),
      new THREE.ConeGeometry(1.85, 2.9, 8, 1, true),
      new THREE.ConeGeometry(1.15, 2.6, 8, 1, true)
    ];
    sh.coneSnowGeos = [
      new THREE.ConeGeometry(3.1 * 0.9 / 3.6, 0.9, 8, 1, true),
      new THREE.ConeGeometry(2.5 * 0.85 / 3.2, 0.85, 8, 1, true),
      new THREE.ConeGeometry(1.85 * 0.8 / 2.9, 0.8, 8, 1, true),
      new THREE.ConeGeometry(1.15 * 0.75 / 2.6, 0.75, 8, 1, true)
    ];
    sh.ornGeo = new THREE.SphereGeometry(0.2, 6, 4);
    sh.starGeo = new THREE.OctahedronGeometry(0.42, 0);
  }

  World.prototype.buildDecorations = function (track) {
    var sh = {};
    makeTreeParts(sh);
    var q = this.quality;
    var r = rng(track.id === 'town' ? 11 : track.id === 'ridge' ? 23 : 37);
    var theme = track.theme;
    var hw = track.halfWidth;
    var scene = this.group;

    /* ---------- 圣诞树（InstancedMesh，沿路两侧） ---------- */
    var treeStep = q.treeDensity > 0.7 ? 17 : 24;
    var treePos = [];
    for (var s = 20; s < track.total - 10; s += treeStep) {
      for (var side = -1; side <= 1; side += 2) {
        if (r() < 0.18) continue;
        var off = hw + 5.5 + r() * (q.treeDensity > 0.7 ? 12 : 8);
        var p = track.offsetPoint(s + r() * 6, side * off);
        var sc = 0.9 + r() * 1.1;
        treePos.push({ x: p.x, z: p.z, sc: sc, rot: r() * Math.PI * 2 });
      }
    }
    /* 远处林带 */
    var farCount = q.treeDensity > 0.7 ? 90 : 40;
    for (var f = 0; f < farCount; f++) {
      var ss = r() * track.total;
      var side2 = r() > 0.5 ? 1 : -1;
      var off2 = hw + 26 + r() * 70;
      var p2 = track.offsetPoint(ss, side2 * off2);
      treePos.push({ x: p2.x, z: p2.z, sc: 1.05 + r() * 0.95, rot: r() * Math.PI * 2 });
    }
    var n = treePos.length;
    var trunkIM = new THREE.InstancedMesh(sh.trunkGeo, sh.trunkMat, n);
    var leafIM = sh.coneGeos.map(function (g, i) { return new THREE.InstancedMesh(g, sh.leafMats[i % 2], n); });
    var snowIM = sh.coneSnowGeos.map(function (g, i) { return new THREE.InstancedMesh(g, sh.treeSnowMat, n); });
    var ornIM = new THREE.InstancedMesh(sh.ornGeo, new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0xffc040, emissiveIntensity: 1.4, roughness: 0.3 }), n * 4);
    var starIM = new THREE.InstancedMesh(sh.starGeo, new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffd24a, emissiveIntensity: 2.4, roughness: 0.2 }), n);
    var d = new THREE.Object3D();
    var ornIdx = 0;
    for (var i = 0; i < n; i++) {
      var tp = treePos[i];
      d.position.set(tp.x, 1.1 * tp.sc, tp.z); d.rotation.set(0, tp.rot, 0); d.scale.setScalar(tp.sc); d.updateMatrix();
      trunkIM.setMatrixAt(i, d.matrix);
      var ys = [3.5, 5.5, 7.4, 9.3];
      var hs = [3.6, 3.2, 2.9, 2.6];
      var ss = [0.9, 0.85, 0.8, 0.75];
      for (var c = 0; c < 4; c++) {
        d.position.set(tp.x, ys[c] * tp.sc, tp.z); d.rotation.set(0, tp.rot, 0); d.scale.setScalar(tp.sc); d.updateMatrix();
        leafIM[c].setMatrixAt(i, d.matrix);
        /* 雪帽：贴合每层锥体顶部 */
        d.position.set(tp.x, (ys[c] + hs[c] / 2 - ss[c] / 2) * tp.sc, tp.z); d.updateMatrix();
        snowIM[c].setMatrixAt(i, d.matrix);
      }
      d.position.set(tp.x, 10.95 * tp.sc, tp.z); d.rotation.set(0, tp.rot, 0); d.scale.setScalar(tp.sc); d.updateMatrix();
      starIM.setMatrixAt(i, d.matrix);
      /* 彩球装饰 */
      for (var o = 0; o < 4; o++) {
        var a = tp.rot + o * 1.57;
        var rad = (2.2 - o * 0.42) * tp.sc;
        var oy = (3.2 + o * 1.7) * tp.sc;
        d.position.set(tp.x + Math.cos(a) * rad, oy, tp.z + Math.sin(a) * rad);
        d.scale.setScalar(tp.sc); d.rotation.set(0, 0, 0); d.updateMatrix();
        ornIM.setMatrixAt(ornIdx++, d.matrix);
      }
    }
    ornIM.count = ornIdx;
    [trunkIM].concat(leafIM, snowIM, [ornIM, starIM]).forEach(function (im) {
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = q.shadows && q.level !== 'low';
      scene.add(im);
    });

    /* ---------- 木屋（小镇风格多，山脊少） ---------- */
    var houseCount = track.id === 'town' ? (q.level === 'low' ? 10 : 18) : (track.id === 'ridge' ? 6 : 8);
    var houseColors = [0x7a3b2a, 0x8a4a2e, 0x6b3a2c, 0x934f33];
    var roofMats = [new THREE.MeshStandardMaterial({ color: 0xb5262f, roughness: 0.6, metalness: 0.1 }), new THREE.MeshStandardMaterial({ color: 0x2a5d8a, roughness: 0.6 })];
    var snowMat = sh.treeSnowMat;
    var winMat = new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffc060, emissiveIntensity: 2.0, roughness: 0.4 });
    var doorMat = new THREE.MeshStandardMaterial({ color: 0x3a2214, roughness: 0.8 });
    var wallMats = houseColors.map(function (c) { return new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }); });
    var wallGeo = new THREE.BoxGeometry(7, 5.2, 6);
    var roofGeo = new THREE.ConeGeometry(5.8, 3.4, 4);
    var roofSnowGeo = new THREE.ConeGeometry(5.85, 0.8, 4);
    var winGeo = new THREE.PlaneGeometry(1.3, 1.3);
    var doorGeo = new THREE.PlaneGeometry(1.4, 2.5);
    var placed = 0, tries = 0;
    while (placed < houseCount && tries < houseCount * 12) {
      tries++;
      var hs = r() * track.total;
      var hside = r() > 0.5 ? 1 : -1;
      var hoff = hw + 15 + r() * 20;
      var hp = track.offsetPoint(hs, hside * hoff);
      var hw2 = Math.hypot(hp.x, hp.z);
      if (hw2 > 420) continue;
      var h = new THREE.Group();
      var wall = new THREE.Mesh(wallGeo, wallMats[placed % wallMats.length]);
      wall.position.y = 2.6; wall.castShadow = q.shadows; h.add(wall);
      var roof = new THREE.Mesh(roofGeo, roofMats[placed % 2]);
      roof.position.y = 5.2 + 1.7; roof.rotation.y = Math.PI / 4; roof.castShadow = q.shadows; h.add(roof);
      var rsnow = new THREE.Mesh(roofSnowGeo, snowMat);
      rsnow.position.y = 5.2 + 3.05; rsnow.rotation.y = Math.PI / 4; h.add(rsnow);
      /* 面向赛道：房子的正面 (-Z 方向) 指向赛道中心方向 */
      var toTrack = Math.atan2(-hp.nx * hside, -hp.nz * hside);
      h.rotation.y = toTrack;
      /* 窗户（正面两扇 + 门） */
      for (var w = -1; w <= 1; w += 2) {
        var win = new THREE.Mesh(winGeo, winMat);
        win.position.set(w * 1.9, 3.2, -3.01);
        h.add(win);
        var win2 = win.clone(); win2.position.set(w * 1.9, 3.2, 3.01); win2.rotation.y = Math.PI; h.add(win2);
      }
      var door = new THREE.Mesh(doorGeo, doorMat);
      door.position.set(0, 1.3, -3.01); h.add(door);
      /* 屋檐彩灯：围绕屋顶底部一圈的小灯（只在中高画质） */
      if (q.level !== 'low') {
        var lightMat = new THREE.MeshBasicMaterial({ color: placed % 2 === 0 ? 0xffe08a : 0xff6a6a });
        for (var l = 0; l < 10; l++) {
          var a = (l / 10) * Math.PI * 2;
          var bulb = new THREE.Mesh(sh.ornGeo, lightMat);
          bulb.position.set(Math.cos(a) * 4.6, 5.3, Math.sin(a) * 4.6);
          bulb.scale.setScalar(0.7);
          h.add(bulb);
        }
      }
      h.position.set(hp.x, 0, hp.z);
      scene.add(h);
      placed++;
    }

    /* ---------- 路灯（沿路，带暖色光晕球） ---------- */
    if (q.level !== 'low') {
      var lampStep = q.level === 'ultra' ? 26 : 38;
      var poleMat = new THREE.MeshStandardMaterial({ color: 0x1a222c, roughness: 0.5, metalness: 0.7 });
      var globeMat = new THREE.MeshBasicMaterial({ color: 0xffe2a0 });
      var poleGeo = new THREE.CylinderGeometry(0.12, 0.16, 5.6, 6);
      var armGeo = new THREE.BoxGeometry(1.6, 0.12, 0.12);
      var globeGeo = new THREE.SphereGeometry(0.36, 10, 8);
      var lcount = 0;
      for (var ls = 14; ls < track.total; ls += lampStep) {
        var lside = (Math.floor(ls / lampStep) % 2 === 0) ? 1 : -1;
        var lp = track.offsetPoint(ls, lside * (hw + 1.8));
        var pole = new THREE.Mesh(poleGeo, poleMat); pole.position.set(lp.x, 2.8, lp.z); scene.add(pole);
        var arm = new THREE.Mesh(armGeo, poleMat);
        arm.position.set(lp.x - lp.nx * lside * 0.7, 5.6, lp.z - lp.nz * lside * 0.7);
        arm.rotation.y = Math.atan2(lp.tx, lp.tz); scene.add(arm);
        var globe = new THREE.Mesh(globeGeo, globeMat);
        globe.position.set(lp.x - lp.nx * lside * 1.4, 5.5, lp.z - lp.nz * lside * 1.4);
        scene.add(globe);
        lcount++;
      }
      this.lampCount = lcount;
    }

    /* ---------- 礼物盒（路肩，可撞击拾取） ---------- */
    this.giftSpots = [];
    var giftStep = 38;
    for (var gs = 60; gs < track.total - 40; gs += giftStep) {
      var gside = r() > 0.5 ? 1 : -1;
      var gp = track.offsetPoint(gs + r() * 10, gside * (hw * 0.52));
      this.giftSpots.push({ s: gs + r() * 10, x: gp.x, z: gp.z, side: gside });
    }
    this.giftGroup = new THREE.Group();
    scene.add(this.giftGroup);
    this.giftMeshes = [];
    var giftCols = [0xe23b4e, 0x2e8f5b, 0xffd24a, 0x3fa8ff];
    var giftGeo = new THREE.BoxGeometry(1.0, 1.0, 1.0);
    var ribbonGeo = new THREE.BoxGeometry(1.04, 1.04, 0.16);
    var ribbonGeo2 = new THREE.BoxGeometry(0.16, 1.04, 1.04);
    var ribbonMat = new THREE.MeshStandardMaterial({ color: 0xffd24a, roughness: 0.4, metalness: 0.5, emissive: 0xffb020, emissiveIntensity: 0.35 });
    for (var gi = 0; gi < this.giftSpots.length; gi++) {
      var g = this.giftSpots[gi];
      var gm = new THREE.Group();
      var box = new THREE.Mesh(giftGeo, new THREE.MeshStandardMaterial({ color: giftCols[gi % giftCols.length], roughness: 0.45, metalness: 0.25, emissive: giftCols[gi % giftCols.length], emissiveIntensity: 0.22 }));
      box.castShadow = false; gm.add(box);
      gm.add(new THREE.Mesh(ribbonGeo, ribbonMat)); gm.add(new THREE.Mesh(ribbonGeo2, ribbonMat));
      gm.position.set(g.x, 0.9, g.z);
      gm.rotation.y = r() * Math.PI;
      gm.scale.setScalar(1.25);
      this.giftGroup.add(gm);
      this.giftMeshes.push({ mesh: gm, spot: g, active: true, phase: r() * 6 });
    }

    /* ---------- 雪人（几个点缀） ---------- */
    var snowmanMat = new THREE.MeshStandardMaterial({ color: 0xf7fbff, roughness: 0.9 });
    var coalMat = new THREE.MeshStandardMaterial({ color: 0x14181e, roughness: 0.6 });
    var carrotMat = new THREE.MeshStandardMaterial({ color: 0xff8a2a, roughness: 0.6 });
    var scarfMat = new THREE.MeshStandardMaterial({ color: 0xe23b4e, roughness: 0.8 });
    var smCount = q.level === 'low' ? 2 : 5;
    for (var sm = 0; sm < smCount; sm++) {
      var sp = track.offsetPoint((sm + 0.5) * (track.total / smCount), (sm % 2 === 0 ? 1 : -1) * (hw + 3.2));
      var man = new THREE.Group();
      var b1 = new THREE.Mesh(new THREE.SphereGeometry(1.15, 12, 10), snowmanMat); b1.position.y = 1.05; man.add(b1);
      var b2 = new THREE.Mesh(new THREE.SphereGeometry(0.82, 12, 10), snowmanMat); b2.position.y = 2.35; man.add(b2);
      var b3 = new THREE.Mesh(new THREE.SphereGeometry(0.58, 12, 10), snowmanMat); b3.position.y = 3.3; man.add(b3);
      var scarf = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.16, 8, 16), scarfMat); scarf.position.y = 2.9; scarf.rotation.x = Math.PI / 2; man.add(scarf);
      for (var e = -1; e <= 1; e += 2) {
        var eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), coalMat); eye.position.set(e * 0.2, 3.42, 0.5); man.add(eye);
      }
      var nose = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.42, 8), carrotMat); nose.position.set(0, 3.28, 0.72); nose.rotation.x = Math.PI / 2; man.add(nose);
      var hat = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.5, 12), coalMat); hat.position.y = 4.0; man.add(hat);
      var brim = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.08, 14), coalMat); brim.position.y = 3.78; man.add(brim);
      man.position.set(sp.x, 0, sp.z);
      man.rotation.y = Math.atan2(-sp.nx * (sm % 2 === 0 ? 1 : -1), -sp.nz * (sm % 2 === 0 ? 1 : -1));
      scene.add(man);
    }

    /* ---------- 巨型圣诞树（赛道中央装饰，不挡路） ---------- */
    var center = track.nearest(0, 0, null);
    var gx = 0, gz = 0;
    if (center.dist < hw + 10) {
      var mid = track.sample(track.total * 0.5);
      gx = mid.x + mid.nx * (hw + 16) * (mid.nx > 0 ? 1 : 1);
      gz = mid.z + mid.nz * (hw + 16);
      /* 如果该点在赛道另一侧过近则跳过 */
      var chk = track.nearest(gx, gz, null);
      if (chk.dist < hw + 10) { gx = mid.x - mid.nx * (hw + 16); gz = mid.z - mid.nz * (hw + 16); }
    }
    var big = new THREE.Group();
    var btrunk = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 6, 10), sh.trunkMat); btrunk.position.y = 3; big.add(btrunk);
    var layers = [[9.5, 10, 9], [7.6, 9, 17], [5.6, 8, 24], [3.6, 7, 30]];
    for (var ly = 0; ly < layers.length; ly++) {
      var cone = new THREE.Mesh(new THREE.ConeGeometry(layers[ly][0], layers[ly][1], 14), sh.leafMats[ly % 2]);
      cone.position.y = layers[ly][2]; big.add(cone);
      var csnow = new THREE.Mesh(new THREE.ConeGeometry(layers[ly][0] + 0.1, 1.6, 14), snowMat);
      csnow.position.y = layers[ly][2] + layers[ly][1] * 0.36; big.add(csnow);
    }
    var topStar = new THREE.Mesh(new THREE.OctahedronGeometry(1.4, 0), new THREE.MeshStandardMaterial({ color: 0xffe680, emissive: 0xffd24a, emissiveIntensity: 3, roughness: 0.2 }));
    topStar.position.y = 35.5; big.add(topStar);
    var bulbCols = [0xff5a5a, 0xffd24a, 0x7fe3ff, 0x7fffb0];
    for (var bl = 0; bl < 46; bl++) {
      var ang = bl * 2.4, yy = 8 + (bl / 46) * 22, rr = (1 - (yy - 8) / 27) * 8.2;
      var bulbM = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 6), new THREE.MeshBasicMaterial({ color: bulbCols[bl % 4] }));
      bulbM.position.set(Math.cos(ang) * rr, yy, Math.sin(ang) * rr);
      big.add(bulbM);
    }
    big.position.set(gx, 0, gz);
    scene.add(big);
    this.bigTree = big;

    /* ---------- 拐弯处拱门（红白糖果条 + 彩灯） ---------- */
    if (q.level !== 'low') {
      var archMat = new THREE.MeshStandardMaterial({ color: 0xe23b4e, roughness: 0.5, metalness: 0.2, emissive: 0x5a0a12, emissiveIntensity: 0.4 });
      var archMat2 = new THREE.MeshStandardMaterial({ color: 0xf7fbff, roughness: 0.5 });
      var archStep = track.total / 4;
      for (var ai = 0; ai < 4; ai++) {
        var as = (ai + 0.5) * archStep;
        var ap = track.sample(as);
        var arch = new THREE.Group();
        var span = hw + 1.6;
        for (var sd = -1; sd <= 1; sd += 2) {
          var pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 7.4, 10), archMat);
          pillar.position.set(sd * span, 3.7, 0); arch.add(pillar);
          for (var st = 0; st < 6; st++) {
            var stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.435, 0.435, 0.5, 10), archMat2);
            stripe.position.set(sd * span, 1.0 + st * 1.2, 0); arch.add(stripe);
          }
        }
        var bar = new THREE.Mesh(new THREE.BoxGeometry(span * 2 + 0.8, 1.3, 0.8), archMat);
        bar.position.y = 7.8; arch.add(bar);
        var barSnow = new THREE.Mesh(new THREE.BoxGeometry(span * 2 + 0.9, 0.28, 0.95), archMat2);
        barSnow.position.y = 8.55; arch.add(barSnow);
        for (var lb = 0; lb < 12; lb++) {
          var lc = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), new THREE.MeshBasicMaterial({ color: bulbCols[lb % 4] }));
          lc.position.set(-span + (lb / 11) * span * 2, 7.0, 0.45); arch.add(lc);
        }
        arch.position.set(ap.x, 0, ap.z);
        arch.rotation.y = Math.atan2(ap.tx, ap.tz);
        scene.add(arch);
      }
    }

    /* ---------- 降雪粒子 ---------- */
    this.buildSnow(q);
  };

  World.prototype.buildSnow = function (q) {
    var count = q.snowCount;
    if (!count) return;
    var pos = new Float32Array(count * 3);
    var seedArr = new Float32Array(count * 2);
    var r = rng(555);
    for (var i = 0; i < count; i++) {
      pos[i * 3] = (r() - 0.5) * 150;
      pos[i * 3 + 1] = r() * 60;
      pos[i * 3 + 2] = (r() - 0.5) * 150;
      seedArr[i * 2] = 0.6 + r() * 0.8;       /* 速度 */
      seedArr[i * 2 + 1] = r() * Math.PI * 2; /* 相位 */
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var mat = new THREE.PointsMaterial({ color: 0xffffff, size: q.snowSize || 0.42, transparent: true, opacity: 0.9, depthWrite: false, sizeAttenuation: true, map: World._dotTexture() });
    var pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.group.add(pts);
    this.snow = { points: pts, pos: pos, seed: seedArr, count: count, geo: geo };
  };

  World._dotTexture = function () {
    if (World._dotTex) return World._dotTex;
    var cv = document.createElement('canvas'); cv.width = 32; cv.height = 32;
    var c = cv.getContext('2d');
    var g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 32, 32);
    World._dotTex = new THREE.CanvasTexture(cv);
    return World._dotTex;
  };

  /* 每帧更新：降雪飘落 + 礼物旋转 + 暖光跟随玩家 */
  World.prototype.update = function (dt, t, focus) {
    if (this.snow) {
      var s = this.snow, pos = s.pos, seed = s.seed;
      var n = s.count;
      var fx = focus ? focus.x : 0, fz = focus ? focus.z : 0;
      for (var i = 0; i < n; i++) {
        var ix = i * 3;
        pos[ix + 1] -= (2.2 + seed[i * 2] * 2.8) * dt;
        pos[ix] += Math.sin(t * 0.8 + seed[i * 2 + 1]) * 1.2 * dt;
        if (pos[ix + 1] < 0) {
          pos[ix + 1] = 60;
          pos[ix] = fx + (Math.random() - 0.5) * 150;
          pos[ix + 2] = fz + (Math.random() - 0.5) * 150;
        }
        /* 让雪始终围绕焦点（简单回绕） */
        if (pos[ix] - fx > 75) pos[ix] -= 150; else if (pos[ix] - fx < -75) pos[ix] += 150;
        if (pos[ix + 2] - fz > 75) pos[ix + 2] -= 150; else if (pos[ix + 2] - fz < -75) pos[ix + 2] += 150;
      }
      s.geo.attributes.position.needsUpdate = true;
    }
    if (this.giftMeshes) {
      for (var g = 0; g < this.giftMeshes.length; g++) {
        var gm = this.giftMeshes[g];
        if (!gm.active) continue;
        gm.mesh.rotation.y += dt * 0.9;
        gm.mesh.position.y = 0.9 + Math.sin(t * 2 + gm.phase) * 0.12;
      }
    }
    if (this.warmLight && focus) {
      this.warmLight.position.set(focus.x, 11, focus.z);
    }
    if (this.moonLight && focus) {
      this.moonLight.position.set(focus.x - 90, 160, focus.z - 80);
      this.moonLight.target.position.set(focus.x, 0, focus.z);
      this.moonLight.target.updateMatrixWorld();
    }
  };

  World.prototype.resetGifts = function () {
    if (!this.giftMeshes) return;
    for (var i = 0; i < this.giftMeshes.length; i++) {
      var gm = this.giftMeshes[i];
      gm.active = true; gm.mesh.visible = true;
    }
  };

  window.SnowWorld = World;
})();
