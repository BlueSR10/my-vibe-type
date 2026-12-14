import { QUESTIONS, TYPES, AXES } from "./data.js";
import { drawCard, canvasToBlob, CARD_W, CARD_H } from "./card.js";
import { REPO_URL, BOOTH_URL, SITE_URL, SITE_NAME } from "./config.js";

const $ = (id) => document.getElementById(id);
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const SAMPLE = "PVS";
const N = QUESTIONS.length;
const hasType = (c) => typeof c === "string" && Object.prototype.hasOwnProperty.call(TYPES, c);

// 점수 = 축마다 선택한 보기의 s 합. 0보다 크면 앞 글자, 아니면 뒤 글자.
export function scoreAnswers(answers) {
  const sum = { plan: 0, check: 0, show: 0 };
  QUESTIONS.forEach((q, i) => { sum[q.axis] += q[answers[i]].s; });
  return ["plan", "check", "show"].map((k) => (sum[k] > 0 ? AXES[k].pos : AXES[k].neg)).join("");
}

const screens = { intro: $("s-intro"), quiz: $("s-quiz"), result: $("s-result") };
const headings = { intro: $("intro-title"), quiz: $("q-text"), result: $("r-name") };

function show(name) {
  for (const k in screens) screens[k].hidden = k !== name;
  window.scrollTo(0, 0);
  headings[name].focus({ preventScroll: true });
}

// 토스트
let toastTimer;
function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 4200);
}

// ---------- blob 주소 관리 ----------
const liveUrls = new Set();
function blobUrl(blob, ttl) {
  const url = URL.createObjectURL(blob);
  liveUrls.add(url);
  if (ttl) setTimeout(() => revoke(url), ttl);
  return url;
}
function revoke(url) { if (url && liveUrls.delete(url)) URL.revokeObjectURL(url); }
addEventListener("pagehide", () => { for (const u of [...liveUrls]) revoke(u); });

// ---------- 소개 ----------
if (REPO_URL) { $("repo-link").href = REPO_URL; $("repo-link").hidden = false; }
if (BOOTH_URL) { $("booth-link").href = BOOTH_URL; $("booth").hidden = false; }

(function drawSamplePreview() {
  const big = document.createElement("canvas");
  drawCard(big, SAMPLE);
  const small = $("sample-canvas");
  const ctx = small.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(big, 0, 0, CARD_W, CARD_H, 0, 0, small.width, small.height);
})();

// ---------- 화면 이동 (뒤로 가기 = history) ----------
// 상태: {v:"intro"} | {v:"quiz", i} | {v:"result", code, mode, from?}
function go(state, url) {
  history.pushState(state, "", url);
  render(state);
}

function render(s) {
  clearTimeout(advanceTimer);
  locked = false;
  if (s && s.v === "quiz" && Number.isInteger(s.i) && s.i >= 0 && s.i < N && s.i <= answers.length) {
    idx = s.i;
    renderQuestion();
    show("quiz");
    announce();
  } else if (s && s.v === "result" && hasType(s.code)) {
    showResult(s.code, s.mode, s.from);
  } else {
    if (s && s.v === "quiz") history.replaceState({ v: "intro" }, "", location.pathname);
    show("intro");
  }
}
addEventListener("popstate", (e) => render(e.state));

// ---------- 문항 ----------
let idx = 0;
let answers = [];
let locked = false;
let advanceTimer;

function startQuiz() {
  answers = [];
  go({ v: "quiz", i: 0 }, location.pathname);
}

function renderQuestion() {
  const q = QUESTIONS[idx];
  $("q-count").textContent = `${idx + 1} / ${N}`;
  $("q-fill").style.width = `${((idx + 1) / N) * 100}%`;
  $("q-bar").setAttribute("aria-valuenow", idx + 1);
  $("q-text").textContent = q.q;
  for (const k of ["a", "b"]) {
    const b = $("opt-" + k);
    b.querySelector(".t").textContent = q[k].text;
    const on = answers[idx] === k;
    b.classList.toggle("selected", on);
    b.setAttribute("aria-pressed", String(on));
  }
  const body = $("q-body");
  body.classList.remove("enter");
  if (!reduceMotion.matches) { void body.offsetWidth; body.classList.add("enter"); }
}

// 화면이 보인 뒤에 라이브 영역 문구를 바꿔야 스크린 리더가 읽는다.
let liveTimer;
function announce() {
  const live = $("q-live");
  live.textContent = "";
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => { live.textContent = `${N}문항 중 ${idx + 1}번째. ${QUESTIONS[idx].q}`; }, 80);
}

function pick(choice) {
  if (locked) return;
  locked = true;
  answers[idx] = choice;
  for (const k of ["a", "b"]) {
    $("opt-" + k).classList.toggle("selected", k === choice);
    $("opt-" + k).setAttribute("aria-pressed", String(k === choice));
  }
  const next = () => {
    locked = false;
    if (idx < N - 1) {
      idx++;
      history.pushState({ v: "quiz", i: idx }, "");
      renderQuestion();
      announce();
    } else {
      go({ v: "result", code: scoreAnswers(answers), mode: "mine" });
    }
  };
  if (reduceMotion.matches) next(); else advanceTimer = setTimeout(next, 180);
}

$("opt-a").addEventListener("click", () => pick("a"));
$("opt-b").addEventListener("click", () => pick("b"));
$("btn-back").addEventListener("click", () => history.back());
document.addEventListener("keydown", (e) => {
  if (screens.quiz.hidden || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === "KeyA" || e.code === "Digit1" || e.code === "Numpad1") pick("a");
  else if (e.code === "KeyB" || e.code === "Digit2" || e.code === "Numpad2") pick("b");
});

// ---------- 결과 ----------
const canvas = $("r-canvas");
const img = $("r-img");
let view = null; // { code, mode }
let cardBlob = null; // 현재 카드 PNG (저장·공유 때 바로 쓰도록 미리 만든다)
let previewUrl = null;
let renderToken = 0;

const BANNERS = { shared: "친구의 유형이에요", sample: "예시 결과예요", peek: "찰떡 궁합 유형이에요" };

const baseUrl = () => SITE_URL || `${location.origin}${location.pathname}`;
const linkFor = (code) => `${baseUrl()}?t=${code}`;

function showResult(code, mode, from) {
  const t = TYPES[code];
  view = { code, mode };
  const token = ++renderToken;
  drawCard(canvas, code, SITE_URL ? { url: SITE_URL.replace(/^https?:\/\//, "") } : {});
  cardBlob = canvasToBlob(canvas);
  cardBlob.catch(() => {});
  // 보이는 카드는 <img>: 인앱 브라우저에서도 길게 눌러 저장할 수 있다.
  revoke(previewUrl); previewUrl = null;
  img.hidden = true; img.removeAttribute("src");
  canvas.hidden = false;
  img.alt = `${t.name} 카드. 유형 ${code}. ${t.tagline}`;
  cardBlob.then((b) => {
    if (token !== renderToken) return;
    previewUrl = blobUrl(b);
    const swap = () => { if (token === renderToken) { img.hidden = false; canvas.hidden = true; } };
    img.src = previewUrl;
    img.decode().then(swap, swap);
  }, () => {});

  $("r-name").textContent = `${t.emoji} ${t.name}`;
  $("r-tagline").textContent = t.tagline;
  $("r-traits").replaceChildren(...t.traits.map((s) => Object.assign(document.createElement("li"), { textContent: s })));
  $("r-quote").textContent = t.quote;
  $("r-tip").textContent = t.tip;
  const m = TYPES[t.match];
  $("r-match").textContent = `${m.emoji} ${m.name}`;
  $("r-match").setAttribute("aria-label", `찰떡 궁합 ${m.name} 카드 보기`);

  const banner = $("r-banner");
  banner.hidden = mode === "mine";
  banner.textContent = BANNERS[mode] || "";
  const mine = mode === "mine";
  $("r-mine").hidden = !mine;
  $("linkbox").hidden = true;
  const cta = $("btn-cta");
  cta.hidden = mine;
  cta.textContent = mode === "peek" ? (from === "mine" ? "내 결과로 돌아가기" : "돌아가기") : "나도 해 보기";
  show("result");
}

$("r-match").addEventListener("click", () => {
  go({ v: "result", code: TYPES[view.code].match, mode: "peek", from: view.mode });
});
$("btn-cta").addEventListener("click", () => {
  if (view.mode === "peek") history.back(); else startQuiz();
});
$("btn-start").addEventListener("click", startQuiz);
$("btn-again").addEventListener("click", startQuiz);
$("btn-sample").addEventListener("click", () => go({ v: "result", code: SAMPLE, mode: "sample" }));

// ---------- 저장 · 공유 · 복사 ----------
function download(blob, name) {
  const url = blobUrl(blob, 120000);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const prev = document.activeElement;
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px";
    document.body.appendChild(ta);
    ta.focus({ preventScroll: true });
    ta.select();
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { /* 복사 불가 */ }
    ta.remove();
    if (prev && prev.focus) prev.focus({ preventScroll: true });
    return ok;
  }
}

function showLink(url) {
  $("linkbox").hidden = false;
  const input = $("r-link");
  input.value = url;
  input.focus({ preventScroll: true });
  input.select();
  input.setSelectionRange(0, url.length);
}

const fileName = () => `vibe-type-${view.code}.png`;

$("btn-save").addEventListener("click", async () => {
  try {
    download(await cardBlob, fileName());
    toast("저장을 요청했어요. 저장이 안 되면 카드를 길게 눌러 저장해 주세요");
  } catch { toast("이미지를 만들지 못했어요. 카드를 길게 눌러 저장해 주세요"); }
});

$("btn-copy").addEventListener("click", async () => {
  const url = linkFor(view.code);
  if (await copyText(url)) { $("linkbox").hidden = true; toast("링크를 복사했어요"); }
  else { showLink(url); toast("복사하지 못했어요. 아래 링크를 길게 눌러 복사해 주세요"); }
});

$("btn-share").addEventListener("click", async () => {
  const t = TYPES[view.code];
  const url = linkFor(view.code);
  const text = `내 바이브 유형은 ${t.emoji} ${t.name}!`;
  let file = null;
  try { file = new File([await cardBlob], fileName(), { type: "image/png" }); } catch { /* 이미지 없이 진행 */ }
  if (navigator.share) {
    try {
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: SITE_NAME, text: `${text}\n${url}` });
      } else {
        await navigator.share({ title: SITE_NAME, text, url });
      }
      toast("공유했어요");
      return;
    } catch (err) {
      if (err && err.name === "AbortError") return;
    }
  }
  if (await copyText(url)) {
    toast("이 기기에서는 바로 공유할 수 없어요. 링크를 복사했으니 카드를 길게 눌러 저장해 주세요");
  } else {
    showLink(url);
    toast("이 기기에서는 바로 공유할 수 없어요. 아래 링크를 길게 눌러 복사해 주세요");
  }
});

// ---------- 시작 ----------
(function init() {
  const s = history.state;
  const param = new URLSearchParams(location.search).get("t");
  const code = param && param.toUpperCase();
  if (s && s.v === "result" && hasType(s.code)) render(s);
  else if (hasType(code)) {
    const st = { v: "result", code, mode: "shared" };
    history.replaceState(st, "");
    render(st);
  } else {
    history.replaceState({ v: "intro" }, "");
    show("intro");
  }
})();
