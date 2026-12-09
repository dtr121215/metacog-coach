// 화면별 동작: 홈, 자료 올리기, 시험, 채점, 결과, 코칭, 리포트
"use strict";
/* ===== 상태와 화면 전환 ===== */
const S = {
  view: "home", focus: false,
  setup: null, gen: null, quiz: null, draft: null, grade: null,
  resultId: null, fresh: null, coach: null, filter: "all",
  notesId: null, notesJob: null, notesError: null,
  aiHook: null, storeHook: null,
};
const THREADS = new Map();
const VIEWS = {};
let main = null, toast = null, toastTimer = 0;

function flash(text) {
  if (!toast) return;
  toast.textContent = text;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 7000);
}
function render() {
  S.aiHook = S.storeHook = null;
  main.replaceChildren((VIEWS[S.view] || VIEWS.home)());
  const tab = S.view === "report" || S.view === "notes" ? S.view : "home";
  for (const b of document.querySelectorAll(".nav button")) {
    if (b.dataset.view === tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  }
  if (S.focus) {
    S.focus = false;
    window.scrollTo(0, 0);
    const h = main.querySelector("[data-focus]");
    if (h) h.focus({preventScroll: true});
  }
}
function go(view, patch) {
  if (patch) Object.assign(S, patch);
  S.view = view;
  S.focus = true;
  render();
}
const title = text => el("h1", {tabIndex: -1, "data-focus": true}, text);
// 자주 보지 않는 내용은 접어 둔다
const fold = (label, ...kids) => el("details.fold", el("summary", label), el("div.fold-body", kids));
const button = (cls, label, onclick, attrs) => el("button.btn" + (cls ? "." + cls : ""), Object.assign({type: "button", onclick}, attrs || {}), label);
function saveDraft() { S.draft = S.quiz; lsSet(LS_DRAFT, S.quiz); }
function dropDraft() { S.draft = null; lsSet(LS_DRAFT, null); }

/* ===== 홈 ===== */
VIEWS.home = () => {
  S.aiHook = S.storeHook = () => { if (S.view === "home") render(); };
  const box = el("div");
  const done = finished();
  const items = done.flatMap(s => s.items);
  const hero = el("section.hero");
  hero.append(el("p.kicker", "메타인지 훈련"), title("안다고 생각한 만큼 알고 있을까요?"));
  box.append(hero);
  if (!Store.ready) {
    hero.append(el("p.soft", "기록을 불러오는 중이에요."));
  } else if (!items.length) {
    // 첫 방문: 이 앱이 보여 줄 그림을 예시 숫자로 먼저 보여 준다
    hero.append(
      el("p.lead", "문제마다 ‘맞혔을 확률’을 함께 적으면, 내 예상과 실제 결과의 차이를 보여 드려요."),
      el("figure.hero-fig", gapRuler({conf: 0.8, acc: 0.5}),
        el("figcaption.small.soft", "예시: 80% 맞힐 거라 예상했는데 실제로는 50%. ", el("span.hl", "노란 칸"), "이 ‘안다고 착각한’ 만큼이에요.")));
    box.append(el("ol.steps3",
      el("li", el("b", "시험 보기"), el("span", "학습자료를 올리면 AI가 문제를 만들어요. 문제마다 자신감을 적어요.")),
      el("li", el("b", "코칭 받기"), el("span", "틀린 문제는 왜 틀렸는지 대화로 바로잡아요.")),
      el("li", el("b", "다시 보기"), el("span", "개념 정리와 복습 시험으로 착각한 개념을 메워요."))));
  } else {
    const m = metricsOf(items);
    hero.append(el("p.lead", `지금까지 시험 ${done.length}회, ${m.n}문항을 풀었어요. ${gapLine(m)}`), el("figure.hero-fig", gapRuler(m)));
  }

  if (S.draft) {
    const d = S.draft;
    box.append(el("div.note",
      `풀던 시험이 있어요. ${d.materialTitle}, ${d.items.length}문항 중 ${Math.min(d.pos, d.items.length)}문항을 풀었어요. 다른 시험을 시작하면 이 시험은 사라져요.`,
      el("div.actions", button("primary", "이어서 풀기", resumeDraft), button("link", "버리기", () => { dropDraft(); S.quiz = null; render(); }))));
  }

  const off = AI.status === "none";
  box.append(el("div.actions",
    button("primary", "새 학습자료로 시험 만들기", () => openSetup(null), {disabled: off}),
    button("", "파일로 개념 정리하기", () => openSetup(null, "notes"), {disabled: off}),
    button("link", "예시 문제로 체험하기", startSample)));
  if (off) box.append(el("p.note", "AI가 연결되지 않아 새 문제를 만들 수 없어요. 예시 문제와 지난 문제 복습은 할 수 있어요."));

  if (Store.ready && Store.materials.length) {
    box.append(el("h2", "내 학습자료"), el("ul.rows", Store.materials.map(materialRow)));
  }
  box.append(el("details.plain", {style: "margin-top:36px"},
    el("summary", "이 도구가 근거로 삼은 연구"),
    el("ul",
      el("li", "문항마다 자신감을 적고 정답 여부와 비교하기: Fleming & Lau (2014), How to measure metacognition"),
      el("li", "다시 읽는 대신 직접 답해 보는 시험: Roediger & Karpicke (2006), Test-enhanced learning"),
      el("li", "시간 간격을 두고 다시 보는 복습 시험: Dunlosky 외 (2013), Improving students’ learning with effective learning techniques"),
      el("li", "예상과 실제 결과를 비교하는 훈련: Händel 외 (2020), Enhanced monitoring accuracy and test performance"))));
  return box;
};

function materialRow(m) {
  const ses = finished().filter(s => s.materialId === m.id);
  const last = ses[ses.length - 1];
  const li = el("li");
  li.append(el("h3.row-title", m.title),
    el("p.row-meta", `개념 ${m.concepts.length}개, 시험 ${ses.length}회` + (last ? `, 마지막 시험 ${fmtDate(last.finishedAt)}` : "")));
  if (last) {
    const lm = metricsOf(last.items);
    li.append(gapRuler(lm, true), el("p.row-meta", `마지막 시험에서 내 예상 ${pct(lm.conf)}%, 실제 ${pct(lm.acc)}%`));
  }
  const states = [...conceptStates(m.id).values()], now = Date.now();
  const due = states.filter(c => c.due <= now).sort((a, b) => weakRank(a) - weakRank(b));
  const weak = states.filter(c => c.last.outcome !== "solid").sort((a, b) => weakRank(a) - weakRank(b));
  let target = null;
  if (due.length) {
    li.append(el("p.row-line", el("span.hl", `복습할 때가 된 개념 ${due.length}개`), ": " + names(due)));
    target = button("", "복습 시험 만들기", () => startTargeted(m.id, "review"));
  } else if (weak.length) {
    li.append(el("p.row-line", `취약 개념 ${weak.length}개: ${names(weak)}. ${dueText(Math.min(...weak.map(c => c.due)))} 복습하면 좋아요.`));
    target = button("", "지금 재시험 만들기", () => startTargeted(m.id, "retest"));
  } else if (states.length) {
    li.append(el("p.row-line", `모든 개념이 안정 상태예요. 다음 복습은 ${fmtDate(Math.min(...states.map(c => c.due)))}이에요.`));
  }
  const del = button("link", "삭제", () => {
    if (del.dataset.sure) { Store.removeMaterial(m.id); if (S.draft && S.draft.materialId === m.id) { dropDraft(); S.quiz = null; } render(); return; }
    del.dataset.sure = "1";
    del.textContent = "시험 기록까지 지워져요. 한 번 더 누르면 삭제해요";
    setTimeout(() => { if (del.isConnected) { delete del.dataset.sure; del.textContent = "삭제"; } }, 5000);
  });
  li.append(el("div.row-actions", target,
    button(target ? "quiet" : "", "새 시험 만들기", () => (AI.status === "none" && m.id === SAMPLE.id ? startSample() : openSetup(m.id)), {disabled: AI.status === "none" && m.id !== SAMPLE.id}),
    button("quiet", "개념 정리", () => openNotes(m.id)),
    last ? button("quiet", "지난 결과", () => go("result", {resultId: last.id})) : null,
    del));
  return li;
}

async function startSample() {
  if (!Store.ready) flash("기록을 불러온 다음 바로 시작할게요.");
  await Store.whenReady;
  let m = getMaterial(SAMPLE.id);
  if (!m) {
    m = {id: SAMPLE.id, title: SAMPLE.title, text: SAMPLE.text, source: "sample", concepts: SAMPLE.concepts.map(c => Object.assign({}, c)), createdAt: Date.now(), config: {n: 6, mix: "mcq"}};
    Store.putMaterial(m);
  }
  const first = !finished().some(s => s.materialId === m.id);
  startSession(m, SAMPLE.bank.map(reshuffle), first ? "first" : "new", null);
}
function startSession(material, questions, kind, targets) {
  S.quiz = {
    id: newId(), materialId: material.id, materialTitle: material.title, kind, targets: targets || null,
    createdAt: Date.now(), finishedAt: null, pos: 0,
    items: questions.map((q, i) => Object.assign({}, q, {id: "q" + (i + 1), response: null, skipped: false, confidence: null, correct: null, note: "", coach: null})),
  };
  S.grade = null;
  saveDraft();
  go("quiz");
}
function resumeDraft() {
  if (!S.draft) return;
  S.quiz = S.draft;
  S.grade = null;
  if (S.quiz.pos >= S.quiz.items.length) finishQuiz(); else go("quiz");
}

/* ===== 자료 올리기와 시험 설정 ===== */
// purpose: "quiz"(문제 만들기) 또는 "notes"(파일을 올려 개념 정리만 하기)
function openSetup(materialId, purpose) {
  const m = materialId ? getMaterial(materialId) : null;
  const cfg = (m && m.config) || {};
  go("setup", {setup: {purpose: purpose || "quiz", materialId: m ? m.id : null, title: "", text: "", pages: null, from: 1, to: 1, n: cfg.n || 8, mix: cfg.mix || "mixed", error: "", reading: ""}});
}
const joinPages = st => st.pages.slice(st.from - 1, st.to).join("\n\n");

async function takeFile(file) {
  const st = S.setup;
  if (!file || !st) return;
  const name = file.name || "";
  const isPdf = /\.pdf$/i.test(name) || file.type === "application/pdf";
  const isText = /\.(txt|md|markdown|text)$/i.test(name) || /^text\//.test(file.type || "");
  st.error = "";
  if (!isPdf && !isText) {
    st.error = "PDF나 텍스트 파일만 읽을 수 있어요. 다른 형식은 내용을 복사해서 붙여 넣어 주세요.";
    return render();
  }
  st.reading = "파일을 읽는 중이에요.";
  render();
  try {
    if (isPdf) {
      const {pages, total} = await readPdf(file, (i, n) => {
        if (S.setup !== st || S.view !== "setup") return false;
        const s = document.getElementById("reading");
        if (s) s.textContent = `PDF를 읽는 중이에요. ${i} / ${n}쪽`;
      });
      if (S.setup !== st) return;
      if (pages.join("").length < 40) throw {code: "pdf_empty"};
      st.pages = pages; st.pagesTotal = total; st.from = 1; st.to = fitPages(pages, 1); st.text = joinPages(st);
    } else {
      st.pages = null;
      st.text = tidy(await file.text());
    }
    if (!st.title || st.title === st.autoTitle) { st.autoTitle = name.replace(/\.[^.]+$/, "").slice(0, 40); st.title = st.autoTitle; }
  } catch (e) {
    st.error = e && e.code === "pdf_empty" ? "이 PDF에서는 글자를 찾지 못했어요. 스캔한 문서일 수 있어요. 내용을 복사해서 붙여 넣어 주세요."
      : e && e.code === "pdf_lib" ? "PDF 읽기 도구를 불러오지 못했어요. 내용을 복사해서 붙여 넣어 주세요."
      : "파일을 읽지 못했어요. 내용을 복사해서 붙여 넣어 주세요.";
  }
  st.reading = "";
  if (S.setup === st && S.view === "setup") render();
}

VIEWS.setup = () => {
  const st = S.setup;
  if (!st) return VIEWS.home();
  const m = st.materialId ? getMaterial(st.materialId) : null;
  const forNotes = st.purpose === "notes";
  const verb = forNotes ? "개념 정리 만들기" : "문제 만들기";
  const box = el("div");
  const submit = button("primary", verb, submitSetup);
  let textLen = () => MIN_CHARS;
  const sync = () => {
    const off = AI.status !== "ready";
    submit.disabled = off || !!st.reading || (!m && textLen() < MIN_CHARS);
    submit.textContent = AI.status === "checking" ? "AI 연결을 확인하는 중이에요" : verb;
  };
  S.aiHook = () => { if (S.view === "setup") { if (AI.status === "none") render(); else sync(); } };

  box.append(title(forNotes ? "파일로 개념 정리하기" : m ? "새 시험 만들기" : "새 학습자료로 시험 만들기"));
  if (forNotes) box.append(el("p.lead", "PDF나 글을 넣으면 핵심 개념과 헷갈리기 쉬운 부분을 정리해 드려요. 정리한 자료로 나중에 시험도 볼 수 있어요."));
  if (AI.status === "none") {
    box.append(el("p.note", `이 화면에서는 AI를 쓸 수 없어서 새 ${forNotes ? "정리를" : "문제를"} 만들 수 없어요.`), el("div.actions", button("", "돌아가기", () => go(forNotes ? "notes" : "home"))));
    return box;
  }
  if (m) {
    box.append(el("p.meta", `${m.title}, 개념 ${m.concepts.length}개. 지난 시험과 겹치지 않는 문제로 만들어요.`));
  } else {
    const count = el("p.hint", {id: "count", role: "status"});
    const ta = el("textarea.paste", {id: "paste", "aria-describedby": "count", placeholder: "강의자료나 필기 내용을 여기에 붙여 넣으세요. PDF나 텍스트 파일을 끌어다 놓아도 돼요."});
    ta.value = st.text;
    textLen = () => tidy(st.text).length;
    const paintCount = () => {
      const n = textLen();
      const can = forNotes ? "정리할" : "문제를 만들";
      count.textContent = !n ? `${MIN_CHARS}자 이상이면 ${can} 수 있어요.`
        : n < MIN_CHARS ? `${fmtInt(n)}자. ${MIN_CHARS}자 이상이어야 ${can} 수 있어요.`
        : n > MAX_CHARS ? `${fmtInt(n)}자. 앞에서부터 ${fmtInt(MAX_CHARS)}자까지만 써요. 범위를 나눠서 올리면 더 꼼꼼하게 볼 수 있어요.`
        : `${fmtInt(n)}자`;
      sync();
    };
    ta.addEventListener("input", () => { st.text = ta.value; paintCount(); });
    ta.addEventListener("dragover", e => { e.preventDefault(); ta.classList.add("is-over"); });
    ta.addEventListener("dragleave", () => ta.classList.remove("is-over"));
    ta.addEventListener("drop", e => {
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      ta.classList.remove("is-over");
      if (f) { e.preventDefault(); takeFile(f); }
    });
    const file = el("input", {type: "file", id: "file", accept: ".pdf,.txt,.md,application/pdf,text/plain,text/markdown"});
    file.addEventListener("change", () => { const f = file.files && file.files[0]; file.value = ""; takeFile(f); });
    const field = el("div.field",
      el("label", {for: "paste"}, "학습자료"),
      el("div.file-row", file, el("label.btn", {for: "file"}, "PDF나 텍스트 파일 고르기"), st.reading ? el("span.soft", {id: "reading", role: "status"}, st.reading) : null),
      ta, count);
    if (st.pages && st.pages.length > 1) {
      const from = el("input", {type: "number", id: "from", min: "1", max: String(st.pages.length), "aria-label": "시작 쪽"});
      const to = el("input", {type: "number", id: "to", min: "1", max: String(st.pages.length), "aria-label": "끝 쪽"});
      from.value = st.from; to.value = st.to;
      const apply = () => {
        const a = clamp(Math.round(Number(from.value)) || 1, 1, st.pages.length);
        const b = clamp(Math.round(Number(to.value)) || a, a, st.pages.length);
        st.from = a; st.to = b; from.value = a; to.value = b;
        st.text = joinPages(st); ta.value = st.text; paintCount();
      };
      from.addEventListener("change", apply); to.addEventListener("change", apply);
      field.append(el("div.pages", `전체 ${st.pages.length}쪽 가운데`, from, "쪽부터", to, "쪽까지 써요.",
        st.pagesTotal > st.pages.length ? ` 이 PDF는 ${st.pagesTotal}쪽인데 앞의 ${st.pages.length}쪽만 읽었어요.` : null));
    }
    box.append(field);
    const name = el("input.input", {type: "text", id: "title", maxlength: "40", placeholder: "예: 운영체제 5장 프로세스 동기화"});
    name.value = st.title;
    name.addEventListener("input", () => { st.title = name.value; });
    box.append(el("div.field", el("label", {for: "title"}, "자료 이름"), name, el("p.hint", "비워 두면 AI가 내용에 맞게 붙여요.")));
    queueMicrotask(paintCount);
  }
  const radios = (legend, key, options) => el("fieldset.field", el("legend", legend), el("div.opts", options.map(([val, label]) => {
    const input = el("input", {type: "radio", name: key, value: String(val), checked: st[key] === val});
    input.addEventListener("change", () => { st[key] = val; });
    return el("label.opt", input, el("span", label));
  })));
  if (!forNotes) {
    box.append(radios("문항 수", "n", [[5, "5문항"], [8, "8문항"], [10, "10문항"]]),
      radios("문제 유형", "mix", [["mixed", "객관식과 단답형 섞기"], ["mcq", "객관식만"], ["short", "단답형만"]]));
  }
  if (st.error) box.append(el("p.error", {role: "alert", style: "margin-top:18px"}, st.error));
  box.append(el("div.actions", submit, button("link", "취소", () => go(forNotes ? "notes" : "home"))));
  sync();
  return box;
};

function submitSetup() {
  const st = S.setup, m = st.materialId ? getMaterial(st.materialId) : null;
  st.error = "";
  if (st.purpose === "notes") return notesFromSetup(st);
  if (m) return generate({material: m, text: m.text, n: st.n, mix: st.mix, kind: "new", back: "setup"});
  generate({material: null, title: st.title.trim(), text: tidy(st.text).slice(0, MAX_CHARS), n: st.n, mix: st.mix, kind: "first", source: st.pages ? "pdf" : "text", back: "setup"});
}

/* ===== 문제 만들기 ===== */
async function generate(job) {
  const ctl = new AbortController();
  const g = {ctl, done: 0, n: job.n, paint: null};
  go("generating", {gen: g});
  const leave = message => {
    S.gen = null;
    if (job.back === "setup" && S.setup) { S.setup.error = message || ""; go("setup"); }
    else { if (message) flash(message); go(job.back === "result" && getSession(S.resultId) ? "result" : "home"); }
  };
  try {
    const out = await AI.json(buildPrompt(job), {
      modelTier: "default", cache: false, signal: ctl.signal,
      onText: ({text}) => { const k = (text.match(/"question"\s*:/g) || []).length; if (k !== g.done) { g.done = k; if (g.paint) g.paint(); } },
    });
    if (S.gen !== g) return;
    const res = checkGenerated(out, job);
    await Store.whenReady;
    if (S.gen !== g) return;
    let m = job.material;
    if (!m) {
      m = {id: newId(), title: job.title || res.title || "이름 없는 자료", text: job.text, source: job.source, concepts: res.concepts, createdAt: Date.now(), config: {n: job.n, mix: job.mix}};
      Store.putMaterial(m);
    } else {
      const cfg = m.config || {};
      const changed = res.concepts.length !== m.concepts.length || (!job.targets && (cfg.n !== job.n || cfg.mix !== job.mix));
      if (changed) {
        m = Object.assign({}, m, {concepts: res.concepts});
        if (!job.targets) m.config = {n: job.n, mix: job.mix};
        Store.putMaterial(m);
      }
    }
    S.gen = null; S.setup = null;
    startSession(m, res.questions, job.kind, job.targets || null);
  } catch (e) {
    if (S.gen !== g) return;
    leave(e && e.code === "cancelled" ? "" : aiMessage(e));
  }
}
VIEWS.generating = () => {
  const g = S.gen;
  if (!g) return VIEWS.home();
  const status = el("p", {role: "status"});
  g.paint = () => { status.textContent = g.done ? `문제를 쓰는 중이에요. ${Math.min(g.done, g.n)} / ${g.n}` : "자료를 읽고 핵심 개념을 고르는 중이에요."; };
  g.paint();
  return el("div", title("문제를 만들고 있어요"),
    el("div.wait", status, el("div.wait-bar", {"aria-hidden": "true"}, el("i")),
      el("p.hint", AI.remote ? "보통 1분쯤 걸려요." : "보통 1분쯤 걸려요. 처음 쓸 때는 Claude 사용을 허용할지 묻는 창이 먼저 뜰 수 있어요.")),
    el("div.actions", button("quiet", "만들기 취소", () => g.ctl.abort())));
};

async function startTargeted(materialId, kind, back) {
  const m = getMaterial(materialId);
  if (!m) return;
  if (AI.status === "checking") { flash("AI 연결을 확인하는 중이에요."); await AI.ready; }
  const states = conceptStates(materialId), now = Date.now();
  const list = [...states.values()].filter(c => (kind === "review" ? c.due <= now : c.last.outcome !== "solid")).sort((a, b) => weakRank(a) - weakRank(b)).slice(0, 6);
  if (!list.length) return flash("지금 다시 볼 개념이 없어요.");
  const targets = list.map(c => c.name);
  const n = clamp(targets.length * 2, 3, 10);
  if (AI.status === "ready") {
    return generate({material: m, text: m.text, n, mix: (m.config && m.config.mix) || "mixed", kind, targets, states, back: back || "home"});
  }
  const qs = reuseQuestions(m, targets, n);
  if (!qs.length) return flash("AI를 쓸 수 없어서 새 문제를 만들지 못했어요.");
  flash("AI를 쓸 수 없어서 지난 문제를 다시 냈어요.");
  startSession(m, qs, kind, targets);
}

/* ===== 시험: 답을 정한 다음, 채점 전에 자신감을 적는다 ===== */
const confWord = v => (v <= 10 ? "거의 찍었어요" : v <= 35 ? "틀렸을 것 같아요" : v <= 60 ? "반반이에요" : v <= 85 ? "맞았을 것 같아요" : "확실해요");

VIEWS.quiz = () => {
  const ses = S.quiz;
  if (!ses || ses.pos >= ses.items.length) return VIEWS.home();
  const total = ses.items.length, i = ses.pos, it = ses.items[i], isLast = i === total - 1;
  const box = el("div");
  box.append(el("div.q-top", el("span", ses.materialTitle), el("span.num", `${i + 1} / ${total}`)),
    el("ol.steps", {"aria-hidden": "true"}, ses.items.map((_, k) => el("li" + (k < i ? ".done" : k === i ? ".now" : "")))),
    el("h1.q-text", {tabIndex: -1, "data-focus": true}, el("span.q-num.num", `${i + 1}.`), it.question));

  let touched = it.confidence != null;
  const answered = () => (it.type === "mcq" ? it.response != null : it.skipped || (it.response || "").trim().length > 0);
  const out = el("output.conf-num.num", {for: "conf"}, touched ? it.confidence + "%" : "?");
  const word = el("span.soft");
  const range = el("input", {type: "range", id: "conf", min: "0", max: "100", step: "5", class: touched ? "" : "is-unset", "aria-describedby": "conf-help"});
  range.value = touched ? it.confidence : 50;
  const next = button("primary", isLast ? "채점하기" : "다음 문제", () => {
    if (next.disabled) return;
    next.disabled = true;
    ses.pos++;
    saveDraft();
    if (ses.pos >= total) finishQuiz(); else { S.focus = true; render(); }
  });
  const help = it.type === "mcq"
    ? `보기가 ${it.choices.length}개라서 완전히 찍었다면 ${Math.round(100 / it.choices.length)}%쯤이에요.`
    : "전혀 모르겠다면 0%, 틀릴 리 없다면 100%예요.";
  const confBox = el("div.conf",
    el("label.conf-q", {for: "conf"}, "이 답이 맞을 확률은 얼마라고 생각하나요?"),
    el("div.conf-read", out, word),
    el("div.ruler.conf-ruler", rulerTrack(true), range),
    el("p.hint", {id: "conf-help"}, help));
  const sync = () => {
    const ok = answered();
    confBox.classList.toggle("is-locked", !ok);
    range.disabled = !ok;
    next.disabled = !(ok && touched);
    word.textContent = touched ? confWord(it.confidence) : ok ? "눈금자를 눌러 정해 주세요" : "먼저 답을 정해 주세요";
  };
  const setConf = () => {
    touched = true;
    it.confidence = Number(range.value);
    range.classList.remove("is-unset");
    range.setAttribute("aria-valuetext", `${it.confidence}퍼센트, ${confWord(it.confidence)}`);
    out.textContent = it.confidence + "%";
    sync();
  };
  range.addEventListener("input", setConf);
  range.addEventListener("change", setConf);
  range.addEventListener("pointerdown", e => {
    const r = range.getBoundingClientRect();
    const x = clamp((e.clientX - r.left - 14) / Math.max(1, r.width - 28), 0, 1);
    range.value = String(Math.round(x * 20) * 5);
    setConf();
  });
  range.addEventListener("keydown", e => { if (/^(Arrow|Home|End|Page)/.test(e.key)) requestAnimationFrame(setConf); });

  if (it.type === "mcq") {
    const rows = it.choices.map((text, k) => {
      const input = el("input", {type: "radio", name: "choice", value: String(k), checked: it.response === k});
      const row = el("label.choice" + (it.response === k ? ".is-picked" : ""), input, el("span.bubble", String(k + 1)), el("span", text));
      input.addEventListener("change", () => { it.response = k; rows.forEach((r, j) => r.classList.toggle("is-picked", j === k)); sync(); });
      return row;
    });
    box.append(el("fieldset.choices", el("legend.sr", "보기"), rows));
  } else {
    const ta = el("textarea.answer", {id: "answer", rows: "2", "aria-label": "답", placeholder: "여기에 답을 쓰세요"});
    ta.value = it.skipped ? "" : it.response || "";
    const skipNote = el("span.soft.small", {hidden: !it.skipped}, "빈 답으로 냈어요. 답을 쓰면 다시 바뀌어요.");
    ta.addEventListener("input", () => { it.response = ta.value; it.skipped = false; skipNote.hidden = true; sync(); });
    box.append(ta, el("div.row-actions", {style: "margin-top:6px"},
      button("link", "모르겠어요", () => { it.skipped = true; it.response = ""; ta.value = ""; skipNote.hidden = false; sync(); }), skipNote));
  }
  box.append(confBox, el("div.actions.end", button("link", "나중에 이어서 풀기", () => { saveDraft(); go("home"); }), next));
  sync();
  return box;
};

/* ===== 채점 ===== */
async function gradeShort(pending) {
  const payload = pending.map(it => ({id: it.id, question: it.question, modelAnswer: it.answer, keyPoints: it.keyPoints || [], learnerAnswer: it.response}));
  // cache: false. 형식이 어긋난 응답이 5분 동안 그대로 재생되면 '다시 채점하기'가 계속 같은 실패를 되풀이한다
  const out = await AI.json(PROMPT_GRADE + JSON.stringify(payload, null, 1), {modelTier: "default", cache: false});
  const arr = Array.isArray(out) ? out : out && Array.isArray(out.results) ? out.results : null;
  if (!arr) throw {code: "bad_output"};
  const found = pending.map(it => arr.find(r => r && String(r.id) === it.id));
  if (found.some(r => !r || typeof r.correct !== "boolean")) throw {code: "bad_output"};
  pending.forEach((it, k) => { it.correct = found[k].correct; it.note = str(found[k].note, 300); });
}
async function finishQuiz() {
  const ses = S.quiz;
  if (!ses || (S.grade && S.grade.busy)) return;
  for (const it of ses.items) if (it.type === "mcq") it.correct = it.response === it.answer;
  const pending = [];
  for (const it of ses.items) {
    if (it.type !== "short" || it.correct != null) continue;
    const r = (it.response || "").trim();
    if (it.skipped || !r) { it.correct = false; it.note = "답을 쓰지 않았어요."; }
    else if (exact(r) === exact(it.answer)) it.correct = true;   // 모범답안과 글자가 같을 때만 AI 없이 정답 처리
    else pending.push(it);
  }
  if (pending.length) {
    S.grade = {busy: true, error: "", self: false};
    go("grading");
    try {
      await gradeShort(pending);
    } catch (e) {
      if (S.quiz !== ses) return;
      S.grade = {busy: false, error: aiMessage(e), self: false};
      if (S.view === "grading") render();
      return;
    }
    if (S.quiz !== ses) return;
  }
  completeSession();
}
async function completeSession() {
  const ses = S.quiz;
  if (!ses) return;
  await Store.whenReady;
  ses.finishedAt = Date.now();
  delete ses.pos;
  S.quiz = null; S.grade = null;
  dropDraft();
  Store.putSession(ses);
  go("result", {resultId: ses.id, fresh: ses.id});
}
VIEWS.grading = () => {
  const g = S.grade, ses = S.quiz;
  if (!g || !ses) return VIEWS.home();
  if (g.self) return selfGradeView(ses);
  const box = el("div");
  if (g.error) {
    box.append(title("채점을 마치지 못했어요"),
      el("p.error", {role: "alert"}, g.error),
      el("p", "객관식은 이미 채점했고, 직접 쓴 답만 남았어요."),
      el("div.actions", button("primary", "다시 채점하기", finishQuiz), button("", "모범답안 보고 직접 채점하기", () => { g.self = true; go("grading"); })));
  } else {
    box.append(title("쓴 답을 채점하고 있어요"),
      el("div.wait", el("p", {role: "status"}, "직접 쓴 답에 모범답안의 핵심이 들어 있는지 AI가 확인하는 중이에요."), el("div.wait-bar", {"aria-hidden": "true"}, el("i"))));
  }
  return box;
};
function selfGradeView(ses) {
  const pend = ses.items.filter(i => i.type === "short" && i.correct == null);
  const picks = new Map();
  const done = button("primary", "채점 마치기", () => {
    for (const it of pend) {
      it.correct = picks.get(it.id);
      it.note = "모범답안을 보고 직접 채점했어요.";
      if (!it.correct) it.coach = {cause: null, solved: false, revealed: true, turns: 0};
    }
    completeSession();
  }, {disabled: true});
  const list = el("ul.rows", pend.map(it => {
    const n = ses.items.indexOf(it) + 1;
    const opt = (val, label) => {
      const input = el("input", {type: "radio", name: "self-" + it.id, value: val});
      input.addEventListener("change", () => { picks.set(it.id, val === "y"); done.disabled = picks.size < pend.length; });
      return el("label.opt", input, el("span", label));
    };
    return el("li",
      el("p.g-q", `${n}. ${it.question}`),
      el("p.g-line", el("span.k", "내 답"), el("span.mine", answerText(it))),
      el("p.g-line", el("span.k", "모범답안"), it.answer),
      it.keyPoints && it.keyPoints.length ? el("p.g-line", el("span.k", "꼭 들어가야 할 핵심"), it.keyPoints.join(", ")) : null,
      el("fieldset.field", {style: "margin-top:10px"}, el("legend.sr", `${n}번 채점`), el("div.opts", opt("y", "맞았어요"), opt("n", "틀렸어요"))));
  }));
  return el("div", title("모범답안과 비교해서 직접 채점해 주세요"),
    el("p.meta", "핵심이 모두 들어 있으면 맞은 것으로, 하나라도 빠졌으면 틀린 것으로 표시해요."),
    list, el("div.actions.end", done));
}

/* ===== 진단 결과 ===== */
function knowledgeMap(ses) {
  const numOf = it => ses.items.indexOf(it) + 1;
  const jump = id => { const t = document.getElementById("g-" + id); if (t) t.scrollIntoView({behavior: reducedMotion() ? "auto" : "smooth", block: "start"}); };
  // tone: warn = 자신 있게 틀림(노랑, 가장 먼저 복습), unsure = 자신 없이 맞힘(주황, 다시 확인)
  const cell = (key, tone) => {
    const its = ses.items.filter(i => quadOf(i) === key);
    const note = tone === "warn" ? ", 가장 먼저 복습" : tone === "unsure" ? ", 다시 확인 필요" : "";
    return el("td" + (tone && its.length ? ".is-" + tone : ""),
      el("span.cell-label", QUAD[key].label),
      el("span.cell-count", its.length ? `${its.length}문항` + note : "없음"),
      el("div.chips", its.map(i => el("button.chip.num", {type: "button", "aria-label": `${numOf(i)}번 문제로 이동`, onclick: () => jump(i.id)}, String(numOf(i))))));
  };
  const side = (name, range) => el("th", {scope: "row"}, name, el("br"), el("span.num", range));
  return el("div.tbl-wrap", {tabindex: "0", role: "group", "aria-label": "표"}, el("table.kmap",
    el("thead", el("tr", el("td"), el("th", {scope: "col"}, "맞음"), el("th", {scope: "col"}, "틀림"))),
    el("tbody",
      el("tr", side("자신 있음", `${SURE}% 이상`), cell("sureRight"), cell("sureWrong", "warn")),
      el("tr", side("자신 없음", `${SURE}% 미만`), cell("unsureRight", "unsure"), cell("unsureWrong")))));
}
const QUAD_TONE = {sureWrong: "warn", unsureRight: "unsure"};
function gradedItem(ses, it, idx) {
  const q = quadOf(it), shaky = isShaky(it), body = el("div");
  body.append(el("p.g-q", it.question),
    el("p.g-line", el("span.k", "내 답"), el("span.mine", answerText(it))),
    el("p.g-line", el("span.k", "자신감"), el("span.num", it.confidence + "%"), " ", el(tagCls(QUAD_TONE[q]), QUAD[q].note)));
  if (it.type === "short" && it.note) body.append(el("p.g-line", el("span.k", "채점 메모"), it.note));
  if (shaky && !(it.coach && it.coach.revealed)) {
    body.append(el("p.g-line.unsure-line", "맞혔지만 자신이 없었어요. 정말 알고 맞힌 건지 이유를 다시 물어볼게요."));
  }
  if (!needsReview(it) || (it.coach && it.coach.revealed)) {
    body.append(el("details.plain", el("summary", it.correct ? "해설 보기" : "정답과 해설 보기"), revealBox(it)));
  } else {
    const started = it.coach && it.coach.cause;
    const label = shaky ? (started ? "다시 확인 이어서 하기" : "이유 다시 확인하기") : (started ? "코칭 이어서 하기" : "코칭 받기");
    body.append(el("div.row-actions", button(shaky ? "unsure" : "", label, () => openCoach(ses.id, it.id))));
  }
  return el("li", {id: "g-" + it.id}, gradeMark(markOf(it), idx + 1), body);
}
function sessionConceptTable(ses) {
  const states = conceptStates(ses.materialId), groups = new Map();
  for (const it of ses.items) { if (!groups.has(it.concept)) groups.set(it.concept, []); groups.get(it.concept).push(it); }
  const rows = [...groups].map(([name, its]) => {
    const right = its.filter(i => i.correct).length, conf = Math.round(mean(its.map(i => i.confidence)));
    const status = statusOf({last: groupOutcome(its)});
    const st = states.get(name);
    return el("tr", el("td", name), el("td.r.num", `${right} / ${its.length}`), el("td.r.num", conf + "%"),
      el("td.nw", el(tagCls(status.tone), status.text)), el("td.nw", st ? (st.due <= Date.now() ? "지금" : fmtDate(st.due)) : ""));
  });
  return el("div.tbl-wrap", {tabindex: "0", role: "group", "aria-label": "표"}, el("table.tbl",
    el("thead", el("tr", el("th", {scope: "col"}, "개념"), el("th.r", {scope: "col"}, "정답"), el("th.r", {scope: "col"}, "자신감"), el("th", {scope: "col"}, "상태"), el("th", {scope: "col"}, "다음 복습"))),
    el("tbody", rows)));
}
function beforeAfter(ses) {
  const states = conceptStates(ses.materialId), rows = [];
  for (const name of new Set(ses.items.map(i => i.concept))) {
    const st = states.get(name);
    const k = st ? st.log.findIndex(l => l.sessionId === ses.id) : -1;
    if (k < 1) continue;
    const a = st.log[k - 1], b = st.log[k];
    const show = l => `${outcomeWord(l)} (${l.right}/${l.n}, 자신감 ${Math.round(l.conf)}%)`;
    rows.push(el("tr", el("td", name), el("td", show(a)), el("td", a.outcome !== "solid" && b.outcome === "solid" ? el("span.hl", show(b)) : show(b))));
  }
  if (!rows.length) return null;
  return el("div.tbl-wrap", {tabindex: "0", role: "group", "aria-label": "표"}, el("table.tbl",
    el("thead", el("tr", el("th", {scope: "col"}, "개념"), el("th", {scope: "col"}, "지난번"), el("th", {scope: "col"}, "이번"))),
    el("tbody", rows)));
}

VIEWS.result = () => {
  const ses = getSession(S.resultId);
  if (!ses) return VIEWS.home();
  const m = metricsOf(ses.items), v = gapVerdict(m.gap);
  const fresh = S.fresh === ses.id;
  S.fresh = null;
  const wrong = ses.items.filter(i => !i.correct);
  const illusions = wrong.filter(i => i.confidence >= SURE);
  const shaky = ses.items.filter(isShaky);
  const open = i => !(i.coach && i.coach.revealed);
  const toCoach = ses.items.filter(i => needsReview(i) && open(i));
  const wrongLeft = wrong.filter(open).length, shakyLeft = shaky.filter(open).length;
  const weak = [...conceptStates(ses.materialId).values()].filter(c => c.last.outcome !== "solid");
  const box = el("div" + (fresh ? ".draw" : ""));

  const nextLine = [];
  if (illusions.length) nextLine.push(el("span.hl", `자신 있게 틀린 문제가 ${illusions.length}개 있어요.`), " 안다고 착각하기 쉬운 곳이라 가장 먼저 다시 봐야 해요.");
  else if (wrong.length) nextLine.push(`틀린 ${wrong.length}문제는 풀 때도 자신이 없던 곳이에요. 모른다는 걸 알고 있었으니 이제 채우기만 하면 돼요.`);
  if (shaky.length) nextLine.push(nextLine.length ? " " : "", el("span.hl-unsure", `자신 없이 맞힌 문제가 ${shaky.length}개 있어요.`), " 우연히 맞혔을 수 있어서 틀린 문제처럼 이유를 다시 확인하고 내일 다시 물어볼게요.");
  if (!nextLine.length) nextLine.push("모든 문제를 자신 있게 맞혔어요. 복습 날짜가 되면 다시 확인해 봐요.");
  const coachLabel = wrongLeft && shakyLeft ? `틀린 ${wrongLeft}문제와 자신 없이 맞힌 ${shakyLeft}문제 다시 보기`
    : wrongLeft ? `틀린 ${wrongLeft}문제 코칭 시작하기` : `자신 없이 맞힌 ${shakyLeft}문제 이유 확인하기`;

  box.append(title(v.head),
    el("p.meta", `${ses.materialTitle}, ${KIND[ses.kind] || "시험"}, ${fmtDate(ses.finishedAt)}`),
    el("figure.hero-fig", gapRuler(m)),
    el("p.lead", {style: "margin-top:16px"}, nextLine),
    figures(m), brierHelp(),
    m.n < 10 ? el("p.hint", {style: "margin-top:10px"}, "문항이 적으면 우연의 영향이 커요. 성장 리포트에서 누적 결과도 함께 확인해 보세요.") : null);
  if (toCoach.length) {
    box.append(el("div.actions", button("primary", coachLabel, () => openCoach(ses.id, null))));
  }

  box.append(el("h2", "아는 것과 모르는 것 나누기"), knowledgeMap(ses));
  box.append(el("h2", "문항별 채점"), el("ul.graded", ses.items.map((it, i) => gradedItem(ses, it, i))));
  const ba = beforeAfter(ses);
  if (ba) box.append(fold("지난번과 비교", ba));
  box.append(fold("개념별 결과와 다음 복습일", sessionConceptTable(ses),
    el("p.hint", {style: "margin-top:10px"}, `틀린 개념과 자신 없이 맞힌 개념은 하루 뒤에 다시 물어봐요. 모든 문항을 자신 있게 맞힌 개념만 ${STEPS.join("일, ")}일로 간격을 늘려 가며 다시 물어봐요.`)));

  box.append(el("div.actions",
    weak.length ? button(toCoach.length ? "" : "primary", `취약 개념 ${weak.length}개 재시험 만들기`, () => startTargeted(ses.materialId, "retest", "result")) : null,
    getMaterial(ses.materialId) ? button("quiet", "개념 정리 보기", () => openNotes(ses.materialId)) : null,
    button("quiet", "성장 리포트", () => go("report")),
    button("quiet", "홈으로", () => go("home"))));
  return box;
};

/* ===== 개념 정리: 자료에서 핵심 개념과 헷갈리기 쉬운 부분을 정리한다 (시험을 보지 않아도 된다) ===== */
function openNotes(materialId) {
  go("notes", {notesId: materialId || S.notesId});
}
/* 파일을 올려 바로 정리할 때: 자료를 먼저 저장하고 정리 화면에서 기다린다 */
async function notesFromSetup(st) {
  await Store.whenReady;
  const m = {id: newId(), title: st.title.trim() || "새 학습자료", untitled: !st.title.trim(), text: tidy(st.text).slice(0, MAX_CHARS),
    source: st.pages ? "pdf" : "text", concepts: [], createdAt: Date.now(), config: {n: 8, mix: "mixed"}};
  Store.putMaterial(m);
  S.setup = null;
  go("notes", {notesId: m.id});
  makeNotes(m.id);
}
async function makeNotes(materialId) {
  const m = getMaterial(materialId);
  if (!m || S.notesJob) return;
  if (AI.status === "checking") await AI.ready;
  if (AI.status !== "ready") return flash(aiMessage({code: "ai_none"}));
  const job = {id: m.id, ctl: new AbortController()};
  S.notesJob = job; S.notesError = null;
  if (S.view === "notes") render();
  try {
    const out = await AI.json(buildNotesPrompt(m), {modelTier: "default", cache: false, signal: job.ctl.signal});
    if (S.notesJob !== job) return;
    const res = checkNotes(out, m);
    const cur = getMaterial(m.id);
    if (cur) {
      const next = Object.assign({}, cur, {notes: {items: res.items, overview: res.overview, confusables: res.confusables, at: Date.now()}});
      if (res.concepts && !cur.concepts.length) next.concepts = res.concepts;
      if (cur.untitled && res.title) { next.title = res.title; delete next.untitled; }
      Store.putMaterial(next);
    }
  } catch (e) {
    if (S.notesJob !== job) return;
    if (!(e && e.code === "cancelled")) {
      S.notesError = {id: m.id, text: e && e.code === "bad_output" ? "AI가 만든 정리가 형식에 맞지 않았어요. 다시 눌러 주세요." : aiMessage(e)};
    }
  }
  S.notesJob = null;
  if (S.view === "notes") render();
}

const cardId = name => "c-" + encodeURIComponent(name);
const jumpTo = name => { const t = document.getElementById(cardId(name)); if (t) { t.scrollIntoView({behavior: "smooth", block: "start"}); t.focus({preventScroll: true}); } };

function noteCard(i, name, note, st, review, summary) {
  const wrong = review ? review.wrong : [], shaky = review ? review.shaky : [];
  const status = st ? statusOf(st) : null;
  const card = el("article.card", {id: cardId(name), tabIndex: -1},
    el("div.card-head", el("h3", el("span.card-n.num", String(i + 1)), name), status ? el(tagCls(status.tone), status.text) : null));
  if (note) {
    card.append(el("p.def", note.definition));
    if (note.points.length) card.append(el("ul.points", note.points.map(x => el("li", x))));
    if (note.example) card.append(el("p.small", el("span.k", "예시"), note.example));
    if (note.confusion) card.append(el("p.pitfall", el("b", "주의 "), note.confusion));
    if (note.source) card.append(el("blockquote.src", note.source));
  } else {
    card.append(el("p", summary || "아직 정리하지 않은 개념이에요."));
  }
  const qItem = (it, isShakyItem) => el("li",
    el("p.g-q", it.question),
    el("p.g-line", el("span.k", "내 답"), el("span.mine", answerText(it))),
    isShakyItem
      ? el("p.g-line", el("span.k", "자신감"), el("span.num", it.confidence + "%"), " ", el("span.tag.unsure", "자신 없이 맞힘"))
      : el("p.g-line", el("span.k", "정답"), it.type === "mcq" ? it.choices[it.answer] : it.answer),
    it.explanation ? el("p.g-line.soft", it.explanation) : null);
  if (wrong.length) {
    card.append(el("details.plain", el("summary", `시험에서 틀린 문제 ${wrong.length}개`),
      el("ul.wrong", wrong.slice(0, 3).map(it => qItem(it, false)))));
  }
  if (shaky.length) {
    card.append(el("details.plain.shaky", el("summary", `맞혔지만 자신 없던 문제 ${shaky.length}개`),
      el("p.small.unsure-line", "답은 맞았지만 우연일 수 있어요. 해설을 읽고 왜 이 답인지 스스로 설명해 보세요."),
      el("ul.wrong", shaky.slice(0, 3).map(it => qItem(it, true)))));
  }
  return card;
}
/* 헷갈리기 쉬운 두 개념을 나란히 놓고 가르는 기준을 보여 준다 */
function compareCard(c, names) {
  const side = n => names.has(loose(n)) ? el("button.vs-name", {type: "button", onclick: () => jumpTo(names.get(loose(n)))}, n) : el("span.vs-name", n);
  return el("article.vs",
    el("div.vs-head", side(c.a), el("span.vs-mid", {"aria-label": "와"}, "vs"), side(c.b)),
    el("p", c.difference),
    c.tip ? el("p.vs-tip", el("b", "구별 요령 "), c.tip) : null);
}

VIEWS.notes = () => {
  S.aiHook = S.storeHook = () => { if (S.view === "notes") render(); };
  const box = el("div");
  const canAI = AI.status === "ready";
  const upload = (cls) => button(cls, "파일로 개념 정리하기", () => openSetup(null, "notes"), {disabled: !canAI});
  box.append(title("개념 정리"), el("p.lead", "파일에서 핵심 개념과 헷갈리기 쉬운 부분을 정리해요."));
  if (!Store.ready) { box.append(el("p.soft", "기록을 불러오는 중이에요.")); return box; }
  const mats = Store.materials;
  if (!mats.length) {
    box.append(el("div.actions", upload("primary"), button("", "예시 자료로 체험하기", startSample)));
    if (!canAI) box.append(el("p.note", AI.status === "checking" ? "AI 연결을 확인하는 중이에요." : "AI가 연결되지 않아 새 정리를 만들 수 없어요. 예시 자료로 화면을 둘러볼 수 있어요."));
    return box;
  }
  let m = getMaterial(S.notesId) || mats[0];
  S.notesId = m.id;
  const bar = el("div.notes-bar");
  if (mats.length > 1) {
    const sel = el("select", {id: "notes-mat"}, mats.map(x => el("option", {value: x.id, selected: x.id === m.id}, x.title)));
    sel.addEventListener("change", () => { S.notesId = sel.value; render(); });
    bar.append(el("div.filter", el("label", {for: "notes-mat"}, "자료"), sel));
  } else {
    bar.append(el("p.meta", m.title));
  }
  bar.append(upload("quiet"));
  box.append(bar);

  const doc = notesOf(m);
  const byName = new Map((doc ? doc.items : []).map(n => [n.name, n]));
  const states = conceptStates(m.id), review = reviewByConcept(m.id);
  const busy = S.notesJob && S.notesJob.id === m.id;
  const err = S.notesError && S.notesError.id === m.id ? S.notesError.text : "";

  // 자료에 나오는 순서대로. 정리가 있으면 정리의 순서를 따르고, 정리에 없는 개념은 뒤에 붙인다
  const order = doc ? doc.items.map(n => n.name) : [];
  const concepts = order.map(name => m.concepts.find(c => c.name === name) || {name, summary: ""})
    .concat(m.concepts.filter(c => !byName.has(c.name)));
  const missing = doc ? m.concepts.filter(c => !byName.has(c.name)).length : 0;

  if (busy) {
    box.append(el("div.wait", el("p", {role: "status"}, "자료를 읽고 핵심 개념과 헷갈리기 쉬운 부분을 정리하는 중이에요. 보통 1분쯤 걸려요."),
      el("div.wait-bar", {"aria-hidden": "true"}, el("i")),
      el("div.actions", button("quiet", "정리 취소", () => { const j = S.notesJob; S.notesJob = null; j.ctl.abort(); render(); }))));
  } else if (!doc) {
    box.append(el("p", {style: "margin-top:20px"}, concepts.length ? `이 자료의 개념 ${concepts.length}개를 뜻, 핵심, 헷갈리기 쉬운 점으로 정리해 드려요.` : "이 자료를 아직 정리하지 않았어요."),
      el("div.actions", button("primary", "개념 정리 만들기", () => makeNotes(m.id), {disabled: !canAI})));
    if (!canAI) box.append(el("p.note", AI.status === "checking" ? "AI 연결을 확인하는 중이에요." : "AI가 연결되지 않아 정리를 만들 수 없어요." + (concepts.length ? " 아래에는 개념 요약만 보여 드려요." : "")));
  }
  if (err) box.append(el("p.error", {role: "alert", style: "margin-top:14px"}, err));

  if (doc && !busy) {
    // 한눈에 보기: 자료 요약과 개념 목차
    const glance = el("section.glance", el("h2", "한눈에 보기"));
    if (doc.overview) glance.append(el("p", doc.overview));
    glance.append(el("ol.toc", concepts.map(c => el("li", el("button", {type: "button", onclick: () => jumpTo(c.name)}, c.name)))));
    if (doc.confusables.length) glance.append(el("p.small.soft", {style: "margin:12px 0 0"}, `헷갈리기 쉬운 부분 ${doc.confusables.length}곳은 맨 아래에 비교해 두었어요.`));
    box.append(glance);
    if (!doc.overview && !doc.confusables.length && canAI) {
      box.append(el("p.note", "예전 방식으로 만든 정리예요. ‘다시 정리하기’를 누르면 자료 요약과 헷갈리기 쉬운 부분 비교가 더해져요."));
    }
    if (missing) box.append(el("p.note", `새로 생긴 개념 ${missing}개는 아직 정리하지 않았어요.`));
  }

  if (!busy && concepts.length) {
    box.append(el("h2", "핵심 개념"), el("div.cards", concepts.map((c, i) => noteCard(i, c.name, byName.get(c.name), states.get(c.name), review.get(c.name), c.summary))));
  }
  if (doc && !busy && doc.confusables.length) {
    const names = new Map(concepts.map(c => [loose(c.name), c.name]));
    box.append(el("h2", "헷갈리기 쉬운 부분"), el("div.cards", doc.confusables.map(c => compareCard(c, names))));
  }

  box.append(el("div.actions",
    button(doc ? "primary" : "", "이 자료로 시험 보기", () => (m.id === SAMPLE.id && !canAI ? startSample() : openSetup(m.id)), {disabled: !canAI && m.id !== SAMPLE.id}),
    doc && canAI && !busy ? button("quiet", m.notes ? "다시 정리하기" : "AI로 새로 정리하기", () => makeNotes(m.id)) : null,
    doc ? button("quiet", "인쇄", () => window.print()) : null));
  if (doc && doc.at) box.append(el("p.hint", `${fmtDate(doc.at)}에 정리했어요. 자료 내용만 근거로 썼지만, 중요한 내용은 원래 자료로 한 번 더 확인해 주세요.`));
  return box;
};

/* ===== 오답 코칭: 정답을 알려 주기 전에 원인을 고르고, 질문으로 스스로 찾는다 ===== */
function openCoach(sessionId, itemId) {
  const ses = getSession(sessionId);
  if (!ses) return;
  // 틀린 문제(자신감 높은 것부터) 다음에 자신 없이 맞힌 문제(자신감 낮은 것부터)
  const wrong = ses.items.filter(i => !i.correct).sort((a, b) => b.confidence - a.confidence);
  const shaky = ses.items.filter(isShaky).sort((a, b) => a.confidence - b.confidence);
  const order = wrong.concat(shaky).map(i => i.id);
  if (!order.length) return;
  let pos = itemId ? order.indexOf(itemId) : order.findIndex(id => { const it = ses.items.find(i => i.id === id); return !(it.coach && it.coach.revealed); });
  if (pos < 0) pos = 0;
  go("coach", {coach: {sessionId, order, pos}});
}
function threadOf(sessionId, itemId) {
  const key = sessionId + ":" + itemId;
  if (!THREADS.has(key)) THREADS.set(key, {turns: [], shown: [], busy: false, error: "", started: false, fixed: false});
  return THREADS.get(key);
}

VIEWS.coach = () => {
  const c = S.coach, ses = c && getSession(c.sessionId);
  if (!ses) return VIEWS.home();
  const it = ses.items.find(i => i.id === c.order[c.pos]);
  if (!it.coach) it.coach = {cause: null, solved: false, revealed: false, turns: 0};
  const th = threadOf(ses.id, it.id);
  const n = ses.items.indexOf(it) + 1, isLast = c.pos === c.order.length - 1;
  const here = () => S.view === "coach" && S.coach === c && c.order[c.pos] === it.id;
  const shaky = isShaky(it);
  const nWrong = c.order.filter(id => { const x = ses.items.find(i => i.id === id); return x && !x.correct; }).length;
  const nShaky = c.order.length - nWrong;
  const box = el("div" + (shaky ? ".coach-unsure" : ""));

  const scope = nWrong && nShaky ? `틀린 ${nWrong}문제와 자신 없이 맞힌 ${nShaky}문제` : nWrong ? `틀린 ${nWrong}문제` : `자신 없이 맞힌 ${nShaky}문제`;
  // 언제든 코칭을 끝내고 결과로 돌아갈 수 있다. 고른 원인과 대화 진행은 남아서 결과 화면에서 이어서 할 수 있다
  const quit = () => {
    Store.putSession(ses);
    go("result", {resultId: ses.id});
  };
  box.append(el("div.coach-top", el("span.num", `${c.pos + 1} / ${c.order.length}`), button("link", "코칭 종료", quit)));
  box.append(title(shaky ? "자신 없이 맞힌 문제 다시 확인" : "오답 코칭"),
    el("p.meta", `${scope} 가운데 ${c.pos + 1}번째예요. ${nWrong ? "틀린 문제를 자신감이 높았던 것부터 보고, " : ""}${nShaky ? "자신 없이 맞힌 문제는 이유를 다시 물어봐요." : "자신감이 높았던 문제부터 봐요."}`),
    el("p.q-text", el("span.q-num.num", `${n}.`), it.question));
  if (it.type === "mcq") {
    box.append(el("div.choices", it.choices.map((text, k) => {
      const mine = k === it.response, ans = it.coach.revealed && k === it.answer;
      return el("div.choice" + (mine ? (shaky ? ".is-shaky" : ".is-picked") : "") + (ans ? ".is-answer" : ""),
        el("span.bubble", String(k + 1)), el("span", text),
        mine ? el("span.who" + (shaky ? ".unsure" : ".pen"), shaky ? "내 답 (맞음)" : "내 답") : ans ? el("span.who.grade", "정답") : null);
    })));
  } else {
    box.append(el("p.g-line", el("span.k", "내 답"), el("span.mine", answerText(it))),
      it.note ? el("p.g-line", el("span.k", "채점 메모"), it.note) : null);
  }
  box.append(el("p.row-line", shaky
    ? el("span.hl-unsure", `자신감 ${it.confidence}%로 풀었는데 맞혔어요. 정말 알고 맞힌 건지 확인해 봐요.`)
    : it.confidence >= SURE
      ? el("span.hl", `${it.confidence}% 확신했지만 틀렸어요.`)
      : `자신감 ${it.confidence}%로 풀었고, 실제로도 틀렸어요.`));

  // 1) 스스로 원인 고르기
  const causeInputs = [];
  const causeList = shaky ? SHAKY_CAUSES : CAUSES;
  box.append(el("fieldset.field", el("legend", shaky ? "왜 자신이 없었다고 생각하나요?" : "왜 틀렸다고 생각하나요?"), el("div.cause", causeList.map(k => {
    const input = el("input", {type: "radio", name: "cause", value: k.id, checked: it.coach.cause === k.id, disabled: th.started && it.coach.cause !== k.id});
    causeInputs.push(input);
    input.addEventListener("change", () => {
      it.coach.cause = k.id;
      Store.putSession(ses);
      begin();
    });
    return el("label.opt", input, el("span", k.label));
  }))));

  // 2) 실마리와 질문
  const talk = el("div", {"aria-live": "polite"});
  const after = el("div");
  box.append(talk, after);

  const ask = async () => {
    th.busy = true; th.error = "";
    paint();
    try {
      let out;
      try { out = await AI.json(th.turns, {modelTier: "quick", cache: false}); }
      catch (e) { if (e && e.code === "invalid_json" && e.text) out = {reply: String(e.text), solved: false}; else throw e; }
      const reply = str(typeof out === "string" ? out : out && out.reply, 1500);
      if (!reply) throw {code: "bad_output"};
      const solved = !!(out && out.solved === true) && th.shown.some(x => x.who === "me");
      th.turns.push({role: "assistant", content: JSON.stringify({reply, solved})});
      th.shown.push({who: "coach", text: reply});
      if (solved) { it.coach.solved = true; it.coach.revealed = true; th.dirty = true; }
    } catch (e) {
      th.error = aiMessage(e);
    }
    th.busy = false;
    if (th.dirty) { th.dirty = false; Store.putSession(ses); }
    if (!here()) return;
    if (it.coach.solved) { render(); showReveal(); }
    else { th.paint(); const input = document.getElementById("say"); if (input) input.focus(); }
  };
  const begin = () => {
    if (th.started || it.coach.revealed) return paint();
    th.started = true;
    for (const input of causeInputs) input.disabled = !input.checked;
    if (AI.status === "ready") { th.turns = [{role: "user", content: coachRules(it)}]; ask(); }
    else { th.fixed = true; paint(); }
  };
  const send = text => {
    const t = text.trim();
    if (!t || th.busy) return;
    th.turns.push({role: "user", content: t});
    th.shown.push({who: "me", text: t});
    it.coach.turns++;
    th.dirty = true;
    ask();
  };
  const showReveal = () => { const r = main.querySelector(".reveal"); if (r) r.scrollIntoView({behavior: reducedMotion() ? "auto" : "smooth", block: "nearest"}); };
  const reveal = () => { it.coach.revealed = true; Store.putSession(ses); render(); showReveal(); };

  function paint() {
    const kids = [];
    if (it.coach.cause && (th.fixed || (th.started && AI.status !== "ready" && !th.shown.length))) {
      kids.push(el("div.chat", el("div.msg.coach", el("span.who", "실마리"), el("p", it.hint || "문제의 핵심어를 다시 읽고, 자료에서 그 부분을 찾아보세요."))),
        it.coach.revealed ? null : el("p.hint", {style: "margin-top:10px"}, shaky
          ? "실마리를 보고 왜 그 답이 맞는지 스스로 설명해 본 다음에 해설로 확인해 보세요."
          : "실마리를 보고 다시 생각해 본 다음에 정답을 확인해 보세요."));
    } else if (th.shown.length || th.busy || th.error) {
      kids.push(el("div.chat", th.shown.map(x => el("div.msg." + x.who, el("span.who", x.who === "me" ? "나" : "코치"), el("p", x.text))),
        th.busy ? el("div.msg.coach", el("span.who", "코치"), el("p.soft", "생각하는 중이에요.")) : null));
      if (th.error) kids.push(el("p.error", {role: "alert", style: "margin-top:12px"}, th.error), el("div.row-actions", button("", "다시 시도", ask)));
      if (!it.coach.revealed && !th.busy && !th.error && th.shown.length) {
        const ta = el("textarea.input", {id: "say", rows: "2", "aria-label": "코치에게 답하기", placeholder: shaky ? "왜 그 답이 맞는지 내 말로 써 보세요" : "생각한 것을 그대로 써 보세요"});
        ta.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(ta.value); } });
        kids.push(el("div.say", ta, button("primary", "보내기", () => send(ta.value))));
      }
    }
    talk.replaceChildren(...kids);

    const tail = [];
    if (it.coach.revealed) {
      if (it.coach.solved) tail.push(el("p.row-line", shaky
        ? el("span.hl-unsure", "왜 맞는지 스스로 설명했어요. 이제 우연이 아니라 아는 것이에요.")
        : el("span.hl", "질문을 따라가며 스스로 바로잡았어요.")));
      tail.push(revealBox(it));
    } else if (it.coach.cause && !th.busy) {
      tail.push(el("div.row-actions", {style: "margin-top:16px"}, button("", shaky ? "해설 보기" : "정답과 해설 보기", reveal)));
    }
    after.replaceChildren(...tail);
  }
  th.paint = paint;
  if (it.coach.cause && !th.started && !it.coach.revealed) begin(); else paint();

  box.append(el("div.actions.end",
    isLast ? null : button("link", "코칭 종료", quit),
    c.pos > 0 ? button("quiet", "이전 문제", () => { c.pos--; go("coach"); }) : null,
    button(it.coach.revealed ? "primary" : "quiet", isLast ? "코칭 마치고 결과 보기" : "다음 문제", () => {
      if (isLast) quit(); else { c.pos++; go("coach"); }
    })));
  return box;
};

/* ===== 성장 리포트 ===== */
VIEWS.report = () => {
  S.storeHook = () => { if (S.view === "report") render(); };
  const box = el("div");
  box.append(title("성장 리포트"));
  if (!Store.ready) { box.append(el("p.soft", "기록을 불러오는 중이에요.")); return box; }
  const all = finished();
  if (!all.length) {
    box.append(el("p.lead", "아직 본 시험이 없어요. 시험을 한 번 보면 내 예상과 실제의 차이가 여기에 쌓여요."),
      el("div.actions", button("primary", "예시 문제로 체험하기", startSample)));
    return box;
  }
  const mats = Store.materials.filter(m => all.some(s => s.materialId === m.id));
  if (S.filter !== "all" && !mats.some(m => m.id === S.filter)) S.filter = "all";
  if (mats.length > 1) {
    const sel = el("select", {id: "filter"}, el("option", {value: "all", selected: S.filter === "all"}, "모든 자료"),
      mats.map(m => el("option", {value: m.id, selected: S.filter === m.id}, m.title)));
    sel.addEventListener("change", () => { S.filter = sel.value; render(); });
    box.append(el("div.filter", el("label", {for: "filter"}, "자료"), sel));
  }
  const list = S.filter === "all" ? all : all.filter(s => s.materialId === S.filter);
  const items = list.flatMap(s => s.items);
  const m = metricsOf(items);
  const W = chartWidth();

  box.append(el("p.lead", {style: "margin-top:14px"}, `시험 ${list.length}회, ${m.n}문항을 모아서 보면 ${gapLine(m)}`),
    el("figure.hero-fig", gapRuler(m)), figures(m), brierHelp());

  // 회차별 변화
  const rows = list.map(s => metricsOf(s.items));
  const first = rows[0], last = rows[rows.length - 1];
  const gapWord = g => (Math.abs(g) < 10 ? `예상과 실제가 거의 같았고(${signed(g)}%p)` : g > 0 ? `예상이 실제보다 ${g}%p 높았고` : `예상이 실제보다 ${-g}%p 낮았고`);
  const gapWordEnd = g => (Math.abs(g) < 10 ? `예상과 실제가 거의 같았어요(${signed(g)}%p).` : g > 0 ? `예상이 실제보다 ${g}%p 높았어요.` : `예상이 실제보다 ${-g}%p 낮았어요.`);
  box.append(el("h2", "시험을 거듭하며 달라진 것"),
    el("div.legend", el("span", el("i.k-pen"), "내 예상(평균 자신감)"), el("span", el("i.k-grade"), "실제(정답률)"), el("span", el("i.k-mark"), "둘의 차이")),
    el("figure.plot", trendChart(rows, W),
      el("figcaption", rows.length > 1 ? `첫 시험에서는 ${gapWord(first.gap)}, 가장 최근 시험에서는 ${gapWordEnd(last.gap)} 노란 부분이 좁아질수록 내 판단이 정확해지고 있다는 뜻이에요.` : "시험을 두 번 이상 보면 변화가 선으로 이어져요.")));
  if (rows.length > 1) {
    box.append(el("figure.plot", {style: "margin-top:22px"}, brierChart(rows, W),
      el("figcaption", `Brier 점수는 첫 시험 ${first.brier.toFixed(2)}에서 최근 시험 ${last.brier.toFixed(2)}${last.brier < first.brier - 0.005 ? "로 낮아졌어요" : last.brier > first.brier + 0.005 ? "로 높아졌어요" : "로 비슷해요"}. 낮을수록 정확해요.`)));
  }

  // 자신감 구간별
  const bins = calibBins(items);
  box.append(fold("자신감 구간별 실제 정답률",
    el("figure.plot", calibChart(bins, Math.min(W, 340)),
      el("figcaption", "점이 점선 위에 있으면 그 구간에서 예상과 실제가 일치한 거예요. 점이 클수록 문항이 많아요.")),
    el("div.tbl-wrap", {tabindex: "0", role: "group", "aria-label": "표", style: "margin-top:12px"}, el("table.tbl",
      el("thead", el("tr", el("th", {scope: "col"}, "내가 적은 자신감"), el("th.r", {scope: "col"}, "문항"), el("th.r", {scope: "col"}, "실제 정답률"), el("th", {scope: "col"}, "판단"))),
      el("tbody", bins.map(b => {
        const g = pct(b.conf) - pct(b.acc);
        return el("tr", el("td.num", b.label), el("td.r.num", b.n || "0"), el("td.r.num", b.n ? pct(b.acc) + "%" : ""),
          el("td", !b.n ? "" : Math.abs(g) < 10 ? "잘 맞음" : g > 0 ? el("span.hl", `과신 ${g}%p`) : `과소확신 ${-g}%p`));
      }))))));

  // 개념별 상태
  const now = Date.now(), conceptRows = [];
  for (const mat of mats) {
    if (S.filter !== "all" && mat.id !== S.filter) continue;
    const states = [...conceptStates(mat.id).values()].sort((a, b) => weakRank(a) - weakRank(b));
    for (const st of states) {
      const status = statusOf(st), f = st.log[0];
      const change = st.log.length < 2 ? "한 번 봄"
        : f.outcome !== "solid" && st.last.outcome === "solid" ? el("span.hl", "바로잡음")
        : f.outcome === "solid" && st.last.outcome !== "solid" ? "다시 흔들림"
        : "그대로";
      conceptRows.push(el("tr",
        el("td", st.name, S.filter === "all" && mats.length > 1 ? el("div.small.soft", mat.title) : null),
        el("td.nw", outcomeWord(f)),
        el("td.nw", el(tagCls(status.tone), status.text)),
        el("td.nw", change),
        el("td.r.num", `${st.right} / ${st.attempts}`),
        el("td.r.num", Math.round(st.confSum / st.attempts) + "%"),
        el("td.nw", st.due <= now ? "지금" : fmtDate(st.due))));
    }
  }
  box.append(fold("개념별 상태", el("div.tbl-wrap", {tabindex: "0", role: "group", "aria-label": "표"}, el("table.tbl",
    el("thead", el("tr", el("th", {scope: "col"}, "개념"), el("th", {scope: "col"}, "첫 결과"), el("th", {scope: "col"}, "최근 상태"), el("th", {scope: "col"}, "변화"), el("th.r", {scope: "col"}, "누적 정답"), el("th.r", {scope: "col"}, "평균 자신감"), el("th", {scope: "col"}, "다음 복습"))),
    el("tbody", conceptRows)))));

  // 오답 원인
  const wrong = items.filter(i => !i.correct);
  const counts = CAUSES.map(k => ({k, n: wrong.filter(i => i.coach && i.coach.cause === k.id).length}));
  const told = counts.reduce((a, x) => a + x.n, 0);
  const causeBox = fold("스스로 고른 오답 원인"), cb = causeBox.lastChild;
  box.append(causeBox);
  if (!wrong.length) cb.append(el("p.soft", "아직 틀린 문제가 없어요."));
  else if (!told) cb.append(el("p.soft", `틀린 ${wrong.length}문제 가운데 아직 코칭을 받은 문제가 없어요. 코칭에서 원인을 고르면 여기에 모여요.`));
  else {
    const max = Math.max(...counts.map(x => x.n));
    const solved = wrong.filter(i => i.coach && i.coach.solved).length;
    cb.append(el("div.bars", counts.map(x => [el("span", x.k.short), el("div", el("div.bar", {style: `width:${(x.n / max) * 100}%`})), el("span.num", x.n + "문항")])),
      el("p.hint", {style: "margin-top:10px"}, `틀린 ${wrong.length}문제 가운데 ${told}문제의 원인을 골랐어요.` + (solved ? ` 그중 ${solved}문제는 정답을 보기 전에 질문만으로 바로잡았어요.` : "")));
  }

  // 자신 없이 맞힌 이유
  const shaky = items.filter(isShaky);
  if (shaky.length) {
    const sCounts = SHAKY_CAUSES.map(k => ({k, n: shaky.filter(i => i.coach && i.coach.cause === k.id).length}));
    const sTold = sCounts.reduce((a, x) => a + x.n, 0);
    const sBox = fold(`자신 없이 맞힌 문제 ${shaky.length}개`), sb = sBox.lastChild;
    box.append(sBox);
    sb.append(el("p", `전체 ${items.length}문항 가운데 ${pct(shaky.length / items.length)}%는 맞혔지만 자신이 없었어요. 이 문제들은 틀린 문제처럼 하루 뒤에 다시 물어봐요.`));
    if (!sTold) sb.append(el("p.soft", "아직 이유를 확인한 문제가 없어요. 시험 결과에서 ‘이유 다시 확인하기’를 누르면 여기에 모여요."));
    else {
      const max = Math.max(...sCounts.map(x => x.n));
      const sSolved = shaky.filter(i => i.coach && i.coach.solved).length;
      sb.append(el("div.bars.unsure", sCounts.map(x => [el("span", x.k.short), el("div", el("div.bar", {style: `width:${(x.n / max) * 100}%`})), el("span.num", x.n + "문항")])),
        el("p.hint", {style: "margin-top:10px"}, `${shaky.length}문제 가운데 ${sTold}문제의 이유를 골랐어요.` + (sSolved ? ` 그중 ${sSolved}문제는 왜 맞는지 스스로 설명했어요.` : "")));
    }
  }

  // 시험 기록
  box.append(fold("시험 기록", el("div.tbl-wrap", {tabindex: "0", role: "group", "aria-label": "표"}, el("table.tbl",
    el("thead", el("tr", el("th", {scope: "col"}, "시험"), el("th.r", {scope: "col"}, "정답률"), el("th.r", {scope: "col"}, "자신감"), el("th.r", {scope: "col"}, "차이"), el("th.r", {scope: "col"}, "Brier"), el("th", {scope: "col"}, el("span.sr", "열기")))),
    el("tbody", list.map((s, i) => {
      const x = rows[i];
      return el("tr",
        el("td", `${i + 1}회, ${fmtDate(s.finishedAt)}`, el("div.small.soft", `${s.materialTitle}, ${KIND[s.kind] || "시험"}`)),
        el("td.r.num", pct(x.acc) + "%"), el("td.r.num", pct(x.conf) + "%"), el("td.r.num", signed(x.gap) + "%p"), el("td.r.num", x.brier.toFixed(2)),
        el("td", button("link", "결과 보기", () => go("result", {resultId: s.id}), {style: "padding:0"})));
    }))))));
  return box;
};

/* ===== 시작 ===== */
function boot() {
  main = document.getElementById("main");
  toast = document.getElementById("toast");
  const foot = document.getElementById("store-note");
  for (const b of document.querySelectorAll("[data-view]")) b.addEventListener("click", () => go(b.dataset.view));
  const d = lsGet(LS_DRAFT);
  S.draft = d && Array.isArray(d.items) && d.items.length && !d.finishedAt ? d : null;
  render();
  AI.ready = AI.init().then(() => { if (S.aiHook) S.aiHook(); });
  Store.onMode = () => {
    if (foot) foot.textContent = Store.mode === "db" ? "기록은 내 Claude 계정에 저장돼요." : Store.mode === "local" ? "기록은 이 브라우저에만 저장돼요." : "이 창을 닫으면 기록이 사라져요.";
  };
  Store.whenReady = Store.init().then(() => {
    Store.onMode();
    if (S.storeHook) S.storeHook();
  });
  let timer = 0, lastW = window.innerWidth;
  window.addEventListener("resize", () => {
    if (S.view !== "report" || window.innerWidth === lastW) return;
    lastW = window.innerWidth;
    clearTimeout(timer);
    timer = setTimeout(() => { if (S.view === "report") render(); }, 200);
  });
}
boot();
