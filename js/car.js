/* 雪夜狂飙 —— 程序化圣诞跑车建模（全部使用 Three.js 基础几何体拼装，无外部模型文件） */
(function () {
  'use strict';

  var THREE = window.THREE;

  /* ---------- 截面放样：用一串横截面生成平滑车身 ---------- */
  function loftGeometry(sections, radial, opts) {
    opts = opts || {};
    var p = opts.power || 0.62;
    var tumble = opts.tumble || 0.0;
    var rings = [];
    for (var s = 0; s < sections.length; s++) {
      var sec = sections[s];
      var yc = (sec.yb + sec.yt) / 2, h = (sec.yt - sec.yb) / 2;
      var ring = [];
      for (var i = 0; i < radial; i++) {
        var th = (i / radial) * Math.PI * 2;
        var cx = Math.cos(th), sy = Math.sin(th);
        var x = Math.sign(cx) * Math.pow(Math.abs(cx), p) * sec.w;
        var yn = Math.sign(sy) * Math.pow(Math.abs(sy), p);
        var y = yc + yn * h;
        /* 上窄下宽：越靠上越收窄 */
        var t = (yn + 1) / 2;
        x *= 1 - tumble * t;
        /* 车顶略平：顶部抬高一点点 */
        if (opts.flatTop) y += (1 - Math.abs(yn)) * 0.0;
        ring.push([x, y, sec.z]);
      }
      rings.push(ring);
    }
    var pos = [], idx = [];
    for (var r = 0; r < rings.length; r++) {
      for (var i2 = 0; i2 < radial; i2++) {
        var v = rings[r][i2];
        pos.push(v[0], v[1], v[2]);
      }
    }
    for (var r2 = 0; r2 < rings.length - 1; r2++) {
      for (var i3 = 0; i3 < radial; i3++) {
        var a = r2 * radial + i3;
        var b = r2 * radial + (i3 + 1) % radial;
        var c = (r2 + 1) * radial + i3;
        var d = (r2 + 1) * radial + (i3 + 1) % radial;
        idx.push(a, c, b, b, c, d);
      }
    }
    /* 前后封口 */
    function cap(ringIndex, flip) {
      var sec = sections[ringIndex];
      var cy = (sec.yb + sec.yt) / 2;
      var center = pos.length / 3;
      pos.push(0, cy, sec.z + (flip ? 0.001 : -0.001));
      for (var i = 0; i < radial; i++) {
        var a2 = ringIndex * radial + i;
        var b2 = ringIndex * radial + (i + 1) % radial;
        if (flip) idx.push(center, b2, a2); else idx.push(center, a2, b2);
      }
    }
    cap(0, false);
    cap(sections.length - 1, true);
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  var cache = {};

  function getShared() {
    if (cache.shared) { if (currentEnv) { cache.shared.rimMat.envMap = currentEnv; cache.shared.chromeMat.envMap = currentEnv; cache.shared.glassMat.envMap = currentEnv; } return cache.shared; }
    var sh = {};
    sh.tireMat = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.92, metalness: 0.05 });
    sh.rimMat = new THREE.MeshStandardMaterial({ color: 0xcfd8e3, roughness: 0.28, metalness: 0.95, envMapIntensity: 1.1 });
    sh.chromeMat = new THREE.MeshStandardMaterial({ color: 0xe8eef6, roughness: 0.15, metalness: 1.0, envMapIntensity: 1.2 });
    sh.darkMat = new THREE.MeshStandardMaterial({ color: 0x0e1116, roughness: 0.7, metalness: 0.3 });
    sh.glassMat = new THREE.MeshStandardMaterial({ color: 0x0a1a2c, roughness: 0.08, metalness: 0.9, envMapIntensity: 1.4, transparent: true, opacity: 0.86 });
    sh.headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0c8, emissiveIntensity: 2.2, roughness: 0.3 });
    sh.tailMat = new THREE.MeshStandardMaterial({ color: 0x330008, emissive: 0xff1e2e, emissiveIntensity: 2.4, roughness: 0.4 });
    sh.hatMat = new THREE.MeshStandardMaterial({ color: 0xc41e2f, roughness: 0.75, metalness: 0.0 });
    sh.furMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0.0 });
    sh.goldMat = new THREE.MeshStandardMaterial({ color: 0xffd24a, roughness: 0.3, metalness: 0.85, envMapIntensity: 1.1 });
    sh.plateMat = new THREE.MeshStandardMaterial({ color: 0xf2f5f8, roughness: 0.5, metalness: 0.1 });
    if (currentEnv) { sh.rimMat.envMap = currentEnv; sh.chromeMat.envMap = currentEnv; sh.glassMat.envMap = currentEnv; }

    /* 共享几何体 */
    sh.tireGeo = new THREE.CylinderGeometry(0.37, 0.37, 0.3, 26);
    sh.tireGeo.rotateZ(Math.PI / 2);
    sh.rimGeo = new THREE.CylinderGeometry(0.235, 0.235, 0.31, 22);
    sh.rimGeo.rotateZ(Math.PI / 2);
    sh.hubGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.335, 12);
    sh.hubGeo.rotateZ(Math.PI / 2);
    sh.spokeGeo = new THREE.BoxGeometry(0.33, 0.055, 0.05);
    sh.archGeo = new THREE.CylinderGeometry(0.47, 0.47, 0.34, 24);
    sh.archGeo.rotateZ(Math.PI / 2);
    sh.headGeo = new THREE.SphereGeometry(0.11, 12, 10);
    sh.headGeo.scale(1.5, 0.62, 0.5);
    sh.tailGeo = new THREE.BoxGeometry(0.46, 0.07, 0.06);
    sh.hatCone = new THREE.ConeGeometry(0.26, 0.5, 14);
    sh.hatBrim = new THREE.TorusGeometry(0.255, 0.075, 10, 20);
    sh.hatBrim.rotateX(Math.PI / 2);
    sh.pom = new THREE.SphereGeometry(0.085, 10, 8);
    sh.mirrorGeo = new THREE.SphereGeometry(0.085, 10, 8);
    sh.mirrorGeo.scale(1.3, 0.75, 0.9);
    sh.exhaustGeo = new THREE.CylinderGeometry(0.065, 0.075, 0.2, 10);
    sh.exhaustGeo.rotateX(Math.PI / 2);

    /* 车身截面（车头 -Z，车尾 +Z） */
    sh.bodyGeo = loftGeometry([
      { z: -2.32, w: 0.58, yb: 0.34, yt: 0.58 },
      { z: -2.12, w: 0.92, yb: 0.25, yt: 0.70 },
      { z: -1.65, w: 1.08, yb: 0.22, yt: 0.82 },
      { z: -1.05, w: 1.12, yb: 0.2, yt: 0.9 },
      { z: -0.45, w: 1.1, yb: 0.2, yt: 0.98 },
      { z: 0.2, w: 1.1, yb: 0.2, yt: 1.02 },
      { z: 0.9, w: 1.1, yb: 0.2, yt: 1.0 },
      { z: 1.55, w: 1.1, yb: 0.23, yt: 0.97 },
      { z: 2.08, w: 1.0, yb: 0.3, yt: 0.88 },
      { z: 2.3, w: 0.76, yb: 0.38, yt: 0.78 }
    ], 22, { power: 0.62, tumble: 0.1 });

    /* 座舱玻璃罩 */
    sh.cabinGeo = loftGeometry([
      { z: -0.92, w: 0.62, yb: 0.96, yt: 1.02 },
      { z: -0.5, w: 0.76, yb: 0.96, yt: 1.28 },
      { z: 0.0, w: 0.8, yb: 0.96, yt: 1.44 },
      { z: 0.5, w: 0.8, yb: 0.96, yt: 1.46 },
      { z: 1.0, w: 0.76, yb: 0.96, yt: 1.32 },
      { z: 1.5, w: 0.66, yb: 0.95, yt: 1.04 }
    ], 20, { power: 0.68, tumble: 0.14 });

    /* 车顶盖（覆盖玻璃顶部，红色车身同色） */
    sh.roofGeo = loftGeometry([
      { z: -0.32, w: 0.58, yb: 1.34, yt: 1.36 },
      { z: 0.0, w: 0.66, yb: 1.42, yt: 1.46 },
      { z: 0.5, w: 0.67, yb: 1.44, yt: 1.48 },
      { z: 0.92, w: 0.58, yb: 1.34, yt: 1.37 }
    ], 18, { power: 0.7, tumble: 0.1 });

    cache.shared = sh;
    return sh;
  }

  var PAINTS = [
    { id: 'red', name: '圣诞红', color: 0xc21f2e },
    { id: 'green', name: '冷杉绿', color: 0x1f7a4c },
    { id: 'gold', name: '星光金', color: 0xe0a428 },
    { id: 'white', name: '雪绒白', color: 0xe8eef5 },
    { id: 'blue', name: '冰晶蓝', color: 0x2a6fd0 },
    { id: 'purple', name: '极光紫', color: 0x6b4fc9 }
  ];

  var paintCache = {};
  var currentEnv = null;
  function getPaint(colorHex) {
    if (paintCache[colorHex]) return paintCache[colorHex];
    var m = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.36, metalness: 0.4, envMapIntensity: 0.55, envMap: currentEnv });
    paintCache[colorHex] = m;
    return m;
  }

  function makeWheel(sh, x, z, isFront) {
    var pivot = new THREE.Group();
    pivot.position.set(x, 0.37, z);
    var wheel = new THREE.Group();
    var tire = new THREE.Mesh(sh.tireGeo, sh.tireMat);
    wheel.add(tire);
    var rim = new THREE.Mesh(sh.rimGeo, sh.rimMat);
    wheel.add(rim);
    var hub = new THREE.Mesh(sh.hubGeo, sh.chromeMat);
    wheel.add(hub);
    for (var i = 0; i < 5; i++) {
      var spoke = new THREE.Mesh(sh.spokeGeo, sh.rimMat);
      spoke.rotation.x = (i / 5) * Math.PI * 2;
      spoke.position.x = x > 0 ? 0.16 : -0.16;
      wheel.add(spoke);
    }
    /* 轮毂盖上的金色星星（圣诞点缀） */
    var cap = new THREE.Mesh(new THREE.CircleGeometry(0.05, 8), sh.goldMat);
    cap.rotation.y = x > 0 ? Math.PI / 2 : -Math.PI / 2;
    cap.position.x = x > 0 ? 0.172 : -0.172;
    wheel.add(cap);
    pivot.add(wheel);
    return { pivot: pivot, wheel: wheel, isFront: isFront };
  }

  /**
   * 创建一辆圣诞跑车
   * @param {{color?:number, santaHat?:boolean, headlights?:boolean, shadow?:boolean}} opts
   */
  function createCar(opts) {
    opts = opts || {};
    if (opts.envMap) currentEnv = opts.envMap;
    var sh = getShared();
    var paint = getPaint(opts.color != null ? opts.color : 0xc21f2e);
    var group = new THREE.Group();
    var paintMeshes = [];

    var body = new THREE.Mesh(sh.bodyGeo, paint);
    body.castShadow = true; body.receiveShadow = true;
    group.add(body);

    var cabin = new THREE.Mesh(sh.cabinGeo, sh.glassMat);
    cabin.castShadow = true;
    group.add(cabin);

    var roof = new THREE.Mesh(sh.roofGeo, paint);
    roof.castShadow = true;
    group.add(roof);

    /* 引擎盖白色条纹（圣诞糖霜感） */
    var stripeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0.3 });
    var stripe = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.02, 1.25), stripeMat);
    stripe.position.set(0, 0.875, -1.48);
    stripe.rotation.x = 0.075;
    group.add(stripe);

    /* 前灯 */
    var hl1 = new THREE.Mesh(sh.headGeo, sh.headMat);
    hl1.position.set(0.6, 0.63, -2.15);
    var hl2 = hl1.clone(); hl2.position.x = -0.6;
    group.add(hl1, hl2);

    /* 尾灯带 */
    var tl = new THREE.Mesh(sh.tailGeo, sh.tailMat);
    tl.position.set(0.42, 0.78, 2.31);
    var tr = tl.clone(); tr.position.x = -0.42;
    group.add(tl, tr);
    var tbar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.025, 0.04), sh.tailMat);
    tbar.position.set(0, 0.78, 2.315);
    group.add(tbar);

    /* 前唇 / 后扩散器 / 侧裙 */
    var lip = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.35), sh.darkMat);
    lip.position.set(0, 0.2, -2.22);
    group.add(lip);
    var diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.12, 0.3), sh.darkMat);
    diffuser.position.set(0, 0.26, 2.26);
    group.add(diffuser);
    var skirtL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 2.1), sh.darkMat);
    skirtL.position.set(0.99, 0.2, 0.1);
    var skirtR = skirtL.clone(); skirtR.position.x = -0.99;
    group.add(skirtL, skirtR);

    /* 排气 */
    var ex1 = new THREE.Mesh(sh.exhaustGeo, sh.chromeMat); ex1.position.set(0.3, 0.36, 2.3);
    var ex2 = ex1.clone(); ex2.position.x = -0.3;
    group.add(ex1, ex2);

    /* 尾翼 */
    var wing = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.055, 0.36), sh.darkMat);
    wing.position.set(0, 1.16, 2.02);
    wing.castShadow = true;
    group.add(wing);
    var strutL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.14), sh.darkMat);
    strutL.position.set(0.55, 1.03, 2.02);
    var strutR = strutL.clone(); strutR.position.x = -0.55;
    group.add(strutL, strutR);

    /* 后视镜 */
    var ml = new THREE.Mesh(sh.mirrorGeo, paint); ml.position.set(1.02, 0.98, -0.5);
    var mr = ml.clone(); mr.position.x = -1.02;
    group.add(ml, mr);

    /* 车牌（圣诞主题文字，使用 CanvasTexture 绘制中文） */
    try {
      var cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
      var cx = cv.getContext('2d');
      cx.fillStyle = '#f4f7fa'; cx.fillRect(0, 0, 256, 64);
      cx.strokeStyle = '#c21f2e'; cx.lineWidth = 6; cx.strokeRect(3, 3, 250, 58);
      cx.fillStyle = '#c21f2e'; cx.font = 'bold 34px "Microsoft YaHei", "PingFang SC", sans-serif';
      cx.textAlign = 'center'; cx.textBaseline = 'middle';
      cx.fillText('雪夜狂飙', 128, 34);
      var tex = new THREE.CanvasTexture(cv);
      var plateMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.1 });
      var plate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.125), plateMat);
      plate.position.set(0, 0.5, 2.318);
      plate.rotation.y = Math.PI;
      group.add(plate);
    } catch (e) { /* 忽略 */ }

    /* 圣诞帽（放在车顶，车手视角看不到，但别的车/拍照可见） */
    if (opts.santaHat !== false) {
      var hat = new THREE.Group();
      var cone = new THREE.Mesh(sh.hatCone, sh.hatMat);
      cone.position.set(0, 0.25, 0); cone.rotation.z = 0.3; cone.rotation.x = -0.1;
      hat.add(cone);
      var brim = new THREE.Mesh(sh.hatBrim, sh.furMat);
      brim.position.set(0, 0.02, 0); brim.rotation.z = 0.12;
      hat.add(brim);
      var pom = new THREE.Mesh(sh.pom, sh.furMat);
      pom.position.set(-0.19, 0.46, -0.03);
      hat.add(pom);
      hat.position.set(0, 1.48, 0.42);
      hat.scale.setScalar(0.82);
      group.add(hat);
    }

    /* 车轮 */
    var wheels = [];
    var wx = 0.98, fz = -1.42, rz = 1.46;
    var fl = makeWheel(sh, -wx, fz, true); group.add(fl.pivot); wheels.push(fl);
    var fr = makeWheel(sh, wx, fz, true); group.add(fr.pivot); wheels.push(fr);
    var rl = makeWheel(sh, -wx, rz, false); group.add(rl.pivot); wheels.push(rl);
    var rr = makeWheel(sh, wx, rz, false); group.add(rr.pivot); wheels.push(rr);
    /* 轮拱（黑色内衬） */
    [[-wx, fz], [wx, fz], [-wx, rz], [wx, rz]].forEach(function (p) {
      var arch = new THREE.Mesh(sh.archGeo, sh.darkMat);
      arch.position.set(p[0], 0.4, p[1]);
      group.add(arch);
    });

    /* 车底阴影假片（节省真实阴影开销时可保留） */
    var blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false });
    var blob = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 4.9), blobMat);
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.03;
    group.add(blob);

    /* 车头灯（真实点光源，仅玩家车开启） */
    var light = null;
    if (opts.headlights) {
      light = new THREE.SpotLight(0xfff2d8, 1.6, 55, 0.55, 0.6, 1.2);
      light.position.set(0, 0.9, -1.9);
      light.target.position.set(0, 0.2, -20);
      group.add(light); group.add(light.target);
    }

    group.traverse(function (o) { if (o.isMesh && o !== blob) { o.castShadow = opts.shadow !== false; o.receiveShadow = false; } });

    paintMeshes.push(body, roof, ml, mr);
    return {
      group: group,
      wheels: wheels,
      body: body,
      light: light,
      paint: paint,
      setPaint: function (colorHex) { var m = getPaint(colorHex); for (var i = 0; i < paintMeshes.length; i++) paintMeshes[i].material = m; },
      /* 更新车轮旋转与转向 */
      update: function (speed, steer) {
        for (var i = 0; i < wheels.length; i++) {
          var w = wheels[i];
          w.wheel.rotation.x += speed * 0.06; /* 轮子半径约 0.37，滚转角速度 = v / r */
          if (w.isFront) w.pivot.rotation.y = -steer * 0.42;
        }
      }
    };
  }

  window.SnowCar = { create: createCar, paints: PAINTS };
})();
