// AI 호출을 대신해 주는 서버 함수.
// API 키는 서버의 환경 변수에만 두고 브라우저로는 보내지 않는다.
// Vercel에서는 /api/ai 로 자동 연결되고, 내 컴퓨터에서는 local-server.js 가 같은 함수를 부른다.
//
// 어느 AI를 쓸지는 환경 변수로 정한다.
//   GEMINI_API_KEY 가 있으면 Google Gemini (무료 등급으로 쓸 수 있음)
//   없고 ANTHROPIC_API_KEY 가 있으면 Claude
//   둘 다 없으면 AI 기능을 끈다 (예시 문제만 됨)
"use strict";

const MAX_CHARS = 120000;     // 한 번에 받는 글의 길이
const TIMEOUT_MS = 110000;    // 다시 시도까지 합친 전체 시간. vercel.json 의 maxDuration(120초)보다 조금 짧게
const RETRY_WAIT_MS = 2000;   // 서버가 붐빌 때 같은 모델로 한 번 더 부르기 전에 기다리는 시간

/* ---------------- Gemini ---------------- */
const gemini = {
  name: "gemini",
  key: () => process.env.GEMINI_API_KEY,
  base: () => (process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com").replace(/\/+$/, ""),
  // 기본 모델이 붐빌 때(503) 차례로 대신 부를 모델. 쉼표로 여러 개, 빈 값이면 대신 부르지 않는다
  fallbacks: () => (process.env.GEMINI_FALLBACK_MODELS != null ? process.env.GEMINI_FALLBACK_MODELS : "gemini-3.5-flash,gemini-2.5-flash")
    .split(",").map(x => x.trim()).filter(Boolean),
  tiers: () => ({
    // 문제 만들기와 채점
    default: {model: process.env.GEMINI_MODEL || "gemini-3.8-flash", maxTokens: 16000},
    // 코칭 대화(짧고 빠른 답)
    quick: {model: process.env.GEMINI_MODEL_QUICK || process.env.GEMINI_MODEL || "gemini-3.8-flash", maxTokens: 4000},
  }),
  request(messages, tier, key, plain) {
    const generationConfig = {maxOutputTokens: tier.maxTokens, responseMimeType: "application/json"};
    // Gemini 3 계열은 답하기 전에 생각하는 양을 정할 수 있다. 기본값(medium)보다 낮추면 훨씬 빨리 답한다.
    // 2.5 계열은 이 설정을 모르므로 3 계열에만 붙인다. plain 이면 붙이지 않는다(모델이 거부했을 때 다시 부르는 용도)
    const level = (process.env.GEMINI_THINKING || "low").toLowerCase();
    if (!plain && level !== "default" && /^gemini-3/.test(tier.model)) generationConfig.thinkingConfig = {thinkingLevel: level};
    return {
      url: `${this.base()}/v1beta/models/${encodeURIComponent(tier.model)}:generateContent`,
      headers: {"content-type": "application/json", "x-goog-api-key": key},
      body: {
        // Gemini 는 assistant 대신 model 이라는 이름을 쓴다
        contents: messages.map(m => ({role: m.role === "assistant" ? "model" : "user", parts: [{text: m.content}]})),
        // 이 앱이 AI에게 받는 답은 모두 JSON 이라서 JSON 으로만 답하게 한다
        generationConfig,
      },
    };
  },
  read(data) {
    if (data && data.promptFeedback && data.promptFeedback.blockReason) return {error: "refused", detail: "요청이 차단됨: " + data.promptFeedback.blockReason};
    const c = data && Array.isArray(data.candidates) ? data.candidates[0] : null;
    const parts = c && c.content && Array.isArray(c.content.parts) ? c.content.parts : [];
    const text = parts.filter(p => p && typeof p.text === "string" && !p.thought).map(p => p.text).join("");
    const reason = c && c.finishReason;
    if (!text.trim() && /SAFETY|RECITATION|BLOCKLIST|PROHIBITED|SPII/.test(String(reason))) return {error: "refused", detail: "답변이 차단됨: " + reason};
    return {text, truncated: reason === "MAX_TOKENS"};
  },
  fail(status, data) {
    const err = (data && data.error) || {};
    const detail = String(err.message || "HTTP " + status).slice(0, 300);
    const why = String(err.status || "") + " " + JSON.stringify(err.details || "");
    if (status === 429) return {status: 429, error: "rate_limited", detail};
    if (/API_KEY_INVALID|API key not valid/i.test(why + detail) || status === 401 || status === 403) return {status: 502, error: "bad_key", detail};
    if (status === 404) return {status: 502, error: "bad_model", detail};
    if (status === 503 || status === 529) return {status: 503, error: "overloaded", detail};
    if (status >= 500) return {status: 502, error: "upstream_error", detail};
    return {status: 502, error: "rejected", detail};
  },
};

/* ---------------- Claude ---------------- */
const claude = {
  name: "claude",
  key: () => process.env.ANTHROPIC_API_KEY,
  base: () => (process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com").replace(/\/+$/, ""),
  tiers: () => ({
    // 한국어 문제 8~10개를 JSON 으로 받으면 8천 토큰을 넘길 수 있어서 넉넉히 잡는다 (쓴 만큼만 요금이 나온다)
    default: {model: process.env.MODEL_DEFAULT || "claude-sonnet-5-5", maxTokens: 16000},
    quick: {model: process.env.MODEL_QUICK || "claude-haiku-5-5", maxTokens: 3000},
  }),
  request(messages, tier, key) {
    return {
      url: this.base() + "/v1/messages",
      headers: {"content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01"},
      body: {model: tier.model, max_tokens: tier.maxTokens, messages},
    };
  },
  read(data) {
    const text = (data && Array.isArray(data.content) ? data.content : []).filter(b => b && b.type === "text").map(b => b.text).join("");
    return {text, truncated: data && data.stop_reason === "max_tokens"};
  },
  fail(status, data) {
    const detail = String((data && data.error && data.error.message) || "HTTP " + status).slice(0, 300);
    if (status === 402 || /credit balance/i.test(detail)) return {status: 502, error: "no_credit", detail};
    if (status === 401 || status === 403) return {status: 502, error: "bad_key", detail};
    if (status === 429) return {status: 429, error: "rate_limited", detail};
    if (status === 404) return {status: 502, error: "bad_model", detail};
    if (status === 529) return {status: 503, error: "overloaded", detail};
    if (status >= 500) return {status: 502, error: "upstream_error", detail};
    return {status: 502, error: "rejected", detail};
  },
  fallbacks: () => [],
};

const pick = () => (gemini.key() ? gemini : claude.key() ? claude : null);

/* ---------------- 공통 ---------------- */
function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(body));
}

// 이 사이트의 화면에서 보낸 요청만 받는다. 남의 사이트나 스크립트가 내 API 키로 AI를 쓰는 것을 줄이기 위한 장치다.
function sameOrigin(req) {
  const from = req.headers.origin || req.headers.referer;
  if (!from) return false;
  try { return new URL(from).host === (req.headers["x-forwarded-host"] || req.headers.host); } catch (e) { return false; }
}

function readJson(req) {
  if (req.body && typeof req.body === "object") return Promise.resolve(req.body);       // Vercel이 미리 읽어 둔 경우
  if (typeof req.body === "string") return Promise.resolve(JSON.parse(req.body));
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", c => { size += c.length; if (size > 1024 * 1024) { reject(new Error("too large")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); } catch (e) { reject(e); } });
    req.on("error", reject);
  });
}

// 화면이 보낸 input(글 하나 또는 대화 목록)을 user/assistant 가 번갈아 나오는 대화로 정리한다
function toMessages(input) {
  if (typeof input === "string") return input.trim() ? [{role: "user", content: input}] : null;
  if (!Array.isArray(input) || !input.length) return null;
  const out = [];
  for (const t of input) {
    if (!t || (t.role !== "user" && t.role !== "assistant") || typeof t.content !== "string" || !t.content.trim()) return null;
    const last = out[out.length - 1];
    if (last && last.role === t.role) last.content += "\n\n" + t.content;   // 같은 쪽이 연달아 말하면 하나로 합친다
    else out.push({role: t.role, content: t.content});
  }
  return out[0].role === "user" && out[out.length - 1].role === "user" ? out : null;
}

module.exports = async function handler(req, res) {
  const ai = pick();
  if (req.method === "GET") return send(res, 200, {ok: !!ai, provider: ai ? ai.name : null});   // 화면이 AI를 쓸 수 있는지 확인하는 용도
  if (req.method !== "POST") return send(res, 405, {error: "rejected"});
  if (!ai) return send(res, 503, {error: "ai_none"});
  if (!sameOrigin(req)) return send(res, 403, {error: "rejected", detail: "이 사이트의 화면에서 보낸 요청만 받아요."});

  let body;
  try { body = await readJson(req); } catch (e) { return send(res, 400, {error: "rejected", detail: "요청 본문을 읽지 못했어요."}); }
  const messages = toMessages(body && body.input);
  if (!messages) return send(res, 400, {error: "rejected", detail: "input 형식이 맞지 않아요."});
  if (messages.reduce((n, m) => n + m.content.length, 0) > MAX_CHARS) return send(res, 413, {error: "prompt_too_large"});
  const tiers = ai.tiers();
  const tier = tiers[body.tier] || tiers.default;

  // 부를 순서: 기본 모델 → (붐비면) 잠깐 기다렸다 기본 모델 한 번 더 → 대신 부를 모델들
  // 대신 부를 모델로 넘어가는 건 붐빔(503)과 한도 초과(429)일 때뿐이다. 키 오류 같은 건 바로 알린다
  const plan = [tier.model, tier.model, ...ai.fallbacks().filter(m => m !== tier.model)];
  const deadline = Date.now() + TIMEOUT_MS;
  let first = null;
  for (let i = 0; i < plan.length; i++) {
    const model = plan[i];
    if (i === 1) await sleep(RETRY_WAIT_MS);
    const left = deadline - Date.now();
    if (left < 5000) break;
    const r = await callOnce(ai, messages, Object.assign({}, tier, {model}), left);
    if (r.ok) {
      if (r.truncated) console.warn(`[api/ai] ${ai.name} ${model} 답이 길이 제한(${tier.maxTokens} 토큰)에서 끊김: ${r.text.length}자 받음`);
      if (model !== tier.model) console.warn(`[api/ai] ${ai.name} ${tier.model} 대신 ${model} 로 답함`);
      return send(res, 200, {text: r.text, truncated: r.truncated, model});
    }
    console.error(`[api/ai] ${ai.name} ${model} ${r.status}`, r.detail || r.error);
    if (!first) first = r;
    // 붐빔(503)일 때만 다시 시도하거나 다른 모델로 넘어간다.
    // 대신 부른 모델이 없거나(404) 한도에 걸리면(429) 다음 대신 모델로 넘어간다.
    // 기본 모델이 한도(429)에 걸리면 같은 모델은 다시 부르지 않고 바로 대신 부를 모델로 넘어간다 (무료 한도는 모델마다 따로다)
    if (i === 0 && r.error === "rate_limited") { i = 1; continue; }
    const busy = r.error === "overloaded";
    const skippable = i >= 2 && (r.error === "bad_model" || r.error === "rate_limited");
    if (!busy && !skippable) return send(res, r.status, {error: r.error, detail: r.detail});
  }
  return send(res, first.status, {error: first.error, detail: first.detail});
};

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function callOnce(ai, messages, tier, timeoutMs) {
  const r = await callRaw(ai, messages, tier, timeoutMs, false);
  // 모델이 생각 수준 설정을 받지 않으면(400) 그 설정 없이 한 번 더 부른다
  if (!r.ok && r.error === "rejected" && /thinking/i.test(r.detail || "")) {
    console.warn(`[api/ai] ${ai.name} ${tier.model} 가 생각 수준 설정을 받지 않아 설정 없이 다시 부름`);
    return callRaw(ai, messages, tier, timeoutMs, true);
  }
  return r;
}

async function callRaw(ai, messages, tier, timeoutMs, plain) {
  const call = ai.request(messages, tier, ai.key(), plain);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const up = await fetch(call.url, {method: "POST", headers: call.headers, body: JSON.stringify(call.body), signal: ctl.signal});
    const data = await up.json().catch(() => null);
    if (!up.ok) return Object.assign({ok: false}, ai.fail(up.status, data));
    const r = ai.read(data);
    if (r.error) return {ok: false, status: 502, error: r.error, detail: r.detail};
    if (!r.text.trim()) return {ok: false, status: 502, error: r.truncated ? "truncated" : "empty_completion"};
    return {ok: true, text: r.text, truncated: !!r.truncated};
  } catch (e) {
    const slow = e && e.name === "AbortError";
    return {ok: false, status: 504, error: "upstream_error", detail: slow ? "AI 응답이 너무 오래 걸렸어요." : "AI 서버에 연결하지 못했어요."};
  } finally {
    clearTimeout(timer);
  }
}
