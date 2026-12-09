// 내 컴퓨터에서 실행하는 작은 서버. 설치할 패키지가 없다.
//   node local-server.js   →   http://localhost:3000
// 화면 파일(index.html, css/, js/)을 보여 주고, /api/ai 요청은 api/ai.js 로 넘긴다.
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;

// .env 파일이 있으면 읽는다 (예: ANTHROPIC_API_KEY=...). 이미 설정된 환경 변수는 덮어쓰지 않는다.
try {
  for (const line of fs.readFileSync(path.join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch (e) { /* .env 가 없으면 그냥 넘어간다 */ }

const ai = require("./api/ai.js");   // .env 를 읽은 다음에 불러와야 설정이 반영된다
const PORT = Number(process.env.PORT) || 3000;
const TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8"};
const ALLOWED = /^\/(index\.html|css\/[\w.-]+\.css|js\/[\w.-]+\.js)$/;   // 이 파일들만 내보낸다 (.env 등은 절대 내보내지 않는다)

http.createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname); } catch (e) { pathname = ""; }
  if (pathname === "/api/ai") {
    Promise.resolve(ai(req, res)).catch(e => { console.error(e); if (!res.headersSent) { res.statusCode = 500; res.end("{}"); } });
    return;
  }
  if (pathname === "/") pathname = "/index.html";
  if (!ALLOWED.test(pathname)) { res.statusCode = 404; res.end("Not found"); return; }
  fs.readFile(path.join(ROOT, pathname), (err, buf) => {
    if (err) { res.statusCode = 404; res.end("Not found"); return; }
    res.setHeader("content-type", TYPES[path.extname(pathname)]);
    res.setHeader("cache-control", "no-cache");
    res.end(buf);
  });
}).listen(PORT, "127.0.0.1", () => {
  console.log(`메타인지 코치: http://localhost:${PORT}`);
  console.log(process.env.GEMINI_API_KEY ? `AI 연결: Gemini (${process.env.GEMINI_MODEL || "gemini-3.8-flash"})`
    : process.env.ANTHROPIC_API_KEY ? `AI 연결: Claude (문제·채점 ${process.env.MODEL_DEFAULT || "claude-sonnet-5-5"}, 코칭 ${process.env.MODEL_QUICK || "claude-haiku-5-5"})`
    : "AI 연결: 꺼짐 (.env 에 GEMINI_API_KEY 나 ANTHROPIC_API_KEY 가 없어서 예시 문제만 풀 수 있어요)");
});
