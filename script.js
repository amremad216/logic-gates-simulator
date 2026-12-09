/* Logic Gates Simulator
 * Gates: AND, OR, NOT (plus input switches and output lights).
 * Plain HTML + CSS + JavaScript, drawn with SVG. No libraries needed.
 */
(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const STORAGE_KEY = 'logic-gates-simulator-v1';
  const MAX_TABLE_INPUTS = 6;

  /* ---------- component geometry ---------- */
  // Pin positions are relative to the component's top-left corner.
  const AND_OR_PINS = { ins: [{ x: -10, y: 15 }, { x: -10, y: 45 }], out: { x: 80, y: 30 } };
  const PINS = {
    input:  { ins: [], out: { x: 60, y: 18 } },
    output: { ins: [{ x: -10, y: 18 }], out: null },
    and:    AND_OR_PINS,
    or:     AND_OR_PINS,
    not:    { ins: [{ x: -10, y: 25 }], out: { x: 70, y: 25 } },
  };
  const SIZE = {
    input: { w: 50, h: 36 },
    output: { w: 36, h: 36 },
    and: { w: 70, h: 60 },
    or: { w: 70, h: 60 },
    not: { w: 60, h: 50 },
  };

  /* ---------- state ---------- */
  let state = { comps: [], wires: [], nextId: 1 };
  let selected = null;          // { kind: 'comp' | 'wire', id }
  let drag = null;              // component being dragged
  let wiring = null;            // wire being drawn
  let history = [];
  let future = [];
  let addCount = 0;
  let view = { x: 0, y: 0, z: 1 };   // pan (x, y) and zoom (z) of the canvas
  let pan = null;                    // canvas pan in progress
  const MIN_ZOOM = 0.4;
  const MAX_ZOOM = 2.5;

  /* ---------- DOM ---------- */
  const canvas = document.getElementById('canvas');
  const board = document.getElementById('board');
  const zoomLabel = document.getElementById('zoom-label');
  const statusMsg = document.getElementById('status-msg');
  const statusDot = document.getElementById('status-dot');
  const hint = document.getElementById('hint');
  const statusList = document.getElementById('status');
  const expressionsBox = document.getElementById('expressions');
  const tableWrap = document.getElementById('table-wrap');
  const btn = {
    undo: document.getElementById('btn-undo'),
    redo: document.getElementById('btn-redo'),
    rename: document.getElementById('btn-rename'),
    del: document.getElementById('btn-delete'),
    clear: document.getElementById('btn-clear'),
    save: document.getElementById('btn-save'),
    open: document.getElementById('btn-open'),
    zoomIn: document.getElementById('btn-zoom-in'),
    zoomOut: document.getElementById('btn-zoom-out'),
    fit: document.getElementById('btn-fit'),
  };
  const fileInput = document.getElementById('file-open');

  function el(tag, attrs, parent) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const key in attrs) node.setAttribute(key, attrs[key]);
    if (parent) parent.appendChild(node);
    return node;
  }

  function text(parent, cls, x, y, content) {
    const t = el('text', { class: cls, x, y }, parent);
    t.textContent = content;
    return t;
  }

  /* ---------- helpers ---------- */
  const getComp = (id) => state.comps.find((c) => c.id === id);
  const incoming = (id, pin) => state.wires.find((w) => w.to === id && w.pin === pin);

  function pinPos(comp, kind, index) {
    const p = kind === 'out' ? PINS[comp.type].out : PINS[comp.type].ins[index];
    return { x: comp.x + p.x, y: comp.y + p.y };
  }

  function nextLabel(type) {
    const used = new Set(state.comps.filter((c) => c.type === type).map((c) => c.label));
    if (type === 'input') {
      for (let i = 0; i < 26; i++) {
        const l = String.fromCharCode(65 + i);
        if (!used.has(l)) return l;
      }
    }
    const prefix = type === 'input' ? 'I' : 'Q';
    let n = 1;
    while (used.has(prefix + n)) n++;
    return prefix + n;
  }

  const byLabel = (a, b) => a.label.localeCompare(b.label, undefined, { numeric: true });

  function toPoint(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - view.x) / view.z, y: (e.clientY - r.top - view.y) / view.z };
  }

  /* ---------- simulation ---------- */
  // Works out the value of every component. `overrides` (a Map of input id -> boolean)
  // is used by the truth table to try every input combination.
  function simulate(overrides) {
    const vals = new Map();
    const visiting = new Set();
    let cycle = false;

    function value(id) {
      if (vals.has(id)) return vals.get(id);
      if (visiting.has(id)) { cycle = true; return false; }
      const c = getComp(id);
      visiting.add(id);
      let v;
      if (c.type === 'input') {
        v = overrides && overrides.has(id) ? overrides.get(id) : c.value;
      } else {
        const ins = PINS[c.type].ins.map((_, i) => {
          const w = incoming(id, i);
          return w ? value(w.from) : false;
        });
        if (c.type === 'and') v = ins[0] && ins[1];
        else if (c.type === 'or') v = ins[0] || ins[1];
        else if (c.type === 'not') v = !ins[0];
        else v = ins[0]; // output
      }
      visiting.delete(id);
      vals.set(id, v);
      return v;
    }

    state.comps.forEach((c) => value(c.id));
    return { vals, cycle };
  }

  // Builds the boolean expression that feeds a component.
  function expression(id, path) {
    const c = getComp(id);
    if (c.type === 'input') return c.label;
    if (path.has(id)) return '...';
    const next = new Set(path).add(id);
    const arg = (i) => {
      const w = incoming(id, i);
      return w ? expression(w.from, next) : '?';
    };
    if (c.type === 'and') return `(${arg(0)} AND ${arg(1)})`;
    if (c.type === 'or') return `(${arg(0)} OR ${arg(1)})`;
    if (c.type === 'not') return `NOT ${arg(0)}`;
    return arg(0);
  }

  const stripOuter = (s) => (s.startsWith('(') && s.endsWith(')') ? s.slice(1, -1) : s);

  /* ---------- history and storage ---------- */
  const snapshot = () => JSON.stringify({ comps: state.comps, wires: state.wires });

  function applySnapshot(str) {
    const obj = JSON.parse(str);
    state.comps = obj.comps;
    state.wires = obj.wires;
    const ids = [...state.comps.map((c) => c.id), ...state.wires.map((w) => w.id)];
    state.nextId = Math.max(0, ...ids) + 1;
  }

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, snapshot()); } catch (_) { /* storage may be unavailable */ }
  }

  function commit() {
    history.push(snapshot());
    if (history.length > 100) history.shift();
    future = [];
    persist();
    render();
  }

  function undo() {
    if (history.length < 2) return;
    future.push(history.pop());
    applySnapshot(history[history.length - 1]);
    selected = null; wiring = null;
    persist(); render();
  }

  function redo() {
    if (!future.length) return;
    const s = future.pop();
    history.push(s);
    applySnapshot(s);
    selected = null; wiring = null;
    persist(); render();
  }

  /* ---------- editing ---------- */
  function addComp(type, x, y) {
    const c = { id: state.nextId++, type, x: Math.round(x), y: Math.round(y) };
    if (type === 'input') { c.value = false; c.label = nextLabel('input'); }
    if (type === 'output') { c.label = nextLabel('output'); }
    state.comps.push(c);
    selected = { kind: 'comp', id: c.id };
    commit();
  }

  function removeSelected() {
    if (!selected) return;
    if (selected.kind === 'wire') {
      state.wires = state.wires.filter((w) => w.id !== selected.id);
    } else {
      state.comps = state.comps.filter((c) => c.id !== selected.id);
      state.wires = state.wires.filter((w) => w.from !== selected.id && w.to !== selected.id);
    }
    selected = null;
    commit();
  }

  function renameSelected() {
    if (!selected || selected.kind !== 'comp') return;
    const c = getComp(selected.id);
    if (c.type !== 'input' && c.type !== 'output') return;
    const name = window.prompt('Name for this ' + c.type + ':', c.label);
    if (name === null) return;
    const clean = name.trim().slice(0, 12);
    if (!clean) return;
    c.label = clean;
    commit();
  }

  function connect(a, b) {
    if (a.kind === b.kind) { notice('Connect an output circle to an input circle.'); return; }
    if (a.comp === b.comp) { notice('A component cannot be wired to itself.'); return; }
    const from = a.kind === 'out' ? a : b;
    const to = a.kind === 'out' ? b : a;
    state.wires = state.wires.filter((w) => !(w.to === to.comp && w.pin === to.index));
    state.wires.push({ id: state.nextId++, from: from.comp, to: to.comp, pin: to.index });
    selected = null;
    commit();
  }

  let noticeTimer = null;
  let noticeText = '';
  function notice(msg) {
    noticeText = msg;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { noticeText = ''; renderStatus(lastSim); }, 3500);
    renderStatus(lastSim);
  }

  /* ---------- examples ---------- */
  function build(fn) {
    state = { comps: [], wires: [], nextId: 1 };
    const add = (type, x, y, label) => {
      const c = { id: state.nextId++, type, x, y };
      if (type === 'input') { c.value = false; c.label = label; }
      if (type === 'output') { c.label = label; }
      state.comps.push(c);
      return c.id;
    };
    const link = (from, to, pin) => state.wires.push({ id: state.nextId++, from, to, pin });
    fn(add, link);
    selected = null; wiring = null;
    history = [snapshot()]; future = [];
    computeFit();
    persist(); render();
  }

  const EXAMPLES = {
    // XOR = (A OR B) AND NOT (A AND B)
    xor(add, link) {
      const A = add('input', 40, 70, 'A');
      const B = add('input', 40, 230, 'B');
      const or = add('or', 230, 50);
      const and = add('and', 230, 200);
      const not = add('not', 390, 215);
      const and2 = add('and', 520, 120);
      const Q = add('output', 690, 132, 'Q1');
      link(A, or, 0); link(B, or, 1);
      link(A, and, 0); link(B, and, 1);
      link(and, not, 0);
      link(or, and2, 0); link(not, and2, 1);
      link(and2, Q, 0);
    },
    // Sum = A XOR B, Carry = A AND B
    half(add, link) {
      EXAMPLES.xor(add, link);
      const [A, B] = [1, 2];
      const carryAnd = add('and', 230, 330);
      const carry = add('output', 690, 345, 'Carry');
      link(A, carryAnd, 0); link(B, carryAnd, 1);
      link(carryAnd, carry, 0);
      getComp(7).label = 'Sum';
    },
    // Y = (NOT S AND A) OR (S AND B)
    mux(add, link) {
      const A = add('input', 40, 50, 'A');
      const B = add('input', 40, 190, 'B');
      const S = add('input', 40, 320, 'S');
      const not = add('not', 160, 330);
      const and1 = add('and', 320, 50);
      const and2 = add('and', 320, 200);
      const or = add('or', 480, 120);
      const Y = add('output', 640, 135, 'Y');
      link(S, not, 0);
      link(A, and1, 0); link(not, and1, 1);
      link(B, and2, 0); link(S, and2, 1);
      link(and1, or, 0); link(and2, or, 1);
      link(or, Y, 0);
    },
  };

  /* ---------- drawing ---------- */
  let lastSim = { vals: new Map(), cycle: false };

  function wirePath(a, b) {
    const dx = Math.max(40, Math.abs(b.x - a.x) / 2);
    return `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`;
  }

  const isSel = (kind, id) => selected && selected.kind === kind && selected.id === id;

  function drawWire(w, sim, layer) {
    const from = getComp(w.from);
    const to = getComp(w.to);
    const d = wirePath(pinPos(from, 'out'), pinPos(to, 'in', w.pin));
    const on = sim.vals.get(w.from);
    const g = el('g', { class: 'wire' + (on ? ' on' : ''), 'data-wire': w.id }, layer);
    if (isSel('wire', w.id)) el('path', { class: 'halo', d }, g);
    el('path', { class: 'line', d }, g);
    el('path', { class: 'hit', d }, g);
  }

  function drawComp(c, sim, layer) {
    const on = !!sim.vals.get(c.id);
    const g = el('g', {
      class: 'comp t-' + c.type + (isSel('comp', c.id) ? ' selected' : ''),
      transform: `translate(${c.x} ${c.y})`,
      'data-comp': c.id,
    }, layer);

    if (c.type === 'input') {
      el('line', { class: 'stub', x1: 50, y1: 18, x2: 60, y2: 18 }, g);
      el('rect', { class: 'body', x: 0, y: 0, width: 50, height: 36, rx: 6 }, g);
      el('rect', { class: 'track' + (on ? ' on' : ''), x: 9, y: 11, width: 32, height: 14, rx: 7 }, g);
      el('circle', { class: 'knob', cx: on ? 34 : 16, cy: 18, r: 6 }, g);
      text(g, 'label', 25, -8, c.label);
    } else if (c.type === 'output') {
      el('line', { class: 'stub', x1: -10, y1: 18, x2: 1, y2: 18 }, g);
      el('circle', { class: 'led' + (on ? ' on' : ''), cx: 18, cy: 18, r: 17 }, g);
      text(g, 'value', 18, 18, on ? '1' : '0');
      text(g, 'label', 18, -8, c.label);
    } else if (c.type === 'and') {
      el('line', { class: 'stub', x1: -10, y1: 15, x2: 0, y2: 15 }, g);
      el('line', { class: 'stub', x1: -10, y1: 45, x2: 0, y2: 45 }, g);
      el('line', { class: 'stub', x1: 70, y1: 30, x2: 80, y2: 30 }, g);
      el('path', { class: 'body', d: 'M0,0 H35 A35,30 0 0 1 35,60 H0 Z' }, g);
      text(g, 'gname', 35, 76, 'AND');
    } else if (c.type === 'or') {
      el('line', { class: 'stub', x1: -10, y1: 15, x2: 7, y2: 15 }, g);
      el('line', { class: 'stub', x1: -10, y1: 45, x2: 7, y2: 45 }, g);
      el('line', { class: 'stub', x1: 70, y1: 30, x2: 80, y2: 30 }, g);
      el('path', { class: 'body', d: 'M0,0 Q38,0 70,30 Q38,60 0,60 Q18,30 0,0 Z' }, g);
      text(g, 'gname', 35, 76, 'OR');
    } else if (c.type === 'not') {
      el('line', { class: 'stub', x1: -10, y1: 25, x2: 0, y2: 25 }, g);
      el('line', { class: 'stub', x1: 60, y1: 25, x2: 70, y2: 25 }, g);
      el('path', { class: 'body', d: 'M0,0 L50,25 L0,50 Z' }, g);
      el('circle', { class: 'body', cx: 55, cy: 25, r: 5 }, g);
      text(g, 'gname', 30, 66, 'NOT');
    }

    // Pins (the circles you wire together)
    const isTarget = (kind) => wiring && wiring.from.kind !== kind && wiring.from.comp !== c.id;
    PINS[c.type].ins.forEach((p, i) => {
      const w = incoming(c.id, i);
      let cls = 'pin in';
      if (!w) cls += ' open';
      else if (sim.vals.get(w.from)) cls += ' on';
      if (isTarget('in')) cls += ' target';
      el('circle', { class: cls, cx: p.x, cy: p.y, r: 6, 'data-pin': `${c.id}|in|${i}` }, g);
    });
    const out = PINS[c.type].out;
    if (out) {
      let cls = 'pin out' + (on ? ' on' : '');
      if (isTarget('out')) cls += ' target';
      el('circle', { class: cls, cx: out.x, cy: out.y, r: 6, 'data-pin': `${c.id}|out|0` }, g);
    }
  }

  function render() {
    const sim = simulate();
    lastSim = sim;
    canvas.replaceChildren();
    const root = el('g', { transform: `translate(${view.x} ${view.y}) scale(${view.z})` }, canvas);
    const wireLayer = el('g', {}, root);
    const compLayer = el('g', {}, root);
    const tempLayer = el('g', {}, root);
    board.style.backgroundSize = `${24 * view.z}px ${24 * view.z}px`;
    board.style.backgroundPosition = `${view.x}px ${view.y}px`;
    zoomLabel.textContent = Math.round(view.z * 100) + '%';

    state.wires.forEach((w) => drawWire(w, sim, wireLayer));
    state.comps.forEach((c) => drawComp(c, sim, compLayer));

    if (wiring) {
      const start = pinPos(getComp(wiring.from.comp), wiring.from.kind, wiring.from.index);
      const mouse = { x: wiring.x, y: wiring.y };
      const d = wiring.from.kind === 'out' ? wirePath(start, mouse) : wirePath(mouse, start);
      el('path', { class: 'temp-wire', d }, tempLayer);
    }

    hint.hidden = state.comps.length > 0;
    btn.undo.disabled = history.length < 2;
    btn.redo.disabled = future.length === 0;
    btn.del.disabled = !selected;
    const sc = selected && selected.kind === 'comp' ? getComp(selected.id) : null;
    btn.rename.disabled = !(sc && (sc.type === 'input' || sc.type === 'output'));

    renderStatus(sim);
    renderExpressions();
    renderTable();
  }

  /* ---------- side panel ---------- */
  function renderStatus(sim) {
    const items = [];
    if (noticeText) items.push(['warn', noticeText]);
    if (!state.comps.length) {
      items.push(['', 'No circuit yet. Add components from the library.']);
    } else {
      let open = 0;
      state.comps.forEach((c) => PINS[c.type].ins.forEach((_, i) => { if (!incoming(c.id, i)) open++; }));
      const hasInput = state.comps.some((c) => c.type === 'input');
      const hasOutput = state.comps.some((c) => c.type === 'output');
      if (sim && sim.cycle) items.push(['warn', 'Feedback loop found. A signal that loops back to itself reads as 0.']);
      if (open) items.push(['warn', `${open} input circle${open > 1 ? 's are' : ' is'} not connected (dashed). Unconnected inputs read as 0.`]);
      if (!hasInput) items.push(['warn', 'Add an input switch to control the circuit.']);
      if (!hasOutput) items.push(['warn', 'Add an output light to see the result.']);
      if (hasInput && hasOutput && !open && !(sim && sim.cycle)) items.push(['ok', 'Circuit is complete. Click a switch to change its value.']);
    }

    statusList.replaceChildren();
    items.forEach(([cls, msg]) => {
      const li = document.createElement('li');
      li.className = cls;
      li.textContent = msg;
      statusList.appendChild(li);
    });
    statusMsg.textContent = items.length ? items[0][1] : 'Ready';
    statusDot.className = 'dot ' + (items.length ? items[0][0] : 'ok');

    const count = (f) => state.comps.filter(f).length;
    document.getElementById('count-in').textContent = count((c) => c.type === 'input');
    document.getElementById('count-out').textContent = count((c) => c.type === 'output');
    document.getElementById('count-gates').textContent = count((c) => c.type === 'and' || c.type === 'or' || c.type === 'not');
    document.getElementById('count-wires').textContent = state.wires.length;
  }

  function renderExpressions() {
    expressionsBox.replaceChildren();
    const outputs = state.comps.filter((c) => c.type === 'output').sort(byLabel);
    if (!outputs.length) {
      const p = document.createElement('p');
      p.className = 'empty';
      p.textContent = 'Add an output light to see its expression.';
      expressionsBox.appendChild(p);
      return;
    }
    outputs.forEach((o) => {
      const p = document.createElement('p');
      const b = document.createElement('b');
      b.textContent = o.label;
      p.appendChild(b);
      p.appendChild(document.createTextNode(' = ' + stripOuter(expression(o.id, new Set()))));
      expressionsBox.appendChild(p);
    });
  }

  function renderTable() {
    tableWrap.replaceChildren();
    const inputs = state.comps.filter((c) => c.type === 'input').sort(byLabel);
    const outputs = state.comps.filter((c) => c.type === 'output').sort(byLabel);
    const message = (msg) => {
      const p = document.createElement('p');
      p.className = 'empty';
      p.textContent = msg;
      tableWrap.appendChild(p);
    };
    if (!inputs.length || !outputs.length) { message('Add at least one input switch and one output light to see the truth table.'); return; }
    if (inputs.length > MAX_TABLE_INPUTS) { message(`The truth table is shown for up to ${MAX_TABLE_INPUTS} inputs.`); return; }

    const table = document.createElement('table');
    const head = table.createTHead().insertRow();
    const addCell = (row, tag, content, cls) => {
      const cell = document.createElement(tag);
      cell.textContent = content;
      if (cls) cell.className = cls;
      row.appendChild(cell);
    };
    inputs.forEach((c) => addCell(head, 'th', c.label));
    outputs.forEach((c, i) => addCell(head, 'th', c.label, i === 0 ? 'first-out' : ''));

    const body = table.createTBody();
    const n = inputs.length;
    for (let r = 0; r < 1 << n; r++) {
      const overrides = new Map();
      const bits = inputs.map((c, i) => {
        const bit = ((r >> (n - 1 - i)) & 1) === 1;
        overrides.set(c.id, bit);
        return bit;
      });
      const { vals } = simulate(overrides);
      const row = body.insertRow();
      if (inputs.every((c, i) => c.value === bits[i])) row.className = 'current';
      bits.forEach((b) => addCell(row, 'td', b ? 1 : 0, b ? 'one' : ''));
      outputs.forEach((o, i) => {
        const v = vals.get(o.id);
        addCell(row, 'td', v ? 1 : 0, (v ? 'one' : '') + (i === 0 ? ' first-out' : ''));
      });
    }
    tableWrap.appendChild(table);
  }

  /* ---------- pointer interaction ---------- */
  function parsePin(node) {
    const [comp, kind, index] = node.getAttribute('data-pin').split('|');
    return { comp: +comp, kind, index: +index };
  }
  const samePin = (a, b) => a.comp === b.comp && a.kind === b.kind && a.index === b.index;

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const pt = toPoint(e);
    const pinEl = e.target.closest('[data-pin]');
    const compEl = e.target.closest('[data-comp]');
    const wireEl = e.target.closest('[data-wire]');

    if (pinEl) {
      const pin = parsePin(pinEl);
      if (wiring && wiring.sticky) {
        if (!samePin(pin, wiring.from)) connect(wiring.from, pin);
        wiring = null;
        render();
      } else {
        wiring = { from: pin, x: pt.x, y: pt.y, sticky: false };
        selected = null;
        render();
        canvas.setPointerCapture(e.pointerId);
      }
      return;
    }

    if (wiring) { wiring = null; }

    if (compEl) {
      const id = +compEl.getAttribute('data-comp');
      const c = getComp(id);
      selected = { kind: 'comp', id };
      drag = { id, dx: pt.x - c.x, dy: pt.y - c.y, sx: pt.x, sy: pt.y, moved: false };
      render();
      canvas.setPointerCapture(e.pointerId);
    } else if (wireEl) {
      selected = { kind: 'wire', id: +wireEl.getAttribute('data-wire') };
      render();
    } else {
      selected = null;
      pan = { sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
      board.classList.add('panning');
      render();
      canvas.setPointerCapture(e.pointerId);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const pt = toPoint(e);
    if (pan) {
      view.x = pan.vx + (e.clientX - pan.sx);
      view.y = pan.vy + (e.clientY - pan.sy);
      render();
    } else if (drag) {
      if (!drag.moved && Math.hypot(pt.x - drag.sx, pt.y - drag.sy) * view.z < 4) return;
      drag.moved = true;
      const c = getComp(drag.id);
      c.x = Math.round(pt.x - drag.dx);
      c.y = Math.round(pt.y - drag.dy);
      render();
    } else if (wiring) {
      wiring.x = pt.x;
      wiring.y = pt.y;
      render();
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    if (pan) { pan = null; board.classList.remove('panning'); }
    if (drag) {
      const c = getComp(drag.id);
      if (drag.moved) {
        commit();
      } else if (c && c.type === 'input') {
        c.value = !c.value;
        persist();
        render();
      }
      drag = null;
    }
    if (wiring && !wiring.sticky) {
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const pinEl = under && under.closest ? under.closest('[data-pin]') : null;
      if (pinEl) {
        const pin = parsePin(pinEl);
        if (samePin(pin, wiring.from)) {
          wiring.sticky = true;       // plain click: finish by clicking the other circle
          render();
        } else {
          connect(wiring.from, pin);
          wiring = null;
          render();
        }
      } else {
        wiring = null;
        render();
      }
    }
  });

  canvas.addEventListener('pointercancel', () => { drag = null; wiring = null; pan = null; board.classList.remove('panning'); render(); });

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const compEl = e.target.closest('[data-comp]');
    const wireEl = e.target.closest('[data-wire]');
    if (compEl) selected = { kind: 'comp', id: +compEl.getAttribute('data-comp') };
    else if (wireEl) selected = { kind: 'wire', id: +wireEl.getAttribute('data-wire') };
    else return;
    removeSelected();
  });

  /* ---------- palette (click or drag to add) ---------- */
  document.querySelectorAll('[data-add]').forEach((item) => {
    const type = item.getAttribute('data-add');
    item.addEventListener('click', () => {
      const k = addCount++ % 6;
      const r = canvas.getBoundingClientRect();
      const cx = (r.width / 2 - view.x) / view.z;
      const cy = (r.height / 2 - view.y) / view.z;
      addComp(type, cx - SIZE[type].w / 2 + (k - 2.5) * 100, cy - SIZE[type].h / 2 + (k % 2 ? 45 : -45));
    });
    item.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', type);
      e.dataTransfer.effectAllowed = 'copy';
    });
  });

  canvas.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  canvas.addEventListener('drop', (e) => {
    e.preventDefault();
    const type = e.dataTransfer.getData('text/plain');
    if (!SIZE[type]) return;
    const pt = toPoint(e);
    addComp(type, pt.x - SIZE[type].w / 2, pt.y - SIZE[type].h / 2);
  });

  document.querySelectorAll('[data-example]').forEach((item) => {
    item.addEventListener('click', () => {
      if (state.comps.length && !window.confirm('Replace the current circuit with this example?')) return;
      build(EXAMPLES[item.getAttribute('data-example')]);
    });
  });

  /* ---------- toolbar ---------- */
  btn.undo.addEventListener('click', undo);
  btn.redo.addEventListener('click', redo);
  btn.rename.addEventListener('click', renameSelected);
  btn.del.addEventListener('click', removeSelected);
  btn.clear.addEventListener('click', () => {
    if (!state.comps.length) return;
    if (!window.confirm('Remove everything from the canvas?')) return;
    state.comps = []; state.wires = []; selected = null; wiring = null;
    commit();
  });

  btn.save.addEventListener('click', () => {
    const data = JSON.stringify({ app: 'logic-gates-simulator', version: 1, comps: state.comps, wires: state.wires }, null, 2);
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'circuit.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  btn.open.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const clean = validate(JSON.parse(reader.result));
        state.comps = clean.comps;
        state.wires = clean.wires;
        state.nextId = Math.max(0, ...clean.comps.map((c) => c.id), ...clean.wires.map((w) => w.id)) + 1;
        selected = null; wiring = null;
        computeFit();
        commit();
      } catch (err) {
        notice('Could not open that file. Choose a circuit file saved from this app.');
      }
    };
    reader.readAsText(file);
  });

  function validate(obj) {
    if (!obj || !Array.isArray(obj.comps) || !Array.isArray(obj.wires)) throw new Error('bad file');
    const ids = new Set();
    const comps = obj.comps.map((c) => {
      if (!SIZE[c.type] || !Number.isInteger(c.id) || ids.has(c.id) || !Number.isFinite(c.x) || !Number.isFinite(c.y)) throw new Error('bad component');
      ids.add(c.id);
      const clean = { id: c.id, type: c.type, x: c.x, y: c.y };
      if (c.type === 'input') { clean.value = !!c.value; clean.label = String(c.label || 'I'); }
      if (c.type === 'output') { clean.label = String(c.label || 'Q'); }
      return clean;
    });
    const find = (id) => comps.find((c) => c.id === id);
    const wires = obj.wires.map((w) => {
      const from = find(w.from);
      const to = find(w.to);
      if (!Number.isInteger(w.id) || !from || !to || !PINS[from.type].out || !PINS[to.type].ins[w.pin]) throw new Error('bad wire');
      return { id: w.id, from: w.from, to: w.to, pin: w.pin };
    });
    return { comps, wires };
  }

  /* ---------- zoom, pan and fit ---------- */
  function zoomAt(newZ, cx, cy) {
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, newZ));
    view.x = cx - (cx - view.x) * (z / view.z);
    view.y = cy - (cy - view.y) * (z / view.z);
    view.z = z;
    render();
  }

  function zoomCenter(factor) {
    const r = canvas.getBoundingClientRect();
    zoomAt(view.z * factor, r.width / 2, r.height / 2);
  }

  // Sets the view so the whole circuit is visible (does not redraw).
  function computeFit() {
    const r = canvas.getBoundingClientRect();
    if (!state.comps.length || r.width < 100 || r.height < 100) { view = { x: 0, y: 0, z: 1 }; return; }
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    state.comps.forEach((c) => {
      x1 = Math.min(x1, c.x - 12);
      y1 = Math.min(y1, c.y - 26);
      x2 = Math.max(x2, c.x + SIZE[c.type].w + 22);
      y2 = Math.max(y2, c.y + SIZE[c.type].h + 30);
    });
    const pad = 40;
    const z = Math.min(1.4, Math.max(MIN_ZOOM, Math.min((r.width - pad * 2) / (x2 - x1), (r.height - pad * 2) / (y2 - y1))));
    view = { z, x: (r.width - (x2 - x1) * z) / 2 - x1 * z, y: (r.height - (y2 - y1) * z) / 2 - y1 * z };
  }

  btn.zoomIn.addEventListener('click', () => zoomCenter(1.2));
  btn.zoomOut.addEventListener('click', () => zoomCenter(1 / 1.2));
  btn.fit.addEventListener('click', () => { computeFit(); render(); });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) {
      zoomAt(view.z * Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    } else {
      view.x -= e.deltaX;
      view.y -= e.deltaY;
      render();
    }
  }, { passive: false });

  /* ---------- inspector tabs ---------- */
  document.querySelectorAll('[data-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      const name = tab.getAttribute('data-tab');
      document.querySelectorAll('[data-tab]').forEach((t) => {
        const on = t === tab;
        t.classList.toggle('active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      document.getElementById('panel-analysis').hidden = name !== 'analysis';
      document.getElementById('panel-help').hidden = name !== 'help';
    });
  });

  /* ---------- keyboard ---------- */
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { if (selected) { e.preventDefault(); removeSelected(); } }
    else if (e.key === 'F2') { e.preventDefault(); renameSelected(); }
    else if (e.key === 'Escape') { wiring = null; selected = null; render(); }
  });

  /* ---------- start ---------- */
  (function init() {
    let saved = null;
    try { saved = localStorage.getItem(STORAGE_KEY); } catch (_) { /* ignore */ }
    if (saved) {
      try {
        const clean = validate(JSON.parse(saved));
        state.comps = clean.comps;
        state.wires = clean.wires;
        state.nextId = Math.max(0, ...clean.comps.map((c) => c.id), ...clean.wires.map((w) => w.id)) + 1;
        history = [snapshot()];
        computeFit();
        render();
        return;
      } catch (_) { /* fall through to the example */ }
    }
    build(EXAMPLES.xor);
  })();
})();
