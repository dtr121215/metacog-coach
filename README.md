# 메타인지 코치 (v1.7)

학습자료로 문제를 만들고, 문제마다 적은 자신감과 실제 정답 여부를 비교해 "안다고 착각한 것"을 찾아 주는 웹앱입니다.

v1.7에서는 **자신 없이 맞힌 문제**(자신감 70% 미만으로 맞힘)를 오답과 비슷하게 다룹니다. 채점 표시는 주황색 `애매`로 따로 보이고, "이유 다시 확인하기" 코칭으로 왜 그 답이 맞는지 다시 묻습니다(자신 없던 이유 4가지 중 고르기). 개념 하나에서 문항 하나라도 자신 없이 맞히면 그 개념은 `불안정`이 되어, 틀린 개념처럼 복습 간격을 처음으로 되돌리고 하루 뒤에 다시 물어봅니다. 예전에는 개념의 평균 자신감으로 판정해서 자신 없이 맞힌 문항이 묻힐 수 있었습니다.

v1.6에서는 **개념 정리** 화면을 더했습니다. 자료의 개념마다 뜻, 핵심, 헷갈리기 쉬운 점, 예시, 자료 속 근거 문장을 AI가 정리합니다. 내가 틀린 문제가 있으면 그 오해를 짚어 주고, 착각 주의 개념부터 보여 줍니다. 정리는 자료와 함께 저장되며 인쇄할 수 있습니다. 화면도 단순하게(KISS) 바꿨습니다. 웹 글꼴과 장식을 빼고, 자주 보지 않는 표는 접어 두었습니다.

v1.1부터 AI로 **Google Gemini(무료 등급 가능)** 와 **Claude** 중 하나를 고를 수 있습니다.
v1.2에서는 Gemini 모델이 붐비거나(503) 무료 한도에 걸리면(429) 다른 Flash 모델로 대신 부르도록 했습니다.
v1.3에서는 Gemini 3 계열이 답하기 전에 생각하는 양을 `low`로 낮춰 응답을 빠르게 했습니다.

## 폴더 구성

```
metacog-coach/
├─ index.html          화면 틀
├─ css/style.css       디자인
├─ js/
│  ├─ core.js          상수, 예시 문제, 저장, AI 연결, 지표 계산, AI에게 보내는 지시문
│  ├─ parts.js         눈금자, 채점 표시, 차트 같은 화면 부품
│  ├─ views.js         화면별 동작 (홈, 시험, 채점, 결과, 코칭, 리포트)
│  └─ cmaps.js         한글 PDF를 읽는 데 필요한 글자 표
├─ api/ai.js           AI 호출을 대신해 주는 서버 함수 (API 키는 여기서만 씀)
├─ local-server.js     내 컴퓨터에서 실행하는 서버
├─ vercel.json         Vercel 설정 (서버 함수 실행 시간)
└─ .env.example        환경 변수 예시
```

스크립트는 `core.js → parts.js → views.js` 순서로 읽힙니다. 빌드 과정은 없습니다. 파일을 고치고 새로고침하면 바로 반영됩니다.

## Claude API로 쓰기 (빠르고 안정적, 유료)

1. https://platform.claude.com 에 가입하고 로그인합니다.
2. Settings > Billing에서 "Buy credits"로 크레딧을 충전합니다. 처음 구매는 최소 5달러입니다.
3. API keys에서 "Create Key"로 키를 만들고 복사합니다. 키는 만들 때 한 번만 보이니 바로 `.env`에 넣으세요.
4. `.env`를 아래처럼 씁니다. `GEMINI_API_KEY`가 있으면 Gemini가 먼저 쓰이므로 지우거나 앞에 `#`을 붙입니다.

```
ANTHROPIC_API_KEY=sk-ant-...
MODEL_DEFAULT=claude-haiku-5-5
MODEL_QUICK=claude-haiku-5-5
```

`claude-haiku-5-5`는 가장 빠르고 싼 등급입니다. 문제 품질을 더 올리고 싶으면 `MODEL_DEFAULT=claude-sonnet-5-5`로 바꾸세요. 대신 문제를 만들 때마다 약 20배 비쌉니다.

5. 서버를 다시 켜고 터미널에 `AI 연결: Claude (...)`가 보이는지 확인합니다.
6. Claude Console의 Limits에서 월 사용 한도를 걸어 두면 그 이상은 나가지 않습니다.

## 1. Gemini API 키 받기 (무료)

1. https://aistudio.google.com 에 Google 계정으로 로그인합니다.
2. "Get API key"에서 키를 만듭니다. 결제 정보 없이 무료 등급으로 시작됩니다.
3. 만든 키를 복사해 둡니다. 다른 사람에게 보여 주거나 GitHub에 올리지 마세요.

## 2. 실행 방법

### 그냥 열기 (AI 없음)

`index.html`을 더블클릭하면 열립니다. 서버가 없어서 예시 문제 6개로 시험, 진단, 코칭(실마리), 재시험, 리포트만 써 볼 수 있습니다.

### 내 컴퓨터에서 AI와 함께 실행

Node.js 18 이상이 필요합니다. 설치할 패키지는 없습니다.

```bash
cd metacog-coach
cp .env.example .env        # Windows: copy .env.example .env
# .env 파일을 열어 GEMINI_API_KEY= 뒤에 키를 붙여 넣는다
node local-server.js
```

브라우저에서 http://localhost:3000 을 엽니다. 터미널에 `AI 연결: Gemini (...)`가 보이면 자료를 올려 문제를 만들 수 있습니다.

### Vercel에 배포

```bash
npm i -g vercel
cd metacog-coach
vercel                                   # 처음 한 번: 로그인하고 프로젝트 연결
vercel env add GEMINI_API_KEY production # 값을 물어보면 키를 붙여 넣는다
vercel --prod                            # 배포
```

배포 주소로 들어가면 `/api/ai`가 자동으로 연결됩니다. 환경 변수를 바꾼 뒤에는 `vercel --prod`로 다시 배포해야 반영됩니다.

## 환경 변수

| 이름 | 설명 |
|---|---|
| `GEMINI_API_KEY` | Google AI Studio에서 발급한 키. 있으면 Gemini를 씁니다. |
| `GEMINI_MODEL` | 문제 만들기와 채점에 쓰는 Gemini 모델. 기본값 `gemini-3.8-flash` |
| `GEMINI_MODEL_QUICK` | 코칭 대화에 쓰는 Gemini 모델. 기본값은 `GEMINI_MODEL`과 같음 |
| `GEMINI_FALLBACK_MODELS` | 기본 모델이 붐비거나 한도에 걸릴 때 차례로 대신 부를 모델(쉼표로 구분). 기본값 `gemini-3.5-flash,gemini-2.5-flash`. 비워 두면 대신 부르지 않음 |
| `GEMINI_THINKING` | Gemini 3 계열이 답하기 전에 생각하는 양. `low`(기본, 빠름) / `medium` / `high` / `default`(모델 기본값). 문제 품질이 아쉬우면 `medium`으로 올려 보세요 |
| `ANTHROPIC_API_KEY` | Claude Console에서 발급한 키. Gemini 키가 없을 때만 씁니다. |
| `MODEL_DEFAULT` / `MODEL_QUICK` | Claude 모델. 기본값 `claude-sonnet-5-5` / `claude-haiku-5-5` |
| `PORT` | `local-server.js`의 포트. 기본값 3000 |

## Gemini 무료 등급에서 알아 둘 점

- **호출 횟수 제한**: 무료 등급은 분당·하루 호출 수에 제한이 있습니다. 정확한 숫자는 AI Studio의 사용량 화면에서 확인하세요. 시험 한 번에 AI를 6~12번 부르므로, 여러 명이 동시에 쓰면 "요청이 몰렸거나 사용 한도에 닿았어요"가 뜰 수 있습니다. 1분쯤 뒤에 다시 누르면 됩니다.
- **데이터 사용**: 무료 등급으로 보낸 내용과 답은 Google이 제품 개선에 쓸 수 있고, 사람이 검토할 수도 있습니다. 강의자료는 괜찮지만 개인정보가 든 자료는 올리지 마세요.
- **서버가 붐빌 때**: "This model is currently experiencing high demand"(503)는 Google 쪽 서버가 붐빈다는 뜻이고 내 한도와는 관계없습니다. 서버 함수가 2초 기다렸다가 같은 모델로 한 번 더 부르고, 그래도 안 되면 `GEMINI_FALLBACK_MODELS`의 모델로 차례로 넘어갑니다. 다른 모델이 대신 답하면 터미널에 `... 대신 ... 로 답함`이 찍힙니다. 모두 붐비면 화면에 "AI 서버가 지금 많이 붐벼서"가 뜨니 잠시 뒤 다시 누르세요.
- **모델 이름**: Gemini 모델은 자주 바뀝니다. "모델 이름을 찾지 못했어요"가 뜨면 AI Studio에서 무료로 쓸 수 있는 Flash 모델 이름을 확인해 `GEMINI_MODEL`에 넣으세요.
- **문제 품질**: Flash 모델과 Claude의 문제·채점 품질은 직접 비교해 보는 것이 좋습니다. `.env`에서 키만 바꿔 넣으면 같은 화면으로 비교할 수 있습니다.

## 그 밖에 알아 둘 점

- **공개 주소**: 배포하면 주소를 아는 사람은 누구나 내 키로 문제를 만들 수 있습니다. `api/ai.js`는 이 사이트의 화면에서 보낸 요청만 받지만 완전한 방어는 아닙니다. 발표가 끝나면 키를 지우세요.
- **기록 저장**: 시험 기록은 각자의 브라우저(localStorage)에 저장됩니다. 다른 기기나 브라우저에서는 보이지 않고, 브라우저 데이터를 지우면 사라집니다.
- **PDF**: 글자가 들어 있는 PDF만 읽습니다. 스캔본은 내용을 복사해 붙여 넣어야 합니다. PDF 읽기 도구(pdf.js)와 글꼴은 인터넷에서 받아 오므로 오프라인에서는 붙여넣기만 됩니다.
- **실행 시간**: `vercel.json`에서 서버 함수 실행 시간을 120초로 잡았습니다. 배포할 때 이 값 때문에 오류가 나면 60으로 낮추세요.
- **문제가 생기면**: 화면의 오류 문구와 함께, 터미널(또는 Vercel의 Logs 화면)에 찍힌 `[api/ai]` 줄을 확인하세요. AI 서비스가 돌려준 실제 이유가 적혀 있습니다.

## 고치기 쉬운 곳

- 자신 있음의 기준(70%), 복습 간격, 자료 길이 제한: `js/core.js` 맨 위의 상수
- 문제 작성 규칙, 채점 규칙, 코칭 규칙: `js/core.js`의 `RULES_Q`, `PROMPT_GRADE`, `coachRules`
- 색과 글꼴: `css/style.css` 맨 위의 `:root`
