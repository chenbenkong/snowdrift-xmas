/* 雪夜狂飙 —— 核心玩法：车辆物理、漂移氮气、AI 对手、圈速计时、画质分级 */
(function () {
  'use strict';

  var THREE = window.THREE;

  var QUALITY = {
    low:    { level: 'low',    label: '流畅', pixelRatio: 0.7, shadows: false, shadowSize: 1024, snowCount: 0,    snowSize: 0.4,  treeDensity: 0.4, aniso: 1, note: '流畅：降低分辨率并关闭阴影与降雪，适合低配设备与集显。' },
    medium: { level: 'medium', label: '均衡', pixelRatio: 1.0, shadows: true,  shadowSize: 1024, snowCount: 900,  snowSize: 0.42, treeDensity: 0.75, aniso: 2, note: '均衡：标准分辨率，开启阴影与轻量降雪，大多数设备推荐。' },
    high:   { level: 'high',   label: '精致', pixelRatio: 1.35, shadows: true, shadowSize: 2048, snowCount: 1600, snowSize: 0.44, treeDensity: 1, aniso: 4, note: '精致：高分辨率、高质量阴影与完整装饰，适合独立显卡。' },
    ultra:  { level: 'ultra',  label: '极致', pixelRatio: 2.0, shadows: true,  shadowSize: 2048, snowCount: 2400, snowSize: 0.46, treeDensity: 1, aniso: 8, note: '极致：满分辨率与最密降雪，建议高性能显卡使用。' }
  };
  var QUALITY_ORDER = ['low', 'medium', 'high', 'ultra'];

  var AI_DRIVERS = [
    { name: '红鼻驯鹿', color: 0x2a6fd0, skill: 0.88, line: 0.35, phase: 0.4 },
    { name: '雪松骑士', color: 0x1f7a4c, skill: 0.92, line: -0.3, phase: 2.1 },
    { name: '姜饼飞侠', color: 0xe0a428, skill: 0.965, line: 0.15, phase: 4.0 }
  ];
  var PLAYER_COLOR = 0xc21f2e;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function wrapAngle(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function Game(canvas) {
    this.canvas = canvas;
    this.state = 'menu';           /* menu | countdown | racing | paused | finished */
    this.mode = 'race';
    this.qualityName = 'medium';
    this.quality = QUALITY.medium;
    this.assist = true;
    this.sensitivity = 1.0;
    this.trackId = 'town';
    this.raceTime = 0;
    this.countdown = 0;
    this.finishTimer = 0;
    this.racers = [];
    this.player = null;
    this.frame = 0;
    this.fpsAvg = 60;
    this._fpsTime = 0; this._fpsFrames = 0;
    this.lowFpsStreak = 0;
    this.autoDowngraded = false;
    this.camMode = 0;
    this.camPos = new THREE.Vector3(0, 5, 20);
    this.camLook = new THREE.Vector3();
    this.camOrbit = 0;
    this.track = null;
    this.world = null;
    this.lastCountdownNum = -1;
    this.audio = window.SnowAudio ? new window.SnowAudio() : null;
    this.callbacks = {};
    this.giftCount = 0;
    this.boostTime = 0;
    this.crashCooldown = 0;
    this.shake = 0;
  }

  Game.prototype.on = function (name, fn) { this.callbacks[name] = fn; };
  Game.prototype._emit = function (name, data) { if (this.callbacks[name]) this.callbacks[name](data); };

  /* ============ 初始化渲染器 ============ */
  Game.prototype.init = function () {
    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
    } catch (e) {
      renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false });
    }
    this.renderer = renderer;
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;
    else renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.86;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, 2000);

    /* 环境反射（程序化 PMREM，用于车漆金属感） */
    try {
      var pmrem = new THREE.PMREMGenerator(renderer);
      var envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x1a3556);
      var h = new THREE.Mesh(new THREE.SphereGeometry(20, 12, 8), new THREE.MeshBasicMaterial({ color: 0x2a4f7a, side: THREE.BackSide }));
      envScene.add(h);
      var glow = new THREE.Mesh(new THREE.SphereGeometry(4, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe2a8 }));
      glow.position.set(8, 8, 6); envScene.add(glow);
      var glow2 = new THREE.Mesh(new THREE.SphereGeometry(3, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4a5a }));
      glow2.position.set(-9, 3, -7); envScene.add(glow2);
      this.envMap = pmrem.fromScene(envScene, 0.04).texture;
      pmrem.dispose();
    } catch (e) { /* 忽略环境贴图失败 */ }

    this._buildPlayerCar();
    this.setTrack(this.trackId);
    this.applyQuality(this.qualityName, true);
    this._bindResize();
    return this;
  };

  Game.prototype._bindResize = function () {
    var self = this;
    this._onResize = function () {
      var w = window.innerWidth, h = window.innerHeight;
      self.camera.aspect = w / h;
      self.camera.updateProjectionMatrix();
      self.renderer.setSize(w, h, false);
      self._applyPixelRatio();
    };
    window.addEventListener('resize', this._onResize);
  };

  Game.prototype._buildPlayerCar = function () {
    if (this.playerCar) { this.scene.remove(this.playerCar.group); }
    this.playerCar = window.SnowCar.create({ color: PLAYER_COLOR, headlights: true, santaHat: true, shadow: true, envMap: this.envMap });
    this.playerCar.group.rotation.y = Math.PI; /* 车头朝 -Z */
    this.scene.add(this.playerCar.group);
  };

  /* ============ 赛道切换 ============ */
  Game.prototype.setTrack = function (id) {
    this.trackId = id;
    this.track = window.SnowTracks.build(id);
    this._rebuildWorld();
    /* 菜单展示用：把玩家车放到起跑线后 */
    if (this.state === 'menu') this._placeMenuCar();
  };

  Game.prototype._rebuildWorld = function () {
    if (this.world) {
      this.world._dispose();
      this.scene.remove(this.world.group);
    }
    var w = new window.SnowWorld(this.scene, this.renderer, this.quality);
    this.world = w;
    var theme = this.track.theme;
    w.setupSky(theme);
    w.setupLights(theme, this.quality);
    w.setupGround(this.track);
    w.buildTrack(this.track);
    w.buildDecorations(this.track);
    this.scene.fog = new THREE.FogExp2(theme.sky.fog, this.quality.level === 'low' ? 0.0022 : 0.0016);
  };

  Game.prototype._placeMenuCar = function () {
    var p = this.track.sample(this.track.total - 8);
    var g = this.playerCar.group;
    g.position.set(p.x, 0, p.z);
    g.rotation.y = Math.atan2(-p.tx, -p.tz);
    g.visible = true;
  };

  /* ============ 画质 ============ */
  Game.prototype.applyQuality = function (name, initial) {
    if (!QUALITY[name]) name = 'medium';
    this.qualityName = name;
    this.quality = QUALITY[name];
    this._applyPixelRatio();
    var r = this.renderer;
    r.shadowMap.enabled = this.quality.shadows;
    r.toneMappingExposure = 0.86;
    /* 重建场景装饰以匹配密度 */
    this._rebuildWorld();
    this._updateCarShadow();
    if (!initial) {
      this._emit('quality', this.quality);
    }
  };

  Game.prototype._applyPixelRatio = function () {
    var dpr = window.devicePixelRatio || 1;
    var ratio = Math.min(dpr, this.quality.pixelRatio);
    if (this.quality.level === 'low') ratio = Math.min(dpr, 0.75);
    this.renderer.setPixelRatio(ratio);
  };

  Game.prototype._updateCarShadow = function () {
    var cast = this.quality.shadows;
    if (this.playerCar) {
      this.playerCar.group.traverse(function (o) {
        if (o.isMesh && o.material && o.material.color && o.material.color.getHex() !== 0x000000) o.castShadow = cast;
      });
    }
    this.racers.forEach(function (rc) {
      if (rc.model) rc.model.group.traverse(function (o) { if (o.isMesh && o.geometry && o.geometry.type !== 'PlaneGeometry') o.castShadow = cast; });
    });
  };

  /* ============ 开赛 ============ */
  Game.prototype.prepareRace = function (mode) {
    this.mode = mode || 'race';
    this._clearRacers();
    this.racers = [];
    this.giftCount = 0;
    this.boostTime = 0;
    this.raceTime = 0;
    this.autoDowngraded = false;
    this.lowFpsStreak = 0;
    if (this.world) this.world.resetGifts();

    var track = this.track;
    var total = track.total;

    /* 玩家 */
    this.playerCar.group.visible = true;
    var p = this._makeRacer({
      name: '你', isPlayer: true, color: PLAYER_COLOR, skill: 1.0, model: this.playerCar
    });
    this.racers.push(p);
    this.player = p;

    if (this.mode === 'race') {
      for (var i = 0; i < AI_DRIVERS.length; i++) {
        var d = AI_DRIVERS[i];
        var model = window.SnowCar.create({ color: d.color, headlights: false, santaHat: true, shadow: true, envMap: this.envMap });
        this.scene.add(model.group);
        var a = this._makeRacer({ name: d.name, isPlayer: false, color: d.color, skill: d.skill, line: d.line, phase: d.phase, model: model });
        this.racers.push(a);
      }
    }

    /* 发车位：起跑线后方错位排开 */
    var grid = this.racers.length;
    for (var g = 0; g < grid; g++) {
      var r = this.racers[g];
      /* 玩家排在最后一位发车（更有超车乐趣） */
      var order = r.isPlayer ? grid - 1 : g;
      var back = 6 + order * 6.5;
      var s0 = total - back;
      var lateral = (order % 2 === 0 ? 1 : -1) * track.halfWidth * 0.34;
      var sp = track.offsetPoint(s0, lateral);
      r.x = sp.x; r.z = sp.z;
      r.ry = Math.atan2(-sp.tx, -sp.tz);
      r.vx = 0; r.vz = 0; r.vf = 0; r.vl = 0;
      var near = track.nearest(r.x, r.z, null);
      r.s = near.s; r.hint = near.idx; r.offset = near.offset;
      r.cp = Math.floor((near.s / total) * 4) % 4;
      r.cpMask = 0;
      r.started = false;
      r.lap = 0; r.lapTimes = []; r.bestLap = null; r.lapStart = 0;
      r.finished = false; r.finishTime = null;
      r.nitro = r.isPlayer ? 40 : 55;
      r.drifting = false; r.driftTime = 0; r.driftScore = 0;
      r.steer = 0; r.boosting = false; r.wrongWay = false;
      r.place = order + 1;
      r.model.group.visible = true;
      this._syncModel(r);
    }
    /* 重置当前玩家车（可能之前是菜单车） */
    this.playerCar = p.model;
    this._updateCarShadow();

    this._updateRanking();
    if (this.mode === 'race') {
      this.state = 'countdown';
      this.countdown = 3.6;
      this.lastCountdownNum = -1;
    } else {
      this.state = 'racing';
      this.raceTime = 0;
    }
    this.camOrbit = 0;
    this._emit('start', this.mode);
  };

  Game.prototype._makeRacer = function (o) {
    return {
      name: o.name, isPlayer: !!o.isPlayer, color: o.color, skill: o.skill || 1,
      line: o.line || 0, phase: o.phase || 0,
      model: o.model,
      x: 0, z: 0, ry: 0, vx: 0, vz: 0, vf: 0, vl: 0, steer: 0,
      s: 0, hint: null, offset: 0, cp: 0, cpMask: 0, started: false,
      lap: 0, lapTimes: [], bestLap: null, lapStart: 0, finished: false, finishTime: null,
      nitro: 40, drifting: false, driftTime: 0, driftScore: 0, boosting: false, wrongWay: false,
      place: 1, aiTimer: 0, aiNitro: false
    };
  };

  Game.prototype._clearRacers = function () {
    for (var i = 0; i < this.racers.length; i++) {
      var r = this.racers[i];
      if (!r.isPlayer && r.model) {
        this.scene.remove(r.model.group);
        r.model.group.traverse(function (o) {
          if (o.geometry && o.geometry.dispose) { /* 共享几何体不释放 */ }
        });
      }
    }
    this.racers = [];
  };

  /* ============ 输入 ============ */
  Game.prototype.inputForPlayer = function (dt) {
    var inp = this.input || { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false };
    return inp;
  };

  /* ============ 主循环 ============ */
  Game.prototype.tick = function (dt) {
    if (this._manual) return;
    dt = Math.min(dt, 0.05);
    var t = performance.now() / 1000;
    if (this.state === 'menu') {
      this._updateMenuCamera(dt, t);
      if (this.world) this.world.update(dt, t, this.playerCar.group.position);
      this.renderer.render(this.scene, this.camera);
      return;
    }
    if (this.state === 'paused' || this.state === 'finished') {
      if (this.state === 'finished') {
        /* 结算后车辆继续滑行并展示 */
        this.finishTimer += dt;
        this._updateRacersVisual(dt, t);
        this._updateChaseCamera(dt, true);
        if (this.world) this.world.update(dt, t, this.playerCar.group.position);
        this.renderer.render(this.scene, this.camera);
      }
      return;
    }
    if (this.state === 'countdown') {
      this.countdown -= dt;
      var num = Math.ceil(this.countdown);
      if (num !== this.lastCountdownNum) {
        this.lastCountdownNum = num;
        if (num > 0 && num <= 3) {
          this._emit('countdown', { num: num });
          if (this.audio) this.audio.countBeep();
        } else if (num <= 0) {
          this._emit('countdown', { num: 0 });
          if (this.audio) this.audio.goBeep();
        }
      }
      if (this.countdown <= 0) {
        this.state = 'racing';
        this.raceTime = 0;
        for (var i = 0; i < this.racers.length; i++) this.racers[i].lapStart = 0;
      }
      /* 倒计时期间车辆静止，相机缓慢环绕 */
      this._updateCountdownCamera(dt);
      this._updateRacersVisual(dt, t);
      if (this.world) this.world.update(dt, t, this.playerCar.group.position);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    /* racing */
    this.raceTime += dt;
    this.crashCooldown = Math.max(0, this.crashCooldown - dt);
    var input = this.input || { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false };
    for (var r = 0; r < this.racers.length; r++) {
      var rc = this.racers[r];
      if (rc.isPlayer) this._stepPlayer(rc, input, dt);
      else this._stepAI(rc, dt);
    }
    this._resolveCarCollisions(dt);
    this._updateRanking();

    /* 玩家计时完成检测 */
    if (this.player.finished && this.state === 'racing') {
      this.state = 'finished';
      this.finishTimer = 0;
      if (this.audio) this.audio.finishFanfare();
      this._emit('finish', this._resultData());
    }
    this._updateChaseCamera(dt, false);
    this._updateRacersVisual(dt, t);
    if (this.world) this.world.update(dt, t, this.playerCar.group.position);
    this._updateAudio(dt);

    /* 自动帧率优化 */
    this._fpsTime += dt; this._fpsFrames++;
    if (this._fpsTime >= 1.0) {
      var fps = this._fpsFrames / this._fpsTime;
      this.fpsAvg = fps;
      this._fpsTime = 0; this._fpsFrames = 0;
      if (this.state === 'racing' && !this.autoDowngraded) {
        if (fps < 27) this.lowFpsStreak++; else this.lowFpsStreak = Math.max(0, this.lowFpsStreak - 1);
        if (this.lowFpsStreak >= 3) {
          var idx = QUALITY_ORDER.indexOf(this.qualityName);
          if (idx > 0) {
            this.autoDowngraded = true;
            this.applyQuality(QUALITY_ORDER[idx - 1], false);
            this._emit('autodowngrade', this.quality);
          }
        }
      }
    }
    this.renderer.render(this.scene, this.camera);
  };

  /* ============ 物理步进（玩家） ============ */
  Game.prototype._stepPlayer = function (r, input, dt) {
    if (r.finished) { this._stepPlayerCoast(r, dt); return; }
    var track = this.track, hw = track.halfWidth;
    var fx = -Math.sin(r.ry), fz = -Math.cos(r.ry);
    var rx = Math.cos(r.ry), rz = -Math.sin(r.ry);
    var vf = r.vx * fx + r.vz * fz;
    var vl = r.vx * rx + r.vz * rz;

    var throttle = input.throttle ? 1 : 0;
    var brake = input.brake ? 1 : 0;
    var steerIn = input.steer || 0;
    var ice = track.isIce(r.s);
    var baseMax = 56 * (ice ? 0.94 : 1);
    var assist = this.assist;

    /* 氮气 */
    var wantBoost = !!input.nitro && r.nitro > 1 && vf > 2 && !brake;
    if (wantBoost) {
      if (!r.boosting) { if (this.audio) this.audio.boostSound(); }
      r.boosting = true;
      r.nitro = Math.max(0, r.nitro - 25 * dt);
      if (r.nitro <= 0) r.boosting = false;
    } else {
      r.boosting = false;
    }
    var maxV = baseMax * (r.boosting ? 1.27 : 1);

    /* 纵向加速度 */
    if (throttle && !r.boosting) {
      var acc = 17.5 * (ice ? 0.72 : 1) * (assist ? 1.04 : 1);
      vf += acc * dt * (1 - clamp(vf / maxV, 0, 1) * 0.82);
    }
    if (r.boosting) {
      vf += 24 * dt * (1 - clamp(vf / maxV, 0, 1) * 0.7);
    }
    if (brake) {
      if (vf > 0.4) vf -= 36 * dt * (ice ? 0.6 : 1);
      else vf = Math.max(vf - 14 * dt, -12);
    }
    /* 阻力 */
    var drag = 0.12 + (ice ? -0.04 : 0);
    vf -= vf * drag * dt + Math.sign(vf) * vf * vf * 0.00028 * dt;
    if (!throttle && !brake) vf -= Math.sign(vf) * 1.6 * dt;
    if (vf > maxV) vf = maxV + (vf - maxV) * Math.pow(0.02, dt);
    if (vf < -12) vf = -12;

    /* 转向 */
    var targetSteer = clamp(steerIn, -1, 1) * this.sensitivity;
    if (assist) targetSteer = clamp(targetSteer, -1, 1);
    r.steer += clamp(targetSteer - r.steer, -7 * dt, 7 * dt);
    var speedFactor = clamp(Math.abs(vf) / 13, 0, 1) * (1 - 0.42 * clamp(Math.abs(vf) / baseMax, 0, 1));
    var driftHeld = !!input.drift && Math.abs(vf) > 12;
    var yawRate = r.steer * 2.35 * speedFactor;
    if (driftHeld) yawRate *= 1.55;
    if (vf < 0) yawRate = -yawRate;
    r.ry += yawRate * dt;

    /* 横向抓地 */
    var grip = driftHeld ? 1.45 : (ice ? 3.0 : (assist ? 9.5 : 7.5));
    if (brake && Math.abs(vf) > 20) grip *= 0.6;
    vl *= Math.exp(-grip * dt);
    /* 漂移时给一点侧滑冲量，让甩尾更明显 */
    if (driftHeld) vl += -r.steer * Math.abs(vf) * 0.55 * dt;

    /* 漂移判定 & 氮气积累 */
    r.drifting = driftHeld && Math.abs(vf) > 14 && Math.abs(vl) > 1.6;
    if (r.drifting) {
      r.driftTime += dt;
      r.driftScore += dt * (8 + Math.abs(vl) * 2.5);
      if (!r.boosting) r.nitro = Math.min(100, r.nitro + 16 * dt);
      if (!this._driftToastShown) { this._driftToastShown = true; this._emit('driftstart', true); }
    } else {
      r.driftTime = 0;
      this._driftToastShown = false;
    }

    /* 重建速度 */
    r.vx = fx * vf + rx * vl; r.vz = fz * vf + rz * vl;
    r.x += r.vx * dt; r.z += r.vz * dt;
    r.vf = vf; r.vl = vl;

    /* 赛道边界 */
    this._trackBounds(r, dt);
    /* 最近点 / 进度 */
    this._progress(r, dt);

    /* 礼物拾取 */
    if (this.world && this.world.giftMeshes) {
      for (var i = 0; i < this.world.giftMeshes.length; i++) {
        var gm = this.world.giftMeshes[i];
        if (!gm.active) continue;
        var dx = gm.mesh.position.x - r.x, dz = gm.mesh.position.z - r.z;
        if (dx * dx + dz * dz < 2.6 * 2.6) {
          gm.active = false; gm.mesh.visible = false;
          r.nitro = Math.min(100, r.nitro + 35);
          this.giftCount++;
          var boost = 1.0;
          r.vx += fx * 8; r.vz += fz * 8;
          if (this.audio) this.audio.giftChime();
          this._emit('gift', { nitro: 35 });
        }
      }
    }
  };

  Game.prototype._stepPlayerCoast = function (r, dt) {
    r.vx *= Math.exp(-0.6 * dt); r.vz *= Math.exp(-0.6 * dt);
    r.x += r.vx * dt; r.z += r.vz * dt;
    this._trackBounds(r, dt);
    this._progress(r, dt);
  };

  Game.prototype._trackBounds = function (r, dt) {
    var track = this.track, hw = track.halfWidth;
    var near = track.nearest(r.x, r.z, r.hint);
    r.hint = near.idx;
    var limit = hw - 1.05;
    if (Math.abs(near.offset) > limit) {
      var over = Math.abs(near.offset) - limit;
      var sgn = Math.sign(near.offset);
      r.x -= near.nx * sgn * over;
      r.z -= near.nz * sgn * over;
      var vn = r.vx * near.nx + r.vz * near.nz;
      if (vn * sgn > 0) {
        r.vx -= near.nx * vn; r.vz -= near.nz * vn;
        var impact = Math.abs(vn);
        if (impact > 3) {
          r.vx *= 0.88; r.vz *= 0.88;
          if (r.isPlayer && this.crashCooldown <= 0) {
            this.crashCooldown = 0.25;
            this.shake = Math.min(1, impact / 25);
            if (this.audio) this.audio.crash();
            this._emit('crash', impact);
          }
        }
      }
      /* 摩擦减速 */
      r.vx *= Math.exp(-0.5 * dt); r.vz *= Math.exp(-0.5 * dt);
    }
  };

  /* 进度、检查点、圈数 */
  Game.prototype._progress = function (r, dt) {
    var track = this.track, total = track.total;
    var near = track.nearest(r.x, r.z, r.hint);
    r.hint = near.idx;
    r.s = near.s; r.offset = near.offset;

    var fx = -Math.sin(r.ry), fz = -Math.cos(r.ry);
    var dot = fx * near.tx + fz * near.tz;
    r.wrongWay = dot < -0.35 && Math.hypot(r.vx, r.vz) > 4;

    if (this.mode !== 'race') return;

    var newCp = Math.floor((near.s / total) * 4) % 4;
    if (newCp !== r.cp) {
      var old = r.cp;
      r.cp = newCp;
      if (newCp === 0 && old === 3) {
        /* 正向越线 */
        if (r.started) {
          if ((r.cpMask & 0b1110) === 0b1110) {
            /* 有效完成一圈 */
            var lapTime = this.raceTime - r.lapStart;
            r.lapStart = this.raceTime;
            r.lapTimes.push(lapTime);
            if (r.bestLap == null || lapTime < r.bestLap) r.bestLap = lapTime;
            r.lap++;
            if (r.isPlayer) this._emit('lap', { lap: r.lap, lapTime: lapTime, best: r.bestLap, total: track.laps });
            if (r.lap >= track.laps) {
              r.finished = true;
              r.finishTime = this.raceTime;
            }
          }
          r.cpMask = 0;
        } else {
          r.started = true;
          r.cpMask = 0;
          r.lapStart = 0;
        }
      } else if (newCp === (old + 1) % 4) {
        r.cpMask |= (1 << newCp);
      }
      /* 反向越线忽略 */
    }
  };

  /* ============ AI ============ */
  Game.prototype._stepAI = function (r, dt) {
    if (r.finished) { this._stepPlayerCoast(r, dt); return; }
    var track = this.track, hw = track.halfWidth, total = track.total;
    var near = track.nearest(r.x, r.z, r.hint);
    r.hint = near.idx; r.s = near.s; r.offset = near.offset;

    var fx = -Math.sin(r.ry), fz = -Math.cos(r.ry);
    var rx = Math.cos(r.ry), rz = -Math.sin(r.ry);
    var vf = r.vx * fx + r.vz * fz;
    var vl = r.vx * rx + r.vz * rz;

    var speed = Math.abs(vf);
    var lookAhead = 9 + speed * 0.34;
    var target = track.sample(near.s + lookAhead);
    /* 走线偏移（避免所有车挤在中心） */
    var lineOff = Math.sin((near.s / total) * Math.PI * 6 + r.phase) * hw * r.line;
    var tx = target.x + target.nx * lineOff;
    var tz = target.z + target.nz * lineOff;
    var desired = Math.atan2(-(tx - r.x), -(tz - r.z));
    var diff = wrapAngle(desired - r.ry);

    /* 弯道预判：前方切线夹角 */
    var ahead1 = track.sample(near.s + 8 + speed * 0.18);
    var ahead2 = track.sample(near.s + 26 + speed * 0.4);
    var curve = ahead1.tx * ahead2.tx + ahead1.tz * ahead2.tz; /* 1 直道，越小弯越急 */
    var targetSpeed = 56 * r.skill * (0.72 + 0.28 * clamp(curve, 0, 1));
    /* 车辆在偏移过大时向中间修正 */
    if (Math.abs(near.offset) > hw * 0.55) targetSpeed *= 0.92;

    var steerIn = clamp(diff * 2.6, -1, 1);
    var throttle = vf < targetSpeed ? 1 : 0;
    var brake = vf > targetSpeed + 7 ? 1 : 0;
    var driftHeld = Math.abs(diff) > 0.3 && speed > 24;
    /* 氮气：直道且氮气充足时使用 */
    var wantBoost = r.nitro > 30 && curve > 0.86 && speed > 22 && !brake;
    if (wantBoost) {
      r.nitro = Math.max(0, r.nitro - 22 * dt);
      r.boosting = true;
    } else {
      r.boosting = false;
    }
    if (driftHeld) r.nitro = Math.min(100, r.nitro + 11 * dt);

    var ice = track.isIce(near.s);
    var maxV = 56 * r.skill * (ice ? 0.94 : 1) * (r.boosting ? 1.24 : 1);

    if (throttle) vf += 19 * dt * (1 - clamp(vf / maxV, 0, 1) * 0.82);
    if (r.boosting) vf += 24 * dt * (1 - clamp(vf / maxV, 0, 1) * 0.72);
    if (brake) vf -= 26 * dt;
    vf -= vf * 0.12 * dt + Math.sign(vf) * vf * vf * 0.00026 * dt;
    if (vf > maxV) vf = maxV + (vf - maxV) * Math.pow(0.02, dt);

    r.steer += clamp(steerIn - r.steer, -8 * dt, 8 * dt);
    var speedFactor = clamp(speed / 13, 0, 1) * (1 - 0.42 * clamp(speed / 56, 0, 1));
    var yawRate = r.steer * 2.35 * speedFactor * (driftHeld ? 1.5 : 1);
    r.ry += yawRate * dt;

    var grip = driftHeld ? 1.8 : (ice ? 3.2 : 8.5);
    vl *= Math.exp(-grip * dt);
    if (driftHeld) vl += -r.steer * speed * 0.5 * dt;

    r.vx = fx * vf + rx * vl; r.vz = fz * vf + rz * vl;
    r.x += r.vx * dt; r.z += r.vz * dt;
    r.vf = vf; r.vl = vl; r.drifting = driftHeld;
    this._trackBounds(r, dt);
    this._progress(r, dt);
  };

  Game.prototype._resolveCarCollisions = function (dt) {
    var rs = this.racers;
    for (var i = 0; i < rs.length; i++) {
      for (var j = i + 1; j < rs.length; j++) {
        var a = rs[i], b = rs[j];
        var dx = b.x - a.x, dz = b.z - a.z;
        var d2 = dx * dx + dz * dz;
        var minD = 2.35;
        if (d2 < minD * minD && d2 > 1e-6) {
          var d = Math.sqrt(d2);
          var push = (minD - d) * 0.5;
          var nx = dx / d, nz = dz / d;
          a.x -= nx * push; a.z -= nz * push;
          b.x += nx * push; b.z += nz * push;
          /* 交换法向速度分量 */
          var av = a.vx * nx + a.vz * nz;
          var bv = b.vx * nx + b.vz * nz;
          if (av - bv > 0) {
            var imp = (av - bv) * 0.65;
            a.vx -= nx * imp; a.vz -= nz * imp;
            b.vx += nx * imp; b.vz += nz * imp;
            if ((a.isPlayer || b.isPlayer) && this.crashCooldown <= 0 && imp > 2.5) {
              this.crashCooldown = 0.3; this.shake = 0.5;
              if (this.audio) this.audio.crash();
              this._emit('crash', imp);
            }
          }
        }
      }
    }
  };

  Game.prototype._updateRanking = function () {
    var total = this.track.total;
    var rs = this.racers;
    rs.forEach(function (r) {
      r.progress = r.lap * total + r.s + (r.finished ? total : 0);
    });
    var sorted = rs.slice().sort(function (a, b) {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    sorted.forEach(function (r, i) { r.place = i + 1; });
    this.ranking = sorted;
  };

  Game.prototype._resultData = function () {
    var p = this.player;
    return {
      rank: p.place, total: this.racers.length,
      time: p.finishTime != null ? p.finishTime : this.raceTime,
      bestLap: p.bestLap, lapTimes: p.lapTimes.slice(),
      trackId: this.trackId, trackName: this.track.name,
      gifts: this.giftCount, driftScore: p.driftScore
    };
  };

  /* ============ 模型同步 ============ */
  Game.prototype._syncModel = function (r) {
    var g = r.model.group;
    g.position.set(r.x, 0, r.z);
    g.rotation.y = r.ry;
    r.model.update(r.vf || 0, r.steer);
    if (r.model.light) r.model.light.intensity = r.isPlayer ? 1.6 : 0;
  };

  Game.prototype._updateRacersVisual = function (dt, t) {
    for (var i = 0; i < this.racers.length; i++) {
      var r = this.racers[i];
      var g = r.model.group;
      g.position.set(r.x, 0, r.z);
      g.rotation.y = r.ry;
      /* 车身随速度轻微俯仰 / 转向倾斜 */
      var roll = clamp((r.vl || 0) * 0.012, -0.09, 0.09) + r.steer * clamp(Math.abs(r.vf || 0) / 56, 0, 1) * 0.05;
      g.rotation.z = lerp(g.rotation.z, roll, 1 - Math.exp(-8 * dt));
      r.model.update(r.vf || 0, r.steer);
    }
  };

  /* ============ 相机 ============ */
  Game.prototype._updateMenuCamera = function (dt, t) {
    var car = this.playerCar.group.position;
    this.camOrbit += dt * 0.16;
    var ang = this.camOrbit + 0.6;
    var rad = 10.5;
    var cx = car.x + Math.sin(ang) * rad;
    var cz = car.z + Math.cos(ang) * rad;
    var cy = 3.4 + Math.sin(t * 0.3) * 0.35;
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(car.x, 1.0, car.z);
    this.camera.fov = this._wideFov(50); this.camera.updateProjectionMatrix();
  };

  Game.prototype._updateCountdownCamera = function (dt) {
    var p = this.player;
    var fx = -Math.sin(p.ry), fz = -Math.cos(p.ry);
    var rx = Math.cos(p.ry), rz = -Math.sin(p.ry);
    this.camOrbit += dt;
    /* 从车头斜前方环绕到车尾正后方 */
    var ang = Math.min(1, this.camOrbit / 2.6) * Math.PI;
    var radius = 12.5;
    var side = Math.sin(ang) * radius;
    var back = Math.cos(ang) * radius;
    var px = p.x + fx * back + rx * side;
    var pz = p.z + fz * back + rz * side;
    var y = 3.6 + Math.sin(ang) * 1.2;
    this.camera.position.set(px, y, pz);
    this.camera.lookAt(p.x, 1.1, p.z);
    this.camera.fov = this._wideFov(58); this.camera.updateProjectionMatrix();
    /* 环绕结束时对齐追尾相机起点 */
    if (ang >= Math.PI * 0.98) {
      this.camPos.set(px, y, pz);
    }
  };

  Game.prototype._wideFov = function (base) {
    var a = this.camera.aspect;
    if (a >= 1.25) return base;
    /* 竖屏：放大垂直视角，保持水平视野 */
    var rad = base * Math.PI / 180;
    var h = 2 * Math.atan(Math.tan(rad / 2) * (1.25 / a));
    return Math.min(108, h * 180 / Math.PI);
  };

  Game.prototype._updateChaseCamera = function (dt, afterFinish) {
    var p = this.player;
    var fx = -Math.sin(p.ry), fz = -Math.cos(p.ry);
    var speedRatio = clamp(Math.abs(p.vf || 0) / 56, 0, 1.3);
    var portrait = this.camera.aspect < 1.0;
    var dist = (portrait ? 10.5 : 8.6) + speedRatio * 1.6;
    var height = (portrait ? 4.8 : 3.9) + speedRatio * 0.4;
    var desiredX = p.x - fx * dist;
    var desiredZ = p.z - fz * dist;
    var k = 1 - Math.exp(-6.5 * dt);
    this.camPos.x = lerp(this.camPos.x, desiredX, k);
    this.camPos.z = lerp(this.camPos.z, desiredZ, k);
    this.camPos.y = lerp(this.camPos.y, height, k);
    /* 震动 */
    var shakeX = 0, shakeY = 0;
    if (this.shake > 0.001) {
      this.shake *= Math.exp(-6 * dt);
      shakeX = (Math.random() - 0.5) * this.shake * 0.5;
      shakeY = (Math.random() - 0.5) * this.shake * 0.4;
    }
    this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
    var lookX = p.x + fx * (6 + speedRatio * 4);
    var lookZ = p.z + fz * (6 + speedRatio * 4);
    this.camera.lookAt(lookX, 1.15, lookZ);
    var fov = this._wideFov(60) + speedRatio * 12 + (p.boosting ? 6 : 0);
    this.camera.fov = lerp(this.camera.fov, fov, 1 - Math.exp(-5 * dt));
    this.camera.updateProjectionMatrix();
  };

  /* ============ 音频 ============ */
  Game.prototype._updateAudio = function (dt) {
    if (!this.audio) return;
    var p = this.player;
    var speed01 = clamp(Math.abs(p.vf || 0) / 56, 0, 1);
    var thr = this.input ? (this.input.throttle ? 1 : 0) : 0;
    this.audio.updateEngine(speed01, thr, p.boosting, this.state === 'racing' || this.state === 'countdown');
  };

  Game.prototype.pause = function () {
    if (this.state === 'racing' || this.state === 'countdown') {
      this._prevState = this.state;
      this.state = 'paused';
      if (this.audio) this.audio.stopEngine();
    }
  };
  Game.prototype.resume = function () {
    if (this.state === 'paused') {
      this.state = this._prevState || 'racing';
      if (this.audio) this.audio.resume();
    }
  };

  Game.prototype.quitToMenu = function () {
    this.state = 'menu';
    this._clearRacers();
    this.racers = []; this.player = null;
    if (this.world) this.world.resetGifts();
    this._placeMenuCar();
    if (this.audio) this.audio.stopEngine();
  };

  Game.prototype.restart = function () {
    if (this.audio) this.audio.resume();
    this.prepareRace(this.mode);
  };

  Game.prototype.resetPlayerToTrack = function () {
    var p = this.player;
    if (!p || this.state !== 'racing') return;
    var near = this.track.nearest(p.x, p.z, p.hint);
    var sp = this.track.sample(near.s);
    p.x = sp.x; p.z = sp.z; p.ry = Math.atan2(-sp.tx, -sp.tz);
    p.vx = 0; p.vz = 0; p.vf = 0; p.vl = 0;
    this._emit('reset', true);
  };

  window.SnowGame = { Game: Game, QUALITY: QUALITY, QUALITY_ORDER: QUALITY_ORDER };
})();
