/* 雪夜狂飙 —— 赛道数据与几何采样 */
(function () {
  'use strict';

  var THEMES = {
    town: {
      sky: { top: 0x040916, mid: 0x0c2140, bottom: 0x1d3c62, fog: 0x0d1f36 },
      snow: 0xeaf2fb, snowSide: 0xc9d9ea,
      lightWarm: 0xffb45e, lightCool: 0x6fb7ff,
      accent: 0xe23b4e, accent2: 0xffd24a
    },
    ridge: {
      sky: { top: 0x030712, mid: 0x0a1c38, bottom: 0x173458, fog: 0x0b1a30 },
      snow: 0xe6f1fb, snowSide: 0xbfd3e8,
      lightWarm: 0xffc070, lightCool: 0x7cc8ff,
      accent: 0x3fa8ff, accent2: 0xffd24a
    },
    maze: {
      sky: { top: 0x050814, mid: 0x121e38, bottom: 0x2a2a4c, fog: 0x131c30 },
      snow: 0xe9eef8, snowSide: 0xc8d2e6,
      lightWarm: 0xff9a5e, lightCool: 0x9f8cff,
      accent: 0x8f6bff, accent2: 0xffd24a
    }
  };

  /* 赛道控制点（平面坐标 x, z），首点为起跑线 */
  var DEFS = [
    {
      id: 'town',
      name: '雪松小镇环道',
      desc: '挂满彩灯的小镇广场',
      stars: 1,
      theme: 'town',
      halfWidth: 8.2,
      laps: 3,
      control: [
        [0, -300], [140, -290], [240, -230], [280, -130], [250, -30], [180, 20], [150, 80],
        [170, 150], [120, 220], [30, 250], [-60, 220], [-90, 150], [-150, 120], [-250, 80],
        [-290, -20], [-250, -120], [-180, -180], [-140, -250], [-70, -290]
      ]
    },
    {
      id: 'ridge',
      name: '冰湖山脊',
      desc: '冰封湖面与雪岭弯道',
      stars: 2,
      theme: 'ridge',
      halfWidth: 7.6,
      laps: 3,
      iceZones: [[0.30, 0.40], [0.66, 0.76]],
      control: [
        [0, -330], [150, -330], [270, -280], [330, -180], [300, -80], [220, -20], [200, 70],
        [250, 150], [230, 240], [130, 290], [20, 270], [-60, 210], [-150, 230], [-250, 180],
        [-320, 90], [-310, -30], [-240, -110], [-220, -210], [-140, -300], [-60, -330]
      ]
    },
    {
      id: 'maze',
      name: '礼物工坊迷宫',
      desc: '连续发卡弯与灯带走廊',
      stars: 3,
      theme: 'maze',
      halfWidth: 6.9,
      laps: 3,
      control: [
        [0, -250], [110, -250], [170, -200], [160, -140], [90, -120], [60, -60], [100, 0],
        [180, 10], [230, 70], [210, 150], [140, 180], [70, 150], [20, 100], [-50, 120],
        [-90, 190], [-170, 200], [-230, 140], [-220, 60], [-150, 20], [-170, -50], [-240, -90],
        [-250, -170], [-190, -230], [-100, -250]
      ]
    }
  ];

  function catmull(p0, p1, p2, p3, t) {
    var t2 = t * t, t3 = t2 * t;
    var x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
    var z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
    return [x, z];
  }

  function Track(def) {
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.desc = def.desc;
    this.stars = def.stars;
    this.theme = THEMES[def.theme];
    this.themeName = def.theme;
    this.halfWidth = def.halfWidth;
    this.laps = def.laps;
    this.iceZones = def.iceZones || [];

    var pts = def.control, N = pts.length, per = 22;
    var samples = [];
    for (var i = 0; i < N; i++) {
      var p0 = pts[(i - 1 + N) % N], p1 = pts[i], p2 = pts[(i + 1) % N], p3 = pts[(i + 2) % N];
      for (var j = 0; j < per; j++) samples.push(catmull(p0, p1, p2, p3, j / per));
    }
    var M = samples.length;
    this.points = new Array(M);
    this.lengths = new Float32Array(M + 1);
    var total = 0;
    for (var k = 0; k < M; k++) {
      this.points[k] = { x: samples[k][0], z: samples[k][1] };
    }
    for (var k2 = 0; k2 < M; k2++) {
      var a = this.points[k2], b = this.points[(k2 + 1) % M];
      this.lengths[k2] = total;
      total += Math.hypot(b.x - a.x, b.z - a.z);
    }
    this.lengths[M] = total;
    this.total = total;
    this.count = M;

    /* 切线 / 法线缓存 */
    this.tangents = new Array(M);
    this.normals = new Array(M);
    for (var t = 0; t < M; t++) {
      var p = this.points[t], prev = this.points[(t - 1 + M) % M], next = this.points[(t + 1) % M];
      var dx = next.x - prev.x, dz = next.z - prev.z;
      var l = Math.hypot(dx, dz) || 1;
      this.tangents[t] = { x: dx / l, z: dz / l };
      /* 法线：指向赛道左侧（以行进方向为准） */
      this.normals[t] = { x: dz / l, z: -dx / l };
    }

    /* 采样步长（用于快速最近点查询） */
    this._minX = Infinity; this._maxX = -Infinity; this._minZ = Infinity; this._maxZ = -Infinity;
    for (var q = 0; q < M; q++) {
      var pp = this.points[q];
      if (pp.x < this._minX) this._minX = pp.x; if (pp.x > this._maxX) this._maxX = pp.x;
      if (pp.z < this._minZ) this._minZ = pp.z; if (pp.z > this._maxZ) this._maxZ = pp.z;
    }
  }

  /* 按弧长参数取点（s 可超出总长，自动回绕） */
  Track.prototype.sample = function (s) {
    var total = this.total;
    s = ((s % total) + total) % total;
    var lo = 0, hi = this.count - 1;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (this.lengths[mid] <= s) lo = mid; else hi = mid - 1;
    }
    var i = lo, j = (i + 1) % this.count;
    var seg = this.lengths[i + 1] - this.lengths[i];
    var f = seg > 1e-6 ? (s - this.lengths[i]) / seg : 0;
    var a = this.points[i], b = this.points[j];
    var ta = this.tangents[i], tb = this.tangents[j];
    var na = this.normals[i], nb = this.normals[j];
    var tx = ta.x + (tb.x - ta.x) * f, tz = ta.z + (tb.z - ta.z) * f;
    var tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    var nx = tz, nz = -tx;
    return {
      x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f,
      tx: tx, tz: tz, nx: nx, nz: nz, s: s, idx: i
    };
  };

  /* 最近点查询：返回弧长 s、横向偏移 offset（左正右负）、到中心线距离、方向点积 */
  Track.prototype.nearest = function (x, z, hintIdx) {
    var M = this.count, best = 1e12, bestI = 0;
    var start = hintIdx == null ? 0 : hintIdx - 14, end = hintIdx == null ? M : hintIdx + 26;
    for (var n = start; n < end; n++) {
      var i = ((n % M) + M) % M;
      var p = this.points[i];
      var d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
      if (d < best) { best = d; bestI = i; }
    }
    var i2 = bestI, j2 = (i2 + 1) % M;
    var a = this.points[i2], b = this.points[j2];
    var abx = b.x - a.x, abz = b.z - a.z;
    var abLen2 = abx * abx + abz * abz || 1;
    var t = ((x - a.x) * abx + (z - a.z) * abz) / abLen2;
    t = Math.max(0, Math.min(1, t));
    var px = a.x + abx * t, pz = a.z + abz * t;
    var s = this.lengths[i2] + Math.sqrt(abLen2) * t;
    var tan = this.tangents[i2];
    var nx = tan.z, nz = -tan.x;
    var off = (x - px) * nx + (z - pz) * nz;
    return { idx: i2, s: s, x: px, z: pz, offset: off, dist: Math.abs(off), tx: tan.x, tz: tan.z, nx: nx, nz: nz };
  };

  Track.prototype.isIce = function (s) {
    var f = ((s / this.total) % 1 + 1) % 1;
    for (var i = 0; i < this.iceZones.length; i++) {
      var z = this.iceZones[i];
      if (f >= z[0] && f <= z[1]) return true;
    }
    return false;
  };

  /* 在赛道两侧放置装饰物时使用：给定弧长 s 与横向偏移 offset，返回世界坐标 */
  Track.prototype.offsetPoint = function (s, offset) {
    var p = this.sample(s);
    return { x: p.x + p.nx * offset, z: p.z + p.nz * offset, tx: p.tx, tz: p.tz, nx: p.nx, nz: p.nz };
  };

  window.SnowTracks = {
    themes: THEMES,
    defs: DEFS,
    Track: Track,
    build: function (id) {
      for (var i = 0; i < DEFS.length; i++) if (DEFS[i].id === id) return new Track(DEFS[i]);
      return new Track(DEFS[0]);
    }
  };
})();
