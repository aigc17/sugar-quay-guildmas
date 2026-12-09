/**
 * [INPUT]: 无外部依赖。纯字符串拼接生成 SVG，不读 DOM、不加载远程资源，可从 file:// 直接运行。
 * [OUTPUT]: 挂载 window.SugarQuayArt：building(type[, {facing}])、tile(kind[, {shore}])、decor(kind)、palette、kinds。
 * [POS]: sugar-quay 的唯一图形来源。app.js 只管棋盘与交互，所有精灵都由本文件出图；本文件不知道棋盘布局，只保证 64x64 视口、俯视、无 id。
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */
(function (global) {
  'use strict';

  /* ================= 调色板（UI 可复用） ================= */
  var P = {
    biscuit: '#c98a4b', biscuitLight: '#dca865', biscuitDark: '#8f5a2b', crust: '#6b3b1c',
    icing: '#fffaf0', icingShade: '#eadcc6',
    water: '#a7d8ee', waterDeep: '#7fbfe0', foam: '#e9f7fc',
    red: '#d9473f', pink: '#f2a1b6', green: '#4f9d5d', mint: '#a5dcbd', yellow: '#f4c542',
    glass: '#bfe8f4', shadow: '#4a2a12'
  };

  /* ================= 基础积木 ================= */
  function f(n) { return Math.round(n * 100) / 100; }

  function attrs(o) {
    var s = '', k;
    for (k in o) {
      if (o[k] === undefined) { continue; }
      s += ' ' + k.replace(/[A-Z]/g, function (m) { return '-' + m.toLowerCase(); }) + '="' + o[k] + '"';
    }
    return s;
  }
  function el(name, base, extra) {
    var o = {}, k;
    for (k in base) { o[k] = base[k]; }
    for (k in (extra || {})) { o[k] = extra[k]; }
    return '<' + name + attrs(o) + '/>';
  }
  function rect(x, y, w, h, fill, e) { return el('rect', { x: x, y: y, width: w, height: h, fill: fill }, e); }
  function circle(cx, cy, r, fill, e) { return el('circle', { cx: cx, cy: cy, r: r, fill: fill }, e); }
  function ellipse(cx, cy, rx, ry, fill, e) { return el('ellipse', { cx: cx, cy: cy, rx: rx, ry: ry, fill: fill }, e); }
  function path(d, fill, e) { return el('path', { d: d, fill: fill }, e); }
  function stroke(d, color, w, e) {
    return el('path', { d: d, fill: 'none', stroke: color, strokeWidth: w, strokeLinecap: 'round', strokeLinejoin: 'round' }, e);
  }
  function g(inner, e) { return '<g' + attrs(e) + '>' + inner + '</g>'; }

  function svg(inner) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true" focusable="false">' + inner + '</svg>';
  }

  /* 糖霜裱花：一条实线加一圈圆点，读作“挤出来的白糖边” */
  function piping(x, y, w, h, rx) {
    return rect(x, y, w, h, 'none', { rx: rx, stroke: P.icing, strokeWidth: 2 }) +
      rect(x, y, w, h, 'none', { rx: rx, stroke: P.icing, strokeWidth: 3.4, strokeLinecap: 'round', strokeDasharray: '0.1 4.6' });
  }
  function pipingLine(d) {
    return stroke(d, P.icing, 2) + stroke(d, P.icing, 3.4, { strokeDasharray: '0.1 4.6' });
  }

  /* 软糖：圆体 + 高光 */
  function gumdrop(cx, cy, r, color) {
    return circle(cx, cy, r, color, { stroke: 'rgba(60,20,10,.22)', strokeWidth: 0.8 }) +
      circle(f(cx - r * 0.35), f(cy - r * 0.35), f(r * 0.3), '#fff', { opacity: 0.75 });
  }

  /* 薄荷糖放射条纹：偶数楔形上色，奇数楔形留底色 */
  function wedges(cx, cy, r, n, color) {
    var out = '', i, a0, a1;
    for (i = 0; i < n; i += 2) {
      a0 = i * 2 * Math.PI / n - Math.PI / 2;
      a1 = (i + 1) * 2 * Math.PI / n - Math.PI / 2;
      out += path('M' + cx + ' ' + cy + ' L' + f(cx + r * Math.cos(a0)) + ' ' + f(cy + r * Math.sin(a0)) +
        ' A' + r + ' ' + r + ' 0 0 1 ' + f(cx + r * Math.cos(a1)) + ' ' + f(cy + r * Math.sin(a1)) + ' Z', color);
    }
    return out;
  }

  /* 棒棒糖螺旋线 */
  function spiral(cx, cy, R, turns) {
    var d = '', steps = Math.round(turns * 32), i, t;
    for (i = 0; i <= steps; i++) {
      t = i / steps;
      d += (i ? 'L' : 'M') + f(cx + R * t * Math.cos(t * turns * 2 * Math.PI)) + ' ' + f(cy + R * t * Math.sin(t * turns * 2 * Math.PI));
    }
    return d;
  }

  /* 瓦片鱼鳞线：向下凸的半圆连续排列 */
  function scales(x, y, n, r, color) {
    var d = 'M' + x + ' ' + y, i;
    for (i = 0; i < n; i++) { d += ' a' + r + ' ' + r + ' 0 0 0 ' + (2 * r) + ' 0'; }
    return stroke(d, color, 1.3, { opacity: 0.38 });
  }

  function dots(list, r, fill, e) {
    return list.map(function (p) { return circle(p[0], p[1], p[2] || r, fill, e); }).join('');
  }

  /* ================= 瓦片 ================= */
  function water() {
    var wave = 'q8 -5 16 0 t16 0 t16 0 t16 0';
    var wave2 = 'q8 5 16 0 t16 0 t16 0 t16 0';
    /* 波线首尾同高，装饰全部落在瓦片内部，相邻瓦片无缝 */
    return rect(0, 0, 64, 64, P.water) +
      ellipse(44, 36, 13, 5, P.waterDeep, { opacity: 0.3 }) +
      ellipse(16, 56, 10, 3.5, P.waterDeep, { opacity: 0.25 }) +
      stroke('M0 21 ' + wave, P.waterDeep, 2.4, { opacity: 0.5 }) +
      stroke('M0 18 ' + wave, P.foam, 2.4, { opacity: 0.9 }) +
      stroke('M0 51 ' + wave2, P.waterDeep, 2.4, { opacity: 0.5 }) +
      stroke('M0 48 ' + wave2, P.foam, 2.4, { opacity: 0.9 }) +
      path('M50 30 l1.2 3 3 1.2 -3 1.2 -1.2 3 -1.2 -3 -3 -1.2 3 -1.2z', '#fff', { opacity: 0.9 }) +
      path('M12 38 l0.9 2.2 2.2 0.9 -2.2 0.9 -0.9 2.2 -0.9 -2.2 -2.2 -0.9 2.2 -0.9z', '#fff', { opacity: 0.8 });
  }

  function land() {
    return rect(0, 0, 64, 64, P.biscuit) +
      dots([[10, 12, 1.6], [44, 8, 1.3], [26, 28, 1.8], [54, 34, 1.5], [14, 46, 1.4], [38, 52, 1.7], [58, 58, 1.2], [30, 8, 1.1]], 1, P.biscuitDark, { opacity: 0.25 }) +
      dots([[22, 10], [50, 22], [8, 32], [34, 40], [56, 48], [20, 58], [44, 30], [6, 54]], 1.2, P.biscuitLight, { opacity: 0.75 }) +
      dots([[16, 22], [40, 18], [28, 50], [52, 56], [46, 44], [12, 8]], 0.9, '#fff', { opacity: 0.5 }) +
      stroke('M30 14 q4 3 3 8', P.biscuitDark, 1, { opacity: 0.2 }) +
      stroke('M8 40 q5 -2 9 1', P.biscuitDark, 1, { opacity: 0.2 });
  }

  function quay() {
    var out = rect(0, 0, 64, 64, '#a8693a'), i;
    for (i = 0; i < 4; i++) {
      out += rect(0, i * 16, 64, 16, i % 2 ? '#bd7d3f' : '#c98a4b');
      out += stroke('M0 ' + (i * 16) + ' H64', P.crust, 1.4, { opacity: 0.55, strokeLinecap: 'butt' });
    }
    /* 错缝接头 + 钉子 */
    [[22, 0], [46, 16], [12, 32], [38, 48]].forEach(function (p) {
      out += stroke('M' + p[0] + ' ' + (p[1] + 1) + ' V' + (p[1] + 16), P.crust, 1.2, { opacity: 0.5, strokeLinecap: 'butt' });
      out += circle(p[0] - 3, p[1] + 8, 0.9, P.crust, { opacity: 0.7 }) + circle(p[0] + 3, p[1] + 8, 0.9, P.crust, { opacity: 0.7 });
    });
    out += stroke('M6 6 H20 M40 22 H56 M8 38 H22 M44 54 H58', '#fff', 1, { opacity: 0.18 });
    return out;
  }

  function path_() {
    var out = rect(0, 0, 64, 64, '#c58a4f'), cols = ['#f6b8c8', '#fff1da', '#bfe6cd', '#fbd98a'], i, x, y;
    for (i = 0; i < 4; i++) {
      x = 3 + (i % 2) * 32; y = 3 + Math.floor(i / 2) * 32;
      out += rect(x, y + 1.5, 26, 26, P.crust, { rx: 9, opacity: 0.25 });
      out += rect(x, y, 26, 26, cols[i], { rx: 9 });
      out += stroke('M' + (x + 6) + ' ' + (y + 11) + ' q1 -5 6 -6', '#fff', 2, { opacity: 0.7 });
    }
    return out;
  }

  function lotOverlay(shore) {
    var line = shore ? '#d4f0fb' : P.icing;
    var out = rect(5, 5, 54, 54, shore ? '#e6f6fc' : '#fff', { rx: 9, opacity: shore ? 0.22 : 0.16 }) +
      rect(5, 5, 54, 54, 'none', { rx: 9, stroke: P.crust, strokeWidth: 4.4, strokeDasharray: '7 5', strokeLinecap: 'round', opacity: 0.22 }) +
      rect(5, 5, 54, 54, 'none', { rx: 9, stroke: line, strokeWidth: 3, strokeDasharray: '7 5', strokeLinecap: 'round' });
    if (shore) {
      /* 对称的水波记号，不依赖水岸朝向 */
      out += stroke('M32 17 V31 M25 24 H39', line, 3, { opacity: 0.8 }) +
        stroke('M20 44 q4.5 -5 9 0 t9 0 t9 0', line, 2.6, { opacity: 0.9 });
    } else {
      out += stroke('M32 22 V42 M22 32 H42', line, 3.2, { opacity: 0.65 });
    }
    return out;
  }

  /* 水岸滚边：陆地瓦片朝水的一侧叠一圈糖粉扇边；栈桥朝水一侧是横梁 */
  function shore(sides, kind) {
    var out = '', k, pos;
    sides.split('').forEach(function (s) {
      if ('nesw'.indexOf(s) < 0) { return; }
      if (kind === 'quay') {
        out += s === 'n' ? rect(0, 0, 64, 6, P.crust) + rect(0, 6, 64, 1.5, P.shadow, { opacity: 0.3 }) :
          s === 's' ? rect(0, 58, 64, 6, P.crust) + rect(0, 56.5, 64, 1.5, P.shadow, { opacity: 0.3 }) :
          s === 'w' ? rect(0, 0, 6, 64, P.crust) + rect(6, 0, 1.5, 64, P.shadow, { opacity: 0.3 }) :
          rect(58, 0, 6, 64, P.crust) + rect(56.5, 0, 1.5, 64, P.shadow, { opacity: 0.3 });
        return;
      }
      for (k = 0; k < 8; k++) {
        pos = 4 + 8 * k;
        var c = s === 'n' ? [pos, 0] : s === 's' ? [pos, 64] : s === 'w' ? [0, pos] : [64, pos];
        out += circle(c[0], c[1], 6.2, P.biscuitDark, { opacity: 0.3 });
      }
      for (k = 0; k < 8; k++) {
        pos = 4 + 8 * k;
        var d = s === 'n' ? [pos, 0] : s === 's' ? [pos, 64] : s === 'w' ? [0, pos] : [64, pos];
        out += circle(d[0], d[1], 4.8, P.icing);
      }
    });
    return out;
  }

  var TILES = {
    'water': water,
    'land': land,
    'quay': quay,
    'path': path_,
    'lot': function () { return land() + lotOverlay(false); },
    'lot-shore': function () { return land() + lotOverlay(true); }
  };

  /* ================= 建筑 ================= */
  var shadowRect = function (x, y, w, h, rx) { return rect(x, y, w, h, P.shadow, { rx: rx, opacity: 0.22 }); };

  function bakery() {
    var out = shadowRect(9, 12, 52, 48, 7), i, x;
    out += rect(4, 6, 54, 50, P.biscuitDark, { rx: 6 });
    out += path('M6 30 V12 a4 4 0 0 1 4 -4 H52 a4 4 0 0 1 4 4 V30 Z', '#d89a58');
    out += path('M6 30 H56 V50 a4 4 0 0 1 -4 4 H10 a4 4 0 0 1 -4 -4 Z', '#bd7d3f');
    [12, 18, 24].forEach(function (y, n) { out += scales(n % 2 ? 12.5 : 9, y, 6, 3.5, P.crust); });
    [35, 41, 47].forEach(function (y, n) { out += scales(n % 2 ? 12.5 : 9, y, 6, 3.5, P.crust); });
    out += piping(6, 8, 50, 46, 5);
    /* 屋脊 + 软糖 */
    out += stroke('M7 30 H55', P.icing, 3.4);
    [[13, P.red], [25, P.green], [37, P.yellow], [49, P.pink]].forEach(function (c) { out += gumdrop(c[0], 30, 2.8, c[1]); });
    /* 烟囱与烟 */
    out += rect(40, 10, 9, 9, '#9a4e2e') + rect(40, 10, 9, 9, 'none', { stroke: P.icing, strokeWidth: 1.8 }) +
      rect(42.5, 12.5, 4, 4, '#3a2214') +
      circle(46, 5.2, 3, '#fff', { opacity: 0.85 }) + circle(51.5, 3.6, 2.3, '#fff', { opacity: 0.7 });
    /* 糖玻璃老虎窗 */
    out += rect(14, 13, 11, 9, P.glass, { rx: 2, stroke: P.icing, strokeWidth: 1.8 }) +
      stroke('M19.5 13.5 V21.5 M14.5 17.5 H24.5', P.icing, 1.2) +
      path('M16 15 h3 l-3 3z', '#fff', { opacity: 0.6 });
    /* 屋面上的甜甜圈与饼干 */
    out += circle(20, 41, 6.6, '#e9a0b5', { stroke: '#c9748f', strokeWidth: 0.8 }) +
      circle(20, 41, 2.3, '#bd7d3f') +
      stroke('M15 38 q3 -3 7 -2 M25 40 q1 4 -2 7 M16 45 q2 2 5 2', '#fff', 1.4, { opacity: 0.8 }) +
      dots([[17.5, 36.5], [23, 38], [24, 44], [16, 44], [20, 36]], 0.7, P.yellow);
    out += circle(44, 41, 5.6, '#f1cd86', { stroke: '#b98440', strokeWidth: 0.9 }) +
      dots([[42, 39, 1], [46, 40, 1], [44, 44, 1], [41.5, 43, 0.8]], 1, '#5a321a');
    /* 红白雨篷 */
    for (i = 0; i < 8; i++) {
      x = 10 + i * 5.25;
      out += rect(x, 50, 5.25, 7, i % 2 ? P.icing : P.red) + circle(x + 2.625, 57, 2.625, i % 2 ? P.icing : P.red);
    }
    out += stroke('M10 50 H52.5', P.crust, 1.2, { opacity: 0.4 });
    return out;
  }

  function candyStore() {
    var out = shadowRect(9, 14, 52, 46, 6), i;
    out += rect(3, 9, 56, 49, P.biscuit, { rx: 5, stroke: P.crust, strokeWidth: 1.4 });
    for (i = 0; i < 8; i++) { out += rect(7 + i * 6, 12, 6, 38, i % 2 ? '#fff3e2' : '#e9505f'); }
    out += rect(7, 12, 24, 38, '#fff', { opacity: 0.1 }) + rect(31, 12, 24, 38, P.shadow, { opacity: 0.1 });
    out += piping(7, 12, 48, 38, 2);
    /* 中央薄荷糖天窗 */
    out += circle(31.5, 31, 12.5, P.shadow, { opacity: 0.25 }) +
      circle(31, 30.5, 11.5, '#fff') + wedges(31, 30.5, 11.5, 10, P.red) +
      circle(31, 30.5, 11.5, 'none', { stroke: P.icing, strokeWidth: 2.2 }) +
      path('M24 26 a9 9 0 0 1 8 -5', 'none', { stroke: '#fff', strokeWidth: 1.6, strokeLinecap: 'round', opacity: 0.6 });
    [[10, 15, P.mint], [52, 15, P.yellow], [10, 47, P.pink], [52, 47, P.mint]].forEach(function (c) { out += gumdrop(c[0], c[1], 3.4, c[2]); });
    /* 檐下：糖玻璃窗与大门 */
    out += rect(9, 51.5, 9, 5, P.glass, { rx: 1.2, stroke: P.icing, strokeWidth: 1.2 }) +
      rect(44, 51.5, 9, 5, P.glass, { rx: 1.2, stroke: P.icing, strokeWidth: 1.2 }) +
      rect(24.5, 50.5, 13, 8, '#6b3b1c', { rx: 2, stroke: P.icing, strokeWidth: 1.6 }) +
      stroke('M31 51 V58', P.icing, 1) + circle(29.2, 55, 0.8, P.yellow) + circle(32.8, 55, 0.8, P.yellow);
    return out;
  }

  /* 朝向 s：栈桥向画面下方伸出（水在下方）；w/n/e 为顺时针旋转 90/180/270 度 */
  function dock(facing) {
    var rot = { s: 0, w: 90, n: 180, e: 270 }[facing] || 0, out = '', i;
    out += shadowRect(9, 9, 52, 28, 3) + rect(17, 37, 18, 26, P.shadow, { opacity: 0.2 });
    /* 岸上甲板 */
    out += rect(6, 6, 52, 28, '#b9743a', { rx: 2 });
    for (i = 0; i < 4; i++) {
      out += rect(6, 6 + i * 7, 52, 7, i % 2 ? '#c98a4b' : '#bd7d3f') +
        stroke('M6 ' + (6 + i * 7) + ' H58', P.crust, 1, { opacity: 0.45, strokeLinecap: 'butt' });
    }
    out += piping(6, 6, 52, 28, 2);
    /* 栈桥 */
    for (i = 0; i < 4; i++) {
      out += rect(14, 34 + i * 6.5, 18, 6.5, i % 2 ? '#c98a4b' : '#bd7d3f') +
        stroke('M14 ' + (34 + i * 6.5) + ' H32', P.crust, 1, { opacity: 0.45, strokeLinecap: 'butt' });
    }
    out += pipingLine('M14 34 V60 M32 34 V60');
    /* 缆绳 + 系船桩 */
    out += stroke('M13 38 Q7 47 13 56', '#f3dfb0', 1.8, { strokeDasharray: '3 1.4' }) +
      stroke('M33 56 Q38 53 42 53', '#f3dfb0', 1.8, { strokeDasharray: '3 1.4' });
    [[13, 38], [33, 38], [13, 56], [33, 56]].forEach(function (p) {
      out += circle(p[0], p[1], 3, P.crust) + circle(p[0], p[1], 3, 'none', { stroke: P.icing, strokeWidth: 1.2 }) + circle(p[0], p[1], 1, P.icingShade);
    });
    /* 小姜饼船：糖霜边、软糖货 */
    out += path('M48 37 C57 43 57 54 54 61 L42 61 C39 54 39 43 48 37Z', '#dca865', { stroke: P.icing, strokeWidth: 2 }) +
      path('M48 42 C54 46 54 53 52 57 L44 57 C42 53 42 46 48 42Z', '#8a5428') +
      gumdrop(46, 52.5, 2.2, P.red) + gumdrop(50.5, 52.5, 2.2, P.green) + gumdrop(48, 47.5, 2.2, P.yellow);
    out += stroke('M9 60 q4 -3 8 0', '#fff', 1.8, { opacity: 0.85 }) + stroke('M36 63 q3 -2.5 6 0', '#fff', 1.6, { opacity: 0.7 });
    /* 货箱 */
    [[9, 10, 12], [22, 14, 9]].forEach(function (c) {
      out += rect(c[0], c[1], c[2], c[2], '#dcab6f', { rx: 1.5, stroke: P.crust, strokeWidth: 1 }) +
        stroke('M' + (c[0] + 2) + ' ' + (c[1] + 2) + ' L' + (c[0] + c[2] - 2) + ' ' + (c[1] + c[2] - 2) + ' M' + (c[0] + c[2] - 2) + ' ' + (c[1] + 2) + ' L' + (c[0] + 2) + ' ' + (c[1] + c[2] - 2), P.icing, 1.2) +
        circle(c[0] + c[2] / 2, c[1] + c[2] / 2, 1.6, P.red);
    });
    /* 码头工人：糖霜勾边的姜饼人 */
    var man = 'M44 14 V25 M36 20 H52 M42 25 L39 32 M46 25 L49 32';
    out += stroke(man, P.icing, 5.8) + stroke(man, '#9a5b2c', 3.6) + stroke('M44 14 V25', '#9a5b2c', 6.4) +
      circle(44, 12, 4.8, P.icing) + circle(44, 12, 4, '#9a5b2c') +
      circle(42.6, 11.3, 0.7, P.icing) + circle(45.4, 11.3, 0.7, P.icing) +
      stroke('M42.5 13.4 Q44 14.8 45.5 13.4', P.icing, 0.9) +
      circle(44, 17.5, 1, P.red) + circle(44, 21.5, 1, P.green);
    return rot ? g(out, { transform: 'rotate(' + rot + ' 32 32)' }) : out;
  }

  var BUILDINGS = { 'bakery': bakery, 'candy-store': candyStore, 'dock': dock };

  /* ================= 装饰 ================= */
  function gumdropTree() {
    var out = circle(35, 37, 22, P.shadow, { opacity: 0.2 }) +
      circle(32, 31, 22, '#357f4c') + circle(32, 31, 17, '#4aa062') + circle(32, 31, 11, '#69b97b'), i, a;
    var cols = [P.red, P.yellow, P.pink, '#fff3e2'];
    for (i = 0; i < 7; i++) {
      a = i * 2 * Math.PI / 7 + 0.4;
      out += gumdrop(f(32 + 16 * Math.cos(a)), f(31 + 16 * Math.sin(a)), 3, cols[i % 4]);
    }
    out += gumdrop(32, 31, 5, P.yellow) +
      dots([[22, 28], [40, 22], [26, 42], [42, 38], [32, 18], [20, 36]], 0.9, '#fff', { opacity: 0.7 }) +
      ellipse(23.5, 19, 8, 3.6, '#fff', { opacity: 0.85, transform: 'rotate(-30 23.5 19)' });
    return out;
  }

  function candyCane() {
    var d = 'M13 54 L36 29 C43 21 55 25 54 34 C53 40 48 41 44 40';
    return g(stroke(d, P.shadow, 9), { transform: 'translate(2.5 3)', opacity: 0.2 }) +
      stroke(d, '#d9c3b0', 10.6) + stroke(d, P.icing, 8.4) +
      stroke(d, P.red, 8.4, { strokeDasharray: '4.5 5.2', strokeLinecap: 'butt' }) +
      stroke('M15 51 L37 27', '#fff', 1.6, { opacity: 0.5 });
  }

  function lamp() {
    return circle(32, 30, 28, '#ffd878', { opacity: 0.22 }) + circle(32, 30, 20, '#ffd878', { opacity: 0.28 }) +
      stroke('M35 41 L43 59', P.shadow, 3.4, { opacity: 0.2 }) +
      stroke('M32 41 L40 58', P.icing, 3.2) + stroke('M32 41 L40 58', '#d9c3b0', 3.2, { strokeDasharray: '2 3', strokeLinecap: 'butt', opacity: 0.8 }) +
      circle(33, 31.5, 14, P.shadow, { opacity: 0.2 }) +
      circle(32, 30, 14, '#fff') + stroke(spiral(32, 30, 12, 2.5), P.red, 3.2) +
      circle(32, 30, 14, 'none', { stroke: P.pink, strokeWidth: 1.6 }) +
      circle(32, 30, 3.6, '#fff1a8') + circle(32, 30, 1.6, '#fff') +
      circle(32, 42, 2.6, P.mint, { stroke: 'rgba(40,90,60,.3)', strokeWidth: 0.8 });
  }

  function buoy() {
    return circle(34, 35, 14, 'none', { stroke: '#3d6f8c', strokeWidth: 8, opacity: 0.2 }) +
      stroke('M6 52 q6 -4 12 0 M46 12 q6 -4 12 0 M50 54 q4 -3 8 0', '#fff', 2, { opacity: 0.8 }) +
      circle(32, 32, 13, 'none', { stroke: P.icing, strokeWidth: 8.4 }) +
      circle(32, 32, 13, 'none', { stroke: P.red, strokeWidth: 8.4, strokeDasharray: '10.21 10.21' }) +
      circle(32, 32, 13, 'none', { stroke: '#c9b7a0', strokeWidth: 1.6, strokeDasharray: '3 3', opacity: 0.9 }) +
      circle(32, 32, 17.4, 'none', { stroke: '#fff', strokeWidth: 1, opacity: 0.6 }) +
      circle(32, 32, 8.8, 'none', { stroke: '#fff', strokeWidth: 1, opacity: 0.6 });
  }

  function boat() {
    return path('M32 5 C46 15 48 36 43 52 L21 52 C16 36 18 15 32 5Z', '#3d6f8c', { opacity: 0.2, transform: 'translate(2 3)' }) +
      stroke('M16 57 Q32 64 48 57', '#fff', 2.2, { opacity: 0.85 }) + stroke('M22 61 Q32 64 42 61', '#fff', 1.8, { opacity: 0.6 }) +
      path('M32 5 C46 15 48 36 43 52 L21 52 C16 36 18 15 32 5Z', '#d9984f', { stroke: P.icing, strokeWidth: 2.2 }) +
      path('M32 11 C42 19 43 36 39 48 L25 48 C21 36 22 19 32 11Z', '#8a5428') +
      stroke('M24.5 37 H39.5', P.biscuitLight, 2) +
      path('M32 17 C42 23 42 35 32 40 Z', P.icing, { stroke: '#e2cfa8', strokeWidth: 1 }) +
      path('M32 25 C37 28 37 32 32 34 Z', P.red) +
      circle(32, 29, 2.2, P.crust) + gumdrop(28.5, 44.5, 2.2, P.red) + gumdrop(35.5, 44.5, 2.2, P.green);
  }

  function snowPile() {
    var out = '';
    [[26, 38, 12], [40, 36, 11], [32, 29, 10], [46, 43, 8], [18, 46, 7]].forEach(function (c) {
      out += circle(c[0] + 1.5, c[1] + 3, c[2], '#c9dcea', { opacity: 0.9 });
    });
    [[26, 38, 12], [40, 36, 11], [32, 29, 10], [46, 43, 8], [18, 46, 7]].forEach(function (c) {
      out += circle(c[0], c[1], c[2], '#fff');
    });
    return out + dots([[24, 32], [38, 28], [44, 38], [30, 44], [18, 44]], 1, '#cfe3f1', { opacity: 0.8 }) +
      path('M52 18 l1 2.6 2.6 1 -2.6 1 -1 2.6 -1 -2.6 -2.6 -1 2.6 -1z', '#fff') +
      path('M12 26 l0.8 2 2 0.8 -2 0.8 -0.8 2 -0.8 -2 -2 -0.8 2 -0.8z', '#fff', { opacity: 0.9 });
  }

  function peppermint() {
    return circle(34, 35, 17, P.shadow, { opacity: 0.2 }) +
      circle(32, 32, 16, '#fff') + wedges(32, 32, 14, 12, P.red) +
      circle(32, 32, 14, 'none', { stroke: P.icing, strokeWidth: 3 }) +
      circle(32, 32, 16, 'none', { stroke: '#d9c3b0', strokeWidth: 1 }) +
      circle(32, 32, 3, '#fff') +
      path('M21 24 a13 13 0 0 1 9 -7', 'none', { stroke: '#fff', strokeWidth: 2, strokeLinecap: 'round', opacity: 0.65 });
  }

  var DECOR = {
    'gumdrop-tree': gumdropTree, 'candy-cane': candyCane, 'lamp': lamp, 'buoy': buoy,
    'boat': boat, 'snow-pile': snowPile, 'peppermint': peppermint
  };

  /* ================= 对外接口 ================= */
  function pick(table, name, what) {
    if (!Object.prototype.hasOwnProperty.call(table, name)) {
      throw new TypeError('SugarQuayArt.' + what + ': unknown "' + name + '", expected one of ' + Object.keys(table).join(', '));
    }
    return table[name];
  }

  global.SugarQuayArt = {
    building: function (type, opts) { return svg(pick(BUILDINGS, type, 'building')((opts && opts.facing) || 's')); },
    tile: function (kind, opts) {
      var body = pick(TILES, kind, 'tile')();
      return svg(kind === 'water' ? body : body + shore((opts && opts.shore) || '', kind));
    },
    decor: function (kind) { return svg(pick(DECOR, kind, 'decor')()); },
    palette: P,
    kinds: { building: Object.keys(BUILDINGS), tile: Object.keys(TILES), decor: Object.keys(DECOR) }
  };
})(window);
