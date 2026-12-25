/* 雪夜狂飙 —— 界面控制、输入与主循环 */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }
  function fmtTime(ms) {
    if (ms == null || !isFinite(ms)) return '--:--.---';
    var t = Math.max(0, ms);
    var m = Math.floor(t / 60000);
    var s = Math.floor((t % 60000) / 1000);
    var mil = Math.floor(t % 1000);
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + String(mil).padStart(3, '0');
  }
  function fmtLap(sec) {
    if (sec == null || !isFinite(sec)) return '--:--.---';
    return fmtTime(sec * 1000);
  }
  function loadBest() {
    try { return JSON.parse(localStorage.getItem('snowdrift-xmas-best-v1') || '{}') || {}; } catch (e) { return {}; }
  }
  function saveBest(obj) {
    try { localStorage.setItem('snowdrift-xmas-best-v1', JSON.stringify(obj)); } catch (e) { /* 忽略 */ }
  }
  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem('snowdrift-xmas-prefs-v1') || '{}') || {}; } catch (e) { return {}; }
  }
  function savePrefs(obj) {
    try { localStorage.setItem('snowdrift-xmas-prefs-v1', JSON.stringify(obj)); } catch (e) { /* 忽略 */ }
  }

  var prefs = loadPrefs();
  var bests = loadBest();
  var canvas = $('view');
  var game = null;
  var toastTimer = null;
  var lastLapChips = [];

  function toast(msg, ms) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, ms || 2200);
  }

  function setState(s) {
    document.body.dataset.state = s;
    $('menu').hidden = s !== 'menu';
    $('hud').hidden = !(s === 'racing' || s === 'countdown' || s === 'paused');
    $('pause').hidden = s !== 'paused';
    $('result').hidden = s !== 'finished';
  }

  /* ============ 启动 ============ */
  var loadSteps = [
    '正在唤醒雪夜引擎…',
    '正在铺洒赛道积雪…',
    '正在点亮圣诞彩灯…',
    '正在组装圣诞跑车…',
    '准备就绪，圣诞快乐！'
  ];
  function setLoading(step) {
    var pct = Math.round((step / (loadSteps.length - 1)) * 100);
    $('loadingFill').style.width = pct + '%';
    $('loadingText').textContent = loadSteps[step];
  }

  function boot() {
    setLoading(0);
    setTimeout(function () {
      setLoading(1);
      game = new window.SnowGame.Game(canvas);
      game.trackId = prefs.track && window.SnowTracks.defs.some(function (d) { return d.id === prefs.track; }) ? prefs.track : 'town';
      game.qualityName = prefs.quality || 'medium';
      if (!window.SnowGame.QUALITY[game.qualityName]) game.qualityName = 'medium';
      game.assist = prefs.assist !== 'off';
      game.sensitivity = prefs.sensitivity || 1.0;
      setLoading(2);
      setTimeout(function () {
        try {
          game.init();
        } catch (err) {
          $('loadingText').textContent = '启动失败：当前浏览器可能不支持 3D 图形加速，请更新浏览器后重试。';
          window.__snowError = String(err && err.stack || err);
          return;
        }
        game.audio.setVolume(prefs.volume != null ? prefs.volume : 0.7);
        game.audio.setEnabled(prefs.sound !== false);
        setLoading(3);
        setTimeout(function () {
          setLoading(4);
          bindUI();
          refreshMenu();
          setState('menu');
          setTimeout(function () {
            $('loading').classList.add('fade');
            setTimeout(function () { $('loading').hidden = true; }, 650);
          }, 350);
          window.__snowReady = true;
          window.__game = game;
          last = performance.now();
          requestAnimationFrame(loop);
        }, 180);
      }, 120);
    }, 160);
  }

  /* ============ 菜单 ============ */
  function refreshMenu() {
    /* 赛道选择 */
    var picker = $('trackPicker');
    picker.innerHTML = '';
    window.SnowTracks.defs.forEach(function (d) {
      var b = document.createElement('button');
      b.className = 'pick' + (d.id === game.trackId ? ' is-active' : '');
      b.type = 'button';
      b.dataset.track = d.id;
      b.innerHTML = '<b>' + d.name + '</b><small>' + d.desc + '</small>';
      b.addEventListener('click', function () {
        if (game.trackId === d.id) return;
        game.setTrack(d.id);
        prefs.track = d.id; savePrefs(prefs);
        refreshMenu();
      });
      picker.appendChild(b);
    });
    /* 最佳纪录 */
    var b = bests[game.trackId];
    $('bestTime').textContent = b ? fmtLap(b.time) + ' · 最快单圈 ' + fmtLap(b.bestLap) : '暂无纪录';
    /* 画质与辅助 */
    $('selQuality').value = game.qualityName;
    $('selAssist').value = game.assist ? 'on' : 'off';
    $('qualityNote').textContent = game.quality.note;
    $('pauseQuality').value = game.qualityName;
    $('pauseAssist').value = game.assist ? 'on' : 'off';
    $('pauseVolume').value = Math.round((prefs.volume != null ? prefs.volume : 0.7) * 100);
    $('pauseVolumeVal').textContent = $('pauseVolume').value + '%';
    $('pauseSens').value = Math.round(game.sensitivity * 100);
    $('pauseSensVal').textContent = $('pauseSens').value + '%';
    /* 模式描述 */
    $('modeDesc').textContent = game.mode === 'race'
      ? '与三位圣诞对手同场竞速，三圈定胜负。'
      : '没有对手与圈数限制，在雪夜中自由漂移、积攒氮气。';
    document.querySelectorAll('.tab').forEach(function (t) {
      var on = t.dataset.mode === game.mode;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $('btnSound').classList.toggle('off', prefs.sound === false);
  }

  function bindUI() {
    /* 模式切换 */
    document.querySelectorAll('.tab').forEach(function (t) {
      t.addEventListener('click', function () {
        game.mode = t.dataset.mode;
        refreshMenu();
      });
    });
    /* 画质 / 辅助 */
    $('selQuality').addEventListener('change', function () {
      game.applyQuality(this.value, false);
      prefs.quality = this.value; savePrefs(prefs);
      $('qualityNote').textContent = game.quality.note;
      $('pauseQuality').value = game.qualityName;
    });
    $('pauseQuality').addEventListener('change', function () {
      game.applyQuality(this.value, false);
      prefs.quality = this.value; savePrefs(prefs);
      $('selQuality').value = game.qualityName;
      $('qualityNote').textContent = game.quality.note;
    });
    $('selAssist').addEventListener('change', function () {
      game.assist = this.value === 'on';
      prefs.assist = this.value; savePrefs(prefs);
      $('pauseAssist').value = this.value;
    });
    $('pauseAssist').addEventListener('change', function () {
      game.assist = this.value === 'on';
      prefs.assist = this.value; savePrefs(prefs);
      $('selAssist').value = this.value;
    });
    $('pauseVolume').addEventListener('input', function () {
      prefs.volume = this.value / 100; savePrefs(prefs);
      $('pauseVolumeVal').textContent = this.value + '%';
      game.audio.setVolume(prefs.volume);
    });
    $('pauseSens').addEventListener('input', function () {
      game.sensitivity = this.value / 100;
      prefs.sensitivity = game.sensitivity; savePrefs(prefs);
      $('pauseSensVal').textContent = this.value + '%';
    });

    /* 开始 */
    $('btnStart').addEventListener('click', function () { startRace(); });
    $('btnAgain').addEventListener('click', function () { setState(game.state); game.restart(); });
    $('btnRestart').addEventListener('click', function () { game.restart(); setState(game.state); });
    $('btnResume').addEventListener('click', function () { game.resume(); setState(game.state); });
    $('btnQuit').addEventListener('click', function () { game.quitToMenu(); setState('menu'); refreshMenu(); });
    $('btnResultMenu').addEventListener('click', function () { game.quitToMenu(); setState('menu'); refreshMenu(); });

    /* 顶部按钮 */
    $('btnSound').addEventListener('click', function () {
      prefs.sound = !(prefs.sound !== false);
      savePrefs(prefs);
      game.audio.setEnabled(prefs.sound);
      refreshMenu();
      toast(prefs.sound ? '音效已开启' : '音效已静音');
    });
    $('btnFullscreen').addEventListener('click', function () {
      if (!document.fullscreenElement) { if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen(); }
      else if (document.exitFullscreen) document.exitFullscreen();
    });
    $('btnHelp').addEventListener('click', function () { $('help').hidden = false; });
    $('btnHelpClose').addEventListener('click', function () { $('help').hidden = true; });

    /* 游戏事件 */
    game.on('start', function () {
      setState(game.state);
      lastLapChips = [];
      $('lapChips').innerHTML = '';
      $('hudEvent').hidden = true;
      $('hudWrong').hidden = true;
      $('hudHint').textContent = game.mode === 'race' ? '按住 W 或 ↑ 起步' : '按住 W 或 ↑ 出发，空格漂移';
      $('hudHint').style.opacity = '1';
      $('hudNitroHint').textContent = '蓄满后按 Shift 喷射';
      $('hudDrift').textContent = '漂移';
      $('hudSurface').textContent = '雪地';
      $('hudCombo').textContent = '';
      $('hudCountdown').hidden = true;
    });
    game.on('countdown', function (d) {
      var el = $('hudCountdown');
      el.hidden = false;
      el.classList.toggle('go', d.num <= 0);
      el.textContent = d.num > 0 ? String(d.num) : '出发！';
      /* 重新触发动画 */
      el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
      if (d.num <= 0) setTimeout(function () { el.hidden = true; }, 850);
    });
    game.on('lap', function (d) {
      if (d.lap >= d.total) return;
      $('hudEvent').hidden = false;
      $('hudEvent').textContent = '完成第 ' + d.lap + ' 圈 · ' + fmtLap(d.lapTime);
      $('hudEvent').style.animation = 'none'; void $('hudEvent').offsetWidth; $('hudEvent').style.animation = '';
      setTimeout(function () { $('hudEvent').hidden = true; }, 2400);
      if (game.audio) game.audio.lapChime();
      addLapChip(d.lapTime, d.best === d.lapTime);
    });
    game.on('gift', function (d) {
      $('hudEvent').hidden = false;
      $('hudEvent').textContent = '礼物盒！氮气 +' + d.nitro;
      $('hudEvent').style.animation = 'none'; void $('hudEvent').offsetWidth; $('hudEvent').style.animation = '';
      setTimeout(function () { $('hudEvent').hidden = true; }, 1400);
    });
    game.on('driftstart', function () {
      $('hudNitroHint').textContent = '漂移中… 氮气持续积攒';
    });
    game.on('autodowngrade', function (q) {
      prefs.quality = game.qualityName; savePrefs(prefs);
      $('selQuality').value = game.qualityName; $('pauseQuality').value = game.qualityName;
      $('qualityNote').textContent = q.note;
      toast('检测到帧率偏低，已自动降低画质为「' + q.label + '」');
    });
    game.on('quality', function (q) {
      $('qualityNote').textContent = q.note;
      toast('画质已切换为「' + q.label + '」');
    });
    game.on('finish', function (d) {
      setState('finished');
      showResult(d);
    });

    /* 键盘 */
    window.addEventListener('keydown', function (e) {
      var k = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(k) >= 0) e.preventDefault();
      if (e.repeat) return;
      game.audio.resume();
      if (k === 'Escape' || k === 'KeyP') {
        if (!$('help').hidden) { $('help').hidden = true; return; }
        if (game.state === 'racing' || game.state === 'countdown') { game.pause(); setState('paused'); }
        else if (game.state === 'paused') { game.resume(); setState(game.state); }
        return;
      }
      if (game.state === 'menu') {
        if (k === 'Enter' && $('help').hidden) startRace();
        return;
      }
      if (game.state === 'racing') {
        if (k === 'KeyR') game.resetPlayerToTrack();
        if (k === 'KeyM') { $('btnSound').click(); }
        if (k === 'KeyF') { $('btnFullscreen').click(); }
      }
    });
    window.addEventListener('keyup', function () { /* 输入在循环中实时读取 */ });

    /* 触屏 */
    if ('ontouchstart' in window || navigator.maxTouchPoints > 0) { document.body.classList.add('touch-mode'); $('touch').hidden = false; }
    var touchState = { left: false, right: false, gas: false, brake: false, drift: false, nitro: false };
    document.querySelectorAll('#touch button').forEach(function (b) {
      var key = b.dataset.key;
      function down(e) { e.preventDefault(); touchState[key] = true; b.classList.add('active'); game.audio.resume(); }
      function up(e) { e.preventDefault(); touchState[key] = false; b.classList.remove('active'); }
      b.addEventListener('pointerdown', down);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('pointerleave', up);
    });
    game._touchState = touchState;

    /* 首次交互解锁音频 */
    var unlock = function () {
      if (game.audio) {
        game.audio.resume();
        if (game.audio.ensure()) {
          game.audio.startEngine();
          game.audio.startMusic();
        }
      }
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  function addLapChip(sec, isBest) {
    var chips = $('lapChips');
    var el = document.createElement('span');
    el.className = 'lap-chip' + (isBest ? ' best' : '');
    el.textContent = '第 ' + (chips.children.length + 1) + ' 圈 ' + fmtLap(sec);
    chips.appendChild(el);
  }

  function startRace() {
    game.audio.resume();
    game.prepareRace(game.mode);
    setState(game.state);
    if (game.audio) { game.audio.startEngine(); game.audio.startMusic(); }
  }

  function showResult(d) {
    var best = bests[d.trackId];
    var isRecord = !best || d.time < best.time;
    var recText = '未刷新';
    if (isRecord) {
      bests[d.trackId] = { time: d.time, bestLap: d.bestLap };
      saveBest(bests);
      recText = '新纪录！';
    } else {
      recText = fmtLap(best.time);
    }
    var titles = { 1: '冠军！圣诞快乐', 2: '亚军', 3: '季军', 4: '完赛' };
    if (d.total <= 1) titles[1] = '完赛！圣诞快乐';
    $('resultTitle').textContent = titles[d.rank] || '完赛';
    $('resultSub').textContent = d.trackName + ' · ' + (game.mode === 'race' ? '环道竞速' : '自由漂移');
    $('resultRank').textContent = d.total > 1 ? '第 ' + d.rank + ' 名' : '自由练习';
    $('resultTime').textContent = fmtLap(d.time);
    $('resultBest').textContent = fmtLap(d.bestLap);
    $('resultRecord').textContent = recText;
    $('resultRecord').classList.toggle('record', isRecord);
    $('resultStar').textContent = d.rank === 1 ? '★' : (d.rank === 2 ? '★' : '❄');
    var laps = $('resultLaps');
    laps.innerHTML = '';
    d.lapTimes.forEach(function (lt, i) {
      var s = document.createElement('span');
      s.textContent = '第 ' + (i + 1) + ' 圈 ' + fmtLap(lt);
      if (lt === d.bestLap) s.className = 'best';
      laps.appendChild(s);
    });
  }

  /* ============ 输入采集 ============ */
  var keys = {};
  function readInput() {
    window.addEventListener('keydown', function (e) { keys[e.code] = true; });
    window.addEventListener('keyup', function (e) { keys[e.code] = false; });
    window.addEventListener('blur', function () { keys = {}; });
  }
  readInput();

  function collectInput() {
    var t = game._touchState || {};
    var steer = 0;
    if (keys.KeyA || keys.ArrowLeft || t.left) steer -= 1;
    if (keys.KeyD || keys.ArrowRight || t.right) steer += 1;
    game.input = {
      throttle: (keys.KeyW || keys.ArrowUp || t.gas) ? 1 : 0,
      brake: (keys.KeyS || keys.ArrowDown || t.brake) ? 1 : 0,
      steer: steer,
      drift: !!(keys.Space || t.drift),
      nitro: !!(keys.ShiftLeft || keys.ShiftRight || t.nitro)
    };
  }

  /* ============ HUD 刷新 ============ */
  var hudEls = {};
  function cacheHud() {
    ['hudRank', 'hudRankTotal', 'hudLap', 'hudCheckpoint', 'hudTimer', 'hudBest', 'hudSpeed', 'hudNitro', 'hudNitroHint',
      'hudDrift', 'hudSurface', 'hudCombo', 'hudWrong', 'hudCountdown', 'minimap', 'hudHint'].forEach(function (id) { hudEls[id] = $(id); });
  }
  cacheHud();

  var miniCtx = null, miniTrackId = null;
  function drawMinimap() {
    var cv = hudEls.minimap;
    if (!miniCtx) miniCtx = cv.getContext('2d');
    var ctx = miniCtx;
    var W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    var track = game.track;
    if (!track) return;
    if (miniTrackId !== track.id) { miniTrackId = track.id; }
    var pad = 16;
    var sx = (W - pad * 2) / (track._maxX - track._minX);
    var sz = (H - pad * 2) / (track._maxZ - track._minZ);
    var sc = Math.min(sx, sz);
    var ox = (W - (track._maxX - track._minX) * sc) / 2 - track._minX * sc;
    var oz = (H - (track._maxZ - track._minZ) * sc) / 2 - track._minZ * sc;
    /* 赛道线 */
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(185, 220, 255, 0.28)'; ctx.lineWidth = 9;
    ctx.beginPath();
    for (var i = 0; i < track.count; i += 4) {
      var p = track.points[i];
      var X = ox + p.x * sc, Y = oz + p.z * sc;
      if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
    }
    ctx.closePath(); ctx.stroke();
    ctx.strokeStyle = 'rgba(243, 248, 255, 0.85)'; ctx.lineWidth = 3.5;
    ctx.stroke();
    /* 起点线 */
    var sp = track.sample(0);
    ctx.fillStyle = '#ffd24a';
    ctx.beginPath(); ctx.arc(ox + sp.x * sc, oz + sp.z * sc, 4, 0, Math.PI * 2); ctx.fill();
    /* 车辆 */
    for (var r = 0; r < game.racers.length; r++) {
      var rc = game.racers[r];
      var rx = ox + rc.x * sc, rz = oz + rc.z * sc;
      ctx.beginPath(); ctx.arc(rx, rz, rc.isPlayer ? 6.5 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = rc.isPlayer ? '#ffffff' : ('#' + ('000000' + rc.color.toString(16)).slice(-6));
      ctx.fill();
      if (rc.isPlayer) { ctx.lineWidth = 2.5; ctx.strokeStyle = '#e23b4e'; ctx.stroke(); }
    }
  }

  var hudFrame = 0;
  function updateHud(dt) {
    var p = game.player;
    if (!p) return;
    hudFrame++;
    var track = game.track;
    var totalLaps = track.laps;
    var lapDisplay = Math.min(totalLaps, p.lap + 1);
    hudEls.hudLap.textContent = '第 ' + lapDisplay + ' / ' + totalLaps + ' 圈';
    hudEls.hudRank.textContent = String(p.place);
    hudEls.hudRankTotal.textContent = '/ ' + game.racers.length;
    var cpCount = (p.cpMask & 1) + ((p.cpMask >> 1) & 1) + ((p.cpMask >> 2) & 1) + ((p.cpMask >> 3) & 1);
    hudEls.hudCheckpoint.textContent = '检查点 ' + cpCount + ' / 4';
    hudEls.hudTimer.textContent = fmtTime(game.raceTime * 1000);
    hudEls.hudBest.textContent = '最佳单圈 ' + fmtLap(p.bestLap);
    hudEls.hudSpeed.textContent = String(Math.round(Math.abs(p.vf || 0) * 3.6));
    var nitroPct = Math.round(p.nitro);
    hudEls.hudNitro.style.width = nitroPct + '%';
    hudEls.hudNitro.parentElement.classList.toggle('full', nitroPct >= 99);
    if (p.boosting) hudEls.hudNitroHint.textContent = '氮气喷射中！';
    else if (nitroPct >= 99) hudEls.hudNitroHint.textContent = '氮气已满，按 Shift 喷射';
    else if (!p.drifting) hudEls.hudNitroHint.textContent = '漂移或吃礼物盒可积攒氮气';
    hudEls.hudDrift.textContent = p.drifting ? '漂移中 · ' + p.driftTime.toFixed(1) + ' 秒' : '漂移';
    hudEls.hudSurface.textContent = track.isIce(p.s) ? '冰面 · 抓地低' : '雪地';
    hudEls.hudCombo.textContent = p.drifting ? '漂移得分 ' + Math.round(p.driftScore) : '';
    hudEls.hudWrong.hidden = !(p.wrongWay && game.state === 'racing');
    if (game.state === 'racing' && (keys.KeyW || keys.ArrowUp || (game._touchState && game._touchState.gas) || Math.abs(p.vf || 0) > 3)) {
      hudEls.hudHint.style.opacity = '0';
      hudEls.hudHint.style.transition = 'opacity 0.6s';
    }
    if (hudFrame % 2 === 0) drawMinimap();
  }

  /* ============ 主循环 ============ */
  var last = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!game) return;
    collectInput();
    game.tick(dt);
    if (document.body.dataset.state === 'menu') {
      /* 菜单状态不需要每帧更新 HUD */
      document.body.dataset.state = game.state;
    } else if (game.state !== 'menu') {
      document.body.dataset.state = game.state;
    }
    if (game.player && (game.state === 'racing' || game.state === 'countdown' || game.state === 'paused')) updateHud(dt);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
