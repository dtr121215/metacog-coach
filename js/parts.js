// 화면 부품: DOM 도우미, 눈금자, 채점 표시, 차트
"use strict";
/* ===== DOM 도우미 ===== */
const PROPS = new Set(["value", "checked", "disabled", "hidden", "tabIndex", "htmlFor", "selected"]);
function add(node, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) add(node, k);
    else node.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}
function el(spec, attrs, ...kids) {
  const parts = spec.split(".");
  const node = document.createElement(parts[0] || "div");
  if (parts.length > 1) node.className = parts.slice(1).join(" ");
  if (attrs != null && (typeof attrs !== "object" || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  if (attrs) for (const k of Object.keys(attrs)) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k.slice(0, 2) === "on" && typeof v === "function") node.addEventListener(k.slice(2), v);
    else if (k === "class") { if (v) node.className = (node.className ? node.className + " " : "") + v; }
    else if (PROPS.has(k)) node[k] = v;
    else node.setAttribute(k, v === true ? "" : String(v));
  }
  add(node, kids);
  return node;
}
function sv(tag, attrs, ...kids) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  if (attrs) for (const k of Object.keys(attrs)) if (attrs[k] != null) node.setAttribute(k, String(attrs[k]));
  add(node, kids);
  return node;
}
const reducedMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ===== 눈금자 ===== */
function rulerTrack(labels) {
  const track = el("div.ruler-track");
  for (let v = 0; v <= 100; v += 5) track.append(el("i.tick" + (v % 10 ? "" : ".major"), {style: `left:${v}%`}));
  if (labels) for (let v = 0; v <= 100; v += 10) track.append(el("span.tick-n.num" + (v % 50 ? ".minor" : ""), {style: `left:${v}%`}, String(v)));
  return track;
}
/* 내 예상(파랑)과 실제(빨강)를 한 자 위에 놓고, 둘 사이를 형광펜으로 칠한다 */
function gapRuler(m, mini) {
  const c = pct(m.conf), a = pct(m.acc), lo = Math.min(c, a), hi = Math.max(c, a);
  const track = rulerTrack(!mini);
  track.prepend(el("div.gap-band", {style: `left:${lo}%;width:${hi - lo}%`}));
  track.append(el("i.pin.pen", {style: `left:${c}%`}), el("i.pin.grade", {style: `left:${a}%`}));
  const label = `내 예상 ${c}퍼센트, 실제 정답률 ${a}퍼센트, 차이 ${hi - lo}퍼센트포인트`;
  if (mini) return el("div.gap.mini", {role: "img", "aria-label": label}, el("div.ruler", track));
  const flag = (cls, v, name) => el("div.gap-flag." + cls, {style: `left:${v}%`, "data-edge": v < 14 ? "l" : v > 86 ? "r" : null},
    el("span.lbl", el("span", name), el("b.num", v + "%")));
  return el("div.gap", {role: "img", "aria-label": label},
    el("div.gap-row", flag("pen", c, "내 예상")),
    el("div.ruler", track),
    el("div.gap-row", flag("grade", a, "실제")));
}

/* ===== 채점 표시: 문항 번호 + 맞음(초록) / 애매(주황, 자신 없이 맞힘) / 틀림(빨강) ===== */
const MARK_WORD = {ok: "맞음", unsure: "애매", no: "틀림"};
function gradeMark(kind, n) {
  return el("span.mark." + kind,
    el("span.num", String(n)),
    el("span.mark-word", MARK_WORD[kind]));
}

function revealBox(it) {
  const box = el("div.reveal");
  box.append(el("h3", it.type === "mcq" ? "정답" : "모범답안"),
    el("p.ans", it.type === "mcq" ? `${CIRCLED[it.answer] || it.answer + 1} ${it.choices[it.answer]}` : it.answer));
  if (it.explanation) box.append(el("h3", "해설"), el("p", it.explanation));
  if (it.source) box.append(el("h3", "자료에서"), el("blockquote.src", it.source));
  return box;
}

function figures(m) {
  const v = gapVerdict(m.gap);
  const cell = (label, val, note) => el("div", el("div.fig-label", label), el("div.fig-val.num", val), el("div.fig-note", note));
  return el("div.figures",
    cell("정답률", pct(m.acc) + "%", `${m.n}문항 중 ${m.right}문항`),
    cell("평균 자신감", pct(m.conf) + "%", `실제와 ${signed(m.gap)}%p, ${v.tag}`),
    cell("Brier 점수", m.brier.toFixed(2), brierWord(m.brier)));
}
const brierHelp = () => el("details.plain",
  el("summary", "Brier 점수 읽는 법"),
  el("p", "문항마다 (자신감 − 결과)²을 구해 평균한 값이에요. 결과는 맞으면 1, 틀리면 0이에요. 0이면 예상이 완벽하게 맞은 것이고, 모든 문항에 50%라고 답하면 0.25가 나와요. 자신 있게 틀릴수록 값이 크게 올라가요."));

/* ===== 차트 ===== */
function chartWidth() {
  const host = document.getElementById("main");
  return clamp(Math.floor((host && host.clientWidth) || 640), 260, 672);
}
function trendChart(rows, W) {
  const H = 236, L = 40, R = 14, T = 12, B = 30;
  const X = i => (rows.length === 1 ? L + (W - L - R) / 2 : L + (i * (W - L - R)) / (rows.length - 1));
  const Y = v => T + (1 - v) * (H - T - B);
  const first = rows[0], last = rows[rows.length - 1];
  const s = sv("svg", {class: "chart", viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img",
    "aria-label": `시험 ${rows.length}회의 평균 자신감과 정답률. 첫 시험은 자신감 ${pct(first.conf)}퍼센트에 정답률 ${pct(first.acc)}퍼센트, 최근 시험은 자신감 ${pct(last.conf)}퍼센트에 정답률 ${pct(last.acc)}퍼센트.`});
  for (const g of [0, 0.25, 0.5, 0.75, 1]) {
    s.append(sv("line", {class: g ? "grid" : "axis", x1: L, x2: W - R, y1: Y(g), y2: Y(g)}),
      sv("text", {x: L - 7, y: Y(g) + 4, "text-anchor": "end"}, pct(g) + (g === 1 ? "%" : "")));
  }
  const top = rows.map((r, i) => `${X(i).toFixed(1)},${Y(r.conf).toFixed(1)}`);
  const bot = rows.map((r, i) => `${X(i).toFixed(1)},${Y(r.acc).toFixed(1)}`);
  if (rows.length > 1) {
    s.append(sv("polygon", {class: "f-mark", points: top.concat(bot.slice().reverse()).join(" ")}),
      sv("polyline", {class: "l-pen", points: top.join(" ")}),
      sv("polyline", {class: "l-grade", points: bot.join(" ")}));
  } else {
    const y1 = Math.min(Y(first.conf), Y(first.acc)), y2 = Math.max(Y(first.conf), Y(first.acc));
    s.append(sv("rect", {class: "f-mark", x: X(0) - 12, width: 24, y: y1, height: Math.max(1, y2 - y1)}));
  }
  rows.forEach((r, i) => {
    s.append(sv("circle", {class: "f-pen", cx: X(i), cy: Y(r.conf), r: 4.5}),
      sv("rect", {class: "f-grade", x: X(i) - 4, y: Y(r.acc) - 4, width: 8, height: 8}));
  });
  const every = Math.ceil(rows.length / (W < 420 ? 6 : 12));
  rows.forEach((r, i) => { if (i % every === 0) s.append(sv("text", {x: X(i), y: H - 9, "text-anchor": "middle"}, `${i + 1}회`)); });
  return s;
}
function brierChart(rows, W) {
  const H = 170, L = 40, R = 14, T = 12, B = 30, MAX = 0.5;
  const X = i => (rows.length === 1 ? L + (W - L - R) / 2 : L + (i * (W - L - R)) / (rows.length - 1));
  const Y = v => T + (1 - Math.min(v, MAX) / MAX) * (H - T - B);
  const s = sv("svg", {class: "chart", viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img",
    "aria-label": `시험별 Brier 점수. ${rows.map((r, i) => `${i + 1}회 ${r.brier.toFixed(2)}`).join(", ")}. 낮을수록 정확해요.`});
  for (const g of [0, 0.25, 0.5]) {
    s.append(sv("line", {class: g === 0 ? "axis" : g === 0.25 ? "dash" : "grid", x1: L, x2: W - R, y1: Y(g), y2: Y(g)}),
      sv("text", {x: L - 7, y: Y(g) + 4, "text-anchor": "end"}, g.toFixed(2)));
  }
  s.append(sv("text", {x: W - R, y: Y(0.25) - 6, "text-anchor": "end"}, "모든 문항에 50%라고 답한 수준"));
  if (rows.length > 1) s.append(sv("polyline", {class: "l-print", points: rows.map((r, i) => `${X(i).toFixed(1)},${Y(r.brier).toFixed(1)}`).join(" ")}));
  rows.forEach((r, i) => s.append(sv("circle", {class: "f-print", cx: X(i), cy: Y(r.brier), r: 4})));
  const every = Math.ceil(rows.length / (W < 420 ? 6 : 12));
  rows.forEach((r, i) => { if (i % every === 0) s.append(sv("text", {x: X(i), y: H - 9, "text-anchor": "middle"}, `${i + 1}회`)); });
  return s;
}
const BINS = [[0, 19], [20, 39], [40, 59], [60, 79], [80, 100]];
function calibBins(items) {
  return BINS.map(([a, b]) => {
    const its = items.filter(i => i.confidence >= a && i.confidence <= b);
    return {label: `${a}~${b}%`, n: its.length, conf: mean(its.map(i => i.confidence / 100)), acc: its.length ? its.filter(i => i.correct).length / its.length : 0};
  });
}
function calibChart(bins, size) {
  const W = size, H = size, L = 42, R = 14, T = 26, B = 40;
  const X = v => L + v * (W - L - R), Y = v => T + (1 - v) * (H - T - B);
  const pts = bins.filter(b => b.n);
  const s = sv("svg", {class: "chart", viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img",
    "aria-label": "자신감 구간별 실제 정답률. " + pts.map(b => `자신감 ${b.label}라고 한 ${b.n}문항의 정답률 ${pct(b.acc)}퍼센트`).join(", ") + "."});
  for (const g of [0, 0.5, 1]) {
    s.append(sv("line", {class: g ? "grid" : "axis", x1: L, x2: W - R, y1: Y(g), y2: Y(g)}),
      sv("line", {class: g ? "grid" : "axis", x1: X(g), x2: X(g), y1: T, y2: H - B}),
      sv("text", {x: L - 7, y: Y(g) + 4, "text-anchor": "end"}, pct(g)),
      sv("text", {x: X(g), y: H - B + 16, "text-anchor": "middle"}, pct(g)));
  }
  s.append(sv("line", {class: "dash", x1: X(0), y1: Y(0), x2: X(1), y2: Y(1)}),
    sv("text", {x: L, y: 14}, "실제 정답률(%)"),
    sv("text", {x: W - R, y: H - 6, "text-anchor": "end"}, "내가 적은 자신감(%)"),
    sv("text", {x: X(0.97), y: Y(0.06), "text-anchor": "end"}, "선 아래: 과신"),
    sv("text", {x: X(0.04), y: Y(0.92)}, "선 위: 과소확신"));
  if (pts.length > 1) s.append(sv("polyline", {class: "l-print", points: pts.map(b => `${X(b.conf).toFixed(1)},${Y(b.acc).toFixed(1)}`).join(" ")}));
  for (const b of pts) s.append(sv("circle", {class: "f-print", cx: X(b.conf), cy: Y(b.acc), r: (3 + Math.min(7, Math.sqrt(b.n) * 1.6)).toFixed(1)}));
  return s;
}
