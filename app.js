/**
 * [INPUT]: 依赖 window.SugarQuayArt 的 building/tile/decor 三个出图函数（全部图形的唯一来源）；依赖 index.html 的 #palette、#board、#message、#count、#clear。
 * [OUTPUT]: 无导出。启动时渲染调色板与棋盘，并接管选择工具、放置、移除、清空、键盘导航与朗读提示。
 * [POS]: sugar-quay 的交互内核。布局表 LAYOUT/DECOR 是唯一的地图事实源；状态只有 tool 与 built 两份，视图由它们单向刷新，不自绘精灵。
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */
(function () {
  'use strict';

  /* ---- 地图数据表：~水 q栈桥 L陆地 p小径 o空地(紧邻水则自动成为岸边地块) ---- */
  const LAYOUT = [
    '~~~~~~~~~~~~',
    '~qqoqqoqqoq~',
    '~LppppppppL~',
    '~LLoLpLoLLL~',
    '~oLLLpLLLoL~',
    '~LoLLpLLoLL~',
    '~LoLLpLLoLo~',
    '~~~~~q~~~~~~'
  ];
  /* 装饰层：T糖果树 C拐杖糖 M路灯 B浮标 O小船 S雪堆 P薄荷糖 */
  const DECOR = [
    '..O...B...O.',
    '.M........M.',
    '.C........C.',
    'B.T.S....T.B',
    '..P.M.M.P...',
    '.T..S.S...T.',
    'O..P..M..S..',
    '..B....B.O..'
  ];
  const TILE_OF = { '~': 'water', q: 'quay', L: 'land', p: 'path', o: 'lot' };
  const DECOR_OF = { T: 'gumdrop-tree', C: 'candy-cane', M: 'lamp', B: 'buoy', O: 'boat', S: 'snow-pile', P: 'peppermint' };

  const BUILDINGS = {
    bakery: { label: 'Bakery', zh: '烘焙坊', shore: false },
    'candy-store': { label: 'Candy Store', zh: '糖果仓', shore: false },
    dock: { label: 'Gingerbread Dock', zh: '姜饼码头', shore: true }
  };
  const REMOVE = 'remove';
  const TOOL_ORDER = ['bakery', 'candy-store', 'dock', REMOVE];
  const MESSAGE_MS = 4200;
  const CLEAR_ARM_MS = 3000;

  const Art = window.SugarQuayArt;
  const boardEl = document.getElementById('board');
  const paletteEl = document.getElementById('palette');
  const messageEl = document.getElementById('message');
  const countEl = document.getElementById('count');
  const clearEl = document.getElementById('clear');

  if (!Art) {
    messageEl.textContent = 'Art failed to load (art.js). Please reload the page.';
    messageEl.classList.add('warn');
    return;
  }

  const rows = LAYOUT.length;
  const cols = LAYOUT[0].length;
  const lots = [];
  // 初始港口已开业；三栋示例建筑和玩家放置的建筑共用移除规则。
  const built = new Map([
    ['1,6', 'dock'],
    ['3,3', 'bakery'],
    ['5,8', 'candy-store']
  ]);
  let tool = 'bakery';
  let messageTimer = 0;
  let clearTimer = 0;

  const isWater = (r, c) => LAYOUT[r] && LAYOUT[r][c] === '~';
  const isShore = (r, c) => isWater(r - 1, c) || isWater(r + 1, c) || isWater(r, c - 1) || isWater(r, c + 1);
  const toolName = (id) => (id === REMOVE ? 'Remove' : BUILDINGS[id].label);

  function say(text, warn) {
    clearTimeout(messageTimer);
    messageEl.textContent = text;
    messageEl.classList.toggle('warn', !!warn);
    messageTimer = setTimeout(() => {
      messageEl.classList.remove('warn');
      messageEl.textContent = hintFor(tool);
    }, MESSAGE_MS);
  }

  function hintFor(id) {
    if (id === REMOVE) return 'Remove tool: tap a building to take it down.';
    return BUILDINGS[id].shore
      ? 'Gingerbread Dock selected: tap a glowing shore lot beside the water.'
      : BUILDINGS[id].label + ' selected: tap a glowing inland lot.';
  }

  /* ---------------- 调色板 ---------------- */
  function buildPalette() {
    TOOL_ORDER.forEach((id) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tool';
      b.dataset.tool = id;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', id === REMOVE ? 'Remove, 移除' : BUILDINGS[id].label + ', ' + BUILDINGS[id].zh);
      const icon = id === REMOVE ? '<span class="ico ico-x" aria-hidden="true">×</span>' : '<span class="ico" aria-hidden="true">' + Art.building(id) + '</span>';
      const zh = id === REMOVE ? '移除' : BUILDINGS[id].zh;
      b.innerHTML = icon + '<span class="txt"><span class="t-main">' + toolName(id) + '</span><span class="t-zh" lang="zh">' + zh + '</span></span>';
      paletteEl.appendChild(b);
    });
    paletteEl.addEventListener('click', (e) => {
      const b = e.target.closest('.tool');
      if (b) selectTool(b.dataset.tool, false);
    });
    paletteEl.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const next = TOOL_ORDER[(TOOL_ORDER.indexOf(tool) + step + TOOL_ORDER.length) % TOOL_ORDER.length];
      selectTool(next, true);
    });
  }

  function selectTool(id, focus) {
    tool = id;
    paletteEl.querySelectorAll('.tool').forEach((b) => {
      const on = b.dataset.tool === id;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    boardEl.dataset.tool = id;
    say(hintFor(id));
  }

  /* ---------------- 棋盘 ---------------- */
  function buildBoard() {
    boardEl.style.setProperty('--cols', cols);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const ch = LAYOUT[r][c];
        const decorKind = DECOR_OF[DECOR[r][c]];
        if (ch === 'o') {
          const lot = createLot(r, c);
          boardEl.appendChild(lot.el);
          lots.push(lot);
          continue;
        }
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.innerHTML = Art.tile(TILE_OF[ch]);
        if (decorKind) {
          const d = document.createElement('div');
          d.className = 'decor' + (ch === '~' ? ' decor-water' : '');
          d.setAttribute('aria-hidden', 'true');
          d.innerHTML = Art.decor(decorKind);
          cell.appendChild(d);
        }
        boardEl.appendChild(cell);
      }
    }
    const first = lots[0];
    first.el.tabIndex = 0;
  }

  function createLot(r, c) {
    const shore = isShore(r, c);
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'lot';
    el.tabIndex = -1;
    el.dataset.shore = String(shore);
    el.dataset.state = 'empty';
    el.dataset.r = r;
    el.dataset.c = c;
    const lot = { r, c, shore, el, key: r + ',' + c };
    paintLot(lot);
    return lot;
  }

  function placeName(lot) {
    return (lot.shore ? 'Shore lot' : 'Inland lot') + ', row ' + (lot.r + 1) + ' column ' + (lot.c + 1);
  }

  function paintLot(lot) {
    const type = built.get(lot.key);
    lot.el.dataset.state = type ? 'built' : 'empty';
    if (type) {
      lot.el.innerHTML = Art.tile('land') + '<span class="bld" aria-hidden="true">' + Art.building(type) + '</span>';
      lot.el.setAttribute('aria-label', BUILDINGS[type].label + ' on ' + placeName(lot).toLowerCase() + '. Press Delete to remove.');
    } else {
      lot.el.innerHTML = Art.tile(lot.shore ? 'lot-shore' : 'lot');
      lot.el.setAttribute('aria-label', 'Empty ' + placeName(lot).toLowerCase() + '.');
    }
  }

  function updateCount() {
    countEl.textContent = built.size + ' of ' + lots.length + ' lots built';
  }

  function flagInvalid(lot) {
    lot.el.classList.add('nope');
    setTimeout(() => lot.el.classList.remove('nope'), 900);
  }

  function removeAt(lot) {
    const type = built.get(lot.key);
    if (!type) return say('Nothing to remove on that lot.');
    built.delete(lot.key);
    paintLot(lot);
    updateCount();
    say(BUILDINGS[type].label + ' removed from ' + placeName(lot).toLowerCase() + '.');
  }

  function act(lot) {
    const type = built.get(lot.key);
    if (tool === REMOVE) return removeAt(lot);
    if (type) {
      flagInvalid(lot);
      return say('This lot already has a ' + BUILDINGS[type].label + '. Choose Remove to take it down first.', true);
    }
    const spec = BUILDINGS[tool];
    if (spec.shore && !lot.shore) {
      flagInvalid(lot);
      return say('Docks need a lot right beside the water. Try one of the glowing shore lots. 码头要靠水。', true);
    }
    if (!spec.shore && lot.shore) {
      flagInvalid(lot);
      return say(spec.label + ' belongs inland, away from the waves. Try an inland lot. 请选内陆地块。', true);
    }
    built.set(lot.key, tool);
    paintLot(lot);
    updateCount();
    say(spec.label + ' built on ' + placeName(lot).toLowerCase() + '.');
  }

  function focusLot(lot) {
    lots.forEach((l) => { l.el.tabIndex = l === lot ? 0 : -1; });
    lot.el.focus();
  }

  /* 方向键：在主轴方向上选最近的地块，副轴偏移加权，使行列对齐的邻居优先 */
  function neighbour(from, dr, dc) {
    let best = null;
    let bestCost = Infinity;
    lots.forEach((l) => {
      const main = (l.r - from.r) * dr + (l.c - from.c) * dc;
      if (main <= 0) return;
      const side = Math.abs((l.r - from.r) * dc) + Math.abs((l.c - from.c) * dr);
      const cost = main + side * 2.5;
      if (cost < bestCost) { best = l; bestCost = cost; }
    });
    return best;
  }

  function lotOf(el) {
    return lots.find((l) => l.el === el);
  }

  function onBoardKey(e) {
    const lot = lotOf(e.target.closest('.lot'));
    if (!lot) return;
    const dir = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (dir) {
      e.preventDefault();
      const next = neighbour(lot, dir[0], dir[1]);
      if (next) focusLot(next);
    } else if (e.key === 'Home') {
      e.preventDefault(); focusLot(lots[0]);
    } else if (e.key === 'End') {
      e.preventDefault(); focusLot(lots[lots.length - 1]);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault(); removeAt(lot);
    }
  }

  /* ---------------- 清空（二次确认，防误触） ---------------- */
  function disarmClear() {
    clearTimeout(clearTimer);
    clearEl.classList.remove('armed');
    clearEl.querySelector('.t-main').textContent = 'Clear all';
    clearEl.querySelector('.t-zh').textContent = '清空';
  }

  function onClear() {
    if (!built.size) return say('The harbor is already empty.');
    if (!clearEl.classList.contains('armed')) {
      clearEl.classList.add('armed');
      clearEl.querySelector('.t-main').textContent = 'Sure?';
      clearEl.querySelector('.t-zh').textContent = '再点确认';
      say('Press Clear all again to remove every building.', true);
      clearTimer = setTimeout(disarmClear, CLEAR_ARM_MS);
      return;
    }
    disarmClear();
    const had = built.size;
    built.clear();
    lots.forEach(paintLot);
    updateCount();
    say('Harbor cleared. ' + had + (had === 1 ? ' building' : ' buildings') + ' removed.');
  }

  /* ---------------- 启动 ---------------- */
  buildPalette();
  buildBoard();
  boardEl.addEventListener('click', (e) => {
    const lot = lotOf(e.target.closest('.lot'));
    if (lot) act(lot);
  });
  boardEl.addEventListener('keydown', onBoardKey);
  boardEl.addEventListener('focusin', (e) => {
    const lot = lotOf(e.target.closest('.lot'));
    if (lot) lots.forEach((l) => { l.el.tabIndex = l === lot ? 0 : -1; });
  });
  clearEl.addEventListener('click', onClear);
  clearEl.addEventListener('blur', disarmClear);
  selectTool(tool, false);
  updateCount();
})();
