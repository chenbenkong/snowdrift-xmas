/* 雪夜狂飙 —— 音频：引擎声、音效与圣诞音乐（全部由 WebAudio 实时合成，无外部素材） */
(function () {
  'use strict';

  function SnowAudio() {
    this.ctx = null;
    this.master = null;
    this.volume = 0.7;
    this.enabled = true;
    this.engineReady = false;
    this.musicTimer = null;
    this.musicStep = 0;
    this.musicOn = false;
    this.engineNodes = null;
  }

  SnowAudio.prototype.ensure = function () {
    if (this.ctx) return true;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      this.ctx = new AC();
    } catch (e) { return false; }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);
    return true;
  };

  SnowAudio.prototype.resume = function () {
    if (!this.ensure()) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
  };

  SnowAudio.prototype.setVolume = function (v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master) this.master.gain.value = this.enabled ? this.volume : 0;
  };

  SnowAudio.prototype.setEnabled = function (on) {
    this.enabled = !!on;
    if (this.master) this.master.gain.value = this.enabled ? this.volume : 0;
  };

  /* ---------- 引擎声 ---------- */
  SnowAudio.prototype.startEngine = function () {
    if (!this.ensure() || this.engineReady) return;
    var c = this.ctx;
    var osc1 = c.createOscillator(); osc1.type = 'sawtooth';
    var osc2 = c.createOscillator(); osc2.type = 'square';
    var osc3 = c.createOscillator(); osc3.type = 'triangle';
    var g1 = c.createGain(); g1.gain.value = 0.0;
    var g2 = c.createGain(); g2.gain.value = 0.0;
    var g3 = c.createGain(); g3.gain.value = 0.0;
    var filter = c.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 600; filter.Q.value = 2.5;
    var eg = c.createGain(); eg.gain.value = 0.0;
    osc1.connect(g1); osc2.connect(g2); osc3.connect(g3);
    g1.connect(filter); g2.connect(filter); g3.connect(filter);
    filter.connect(eg); eg.connect(this.master);
    osc1.frequency.value = 55; osc2.frequency.value = 55; osc3.frequency.value = 110;
    osc1.start(); osc2.start(); osc3.start();
    this.engineNodes = { osc1: osc1, osc2: osc2, osc3: osc3, g1: g1, g2: g2, g3: g3, filter: filter, eg: eg };
    this.engineReady = true;
  };

  /* 根据速度与油门更新引擎声：speed 0..1（相对极速），throttle 0..1，boost 是否喷氮 */
  SnowAudio.prototype.updateEngine = function (speed01, throttle, boost, active) {
    if (!this.engineReady) return;
    var n = this.engineNodes, c = this.ctx, t = c.currentTime;
    var target = active ? (0.035 + speed01 * 0.075 + (throttle > 0 ? 0.02 : 0)) : 0;
    n.eg.gain.setTargetAtTime(target, t, 0.06);
    var f = 42 + speed01 * 165 + (throttle > 0 ? 14 : 0) + (boost ? 28 : 0);
    n.osc1.frequency.setTargetAtTime(f, t, 0.05);
    n.osc2.frequency.setTargetAtTime(f * 0.5 + (speed01 > 0.3 ? 1.5 : 0), t, 0.05);
    n.osc3.frequency.setTargetAtTime(f * 2, t, 0.05);
    n.g1.gain.setTargetAtTime(0.5, t, 0.05);
    n.g2.gain.setTargetAtTime(0.22 + (speed01 > 0.6 ? 0.1 : 0), t, 0.05);
    n.g3.gain.setTargetAtTime(0.18, t, 0.05);
    n.filter.frequency.setTargetAtTime(380 + speed01 * 1500 + (boost ? 900 : 0), t, 0.06);
  };

  SnowAudio.prototype.stopEngine = function () {
    if (!this.engineReady) return;
    var n = this.engineNodes, t = this.ctx.currentTime;
    n.eg.gain.setTargetAtTime(0, t, 0.08);
  };

  /* ---------- 一次性音效 ---------- */
  SnowAudio.prototype.beep = function (freq, dur, type, gain) {
    if (!this.ensure() || !this.enabled) return;
    var c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq || 440;
    g.gain.setValueAtTime(0.0001, c.currentTime);
    g.gain.exponentialRampToValueAtTime(gain || 0.25, c.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + (dur || 0.15));
    o.connect(g); g.connect(this.master);
    o.start(); o.stop(c.currentTime + (dur || 0.15) + 0.03);
  };

  SnowAudio.prototype.countBeep = function () { this.beep(440, 0.16, 'square', 0.14); };
  SnowAudio.prototype.goBeep = function () { this.beep(880, 0.42, 'square', 0.16); };
  SnowAudio.prototype.lapChime = function () { this.beep(988, 0.12, 'triangle', 0.2); var s = this; setTimeout(function () { s.beep(1319, 0.2, 'triangle', 0.2); }, 110); };
  SnowAudio.prototype.giftChime = function () { var s = this; this.beep(1047, 0.08, 'triangle', 0.18); setTimeout(function () { s.beep(1568, 0.14, 'triangle', 0.18); }, 70); };
  SnowAudio.prototype.crash = function () {
    if (!this.ensure() || !this.enabled) return;
    var c = this.ctx, len = Math.floor(c.sampleRate * 0.22), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) * (1 - i / len);
    var src = c.createBufferSource(); src.buffer = buf;
    var f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    var g = c.createGain(); g.gain.value = 0.35;
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
  };
  SnowAudio.prototype.boostSound = function () { this.beep(180, 0.35, 'sawtooth', 0.1); };
  SnowAudio.prototype.finishFanfare = function () {
    var s = this, notes = [523, 659, 784, 1047, 1319];
    notes.forEach(function (n, i) { setTimeout(function () { s.beep(n, 0.28, 'triangle', 0.22); }, i * 130); });
  };

  /* ---------- 圣诞风格背景音乐（合成的铃儿响叮当主旋律） ---------- */
  var MELODY = [
    /* 铃儿响叮当 主旋律（E 大调简化） */
    659, 659, 659, 0, 659, 659, 659, 0, 659, 784, 523, 587, 659, 0, 0, 0,
    698, 698, 698, 698, 698, 659, 659, 659, 659, 587, 587, 659, 587, 0, 784, 0
  ];
  SnowAudio.prototype.startMusic = function () {
    if (!this.ensure() || this.musicOn) return;
    this.musicOn = true;
    var self = this;
    var stepDur = 260;
    function tick() {
      if (!self.musicOn) return;
      var n = MELODY[self.musicStep % MELODY.length];
      self.musicStep++;
      if (n && self.enabled) {
        var c = self.ctx, t = c.currentTime;
        /* 钟琴音色：正弦 + 泛音 */
        var o = c.createOscillator(), g = c.createGain();
        o.type = 'sine'; o.frequency.value = n;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.055, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
        o.connect(g); g.connect(self.master);
        o.start(); o.stop(t + 0.55);
        var o2 = c.createOscillator(), g2 = c.createGain();
        o2.type = 'sine'; o2.frequency.value = n * 2;
        g2.gain.setValueAtTime(0.0001, t);
        g2.gain.exponentialRampToValueAtTime(0.018, t + 0.01);
        g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
        o2.connect(g2); g2.connect(self.master);
        o2.start(); o2.stop(t + 0.35);
      }
      /* 低音垫底：每四拍一个和声根音 */
      if (self.musicStep % 4 === 1 && self.enabled) {
        var c2 = self.ctx, t2 = c2.currentTime;
        var bass = [164.8, 196, 220, 246.9];
        var bf = bass[Math.floor(self.musicStep / 4) % bass.length];
        var bo = c2.createOscillator(), bg = c2.createGain();
        bo.type = 'triangle'; bo.frequency.value = bf;
        bg.gain.setValueAtTime(0.0001, t2);
        bg.gain.exponentialRampToValueAtTime(0.05, t2 + 0.05);
        bg.gain.exponentialRampToValueAtTime(0.0001, t2 + stepDur * 3.6 / 1000);
        bo.connect(bg); bg.connect(self.master);
        bo.start(); bo.stop(t2 + stepDur * 4 / 1000);
      }
      self.musicTimer = setTimeout(tick, stepDur);
    }
    tick();
  };
  SnowAudio.prototype.stopMusic = function () {
    this.musicOn = false;
    if (this.musicTimer) { clearTimeout(this.musicTimer); this.musicTimer = null; }
  };

  window.SnowAudio = SnowAudio;
})();
