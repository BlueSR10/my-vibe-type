// 결과 카드를 1080x1350 캔버스에 그린다. 미리보기와 PNG 저장이 같은 함수를 쓴다.
import { TYPES } from "./data.js";
import { SITE_NAME } from "./config.js";

export const CARD_W = 1080;
export const CARD_H = 1350;

const FONT = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';
const EMOJI = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const M = 72; // 좌우 여백

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// 띄어쓰기 단위로 줄바꿈하고, 한 단어가 폭보다 길면 글자 단위로 자른다.
export function wrapText(ctx, text, maxW) {
  const lines = [];
  let line = "";
  const push = () => { if (line) lines.push(line); line = ""; };
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const trial = line ? line + " " + word : word;
    if (ctx.measureText(trial).width <= maxW) { line = trial; continue; }
    push();
    if (ctx.measureText(word).width <= maxW) { line = word; continue; }
    for (const ch of word) {
      if (ctx.measureText(line + ch).width > maxW) push();
      line += ch;
    }
  }
  push();
  return lines;
}

function setFont(ctx, weight, size) { ctx.font = `${weight} ${size}px ${FONT}`; }

function drawLines(ctx, lines, x, top, lh) {
  lines.forEach((l, i) => ctx.fillText(l, x, top + lh * (i + 0.5)));
}

export function drawCard(canvas, code, opts = {}) {
  const t = TYPES[code];
  if (!t) throw new Error("unknown type " + code);
  const urlText = opts.url ?? (location.host + location.pathname);
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  const W = CARD_W, H = CARD_H;
  const lightInk = luminance(t.ink) > 0.5; // 어두운 배경 카드

  // 배경
  const g = ctx.createLinearGradient(0, 0, W * 0.55, H);
  g.addColorStop(0, t.c1);
  g.addColorStop(1, t.c2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // 어두운 카드는 밝은 글자 대비를 위해 전체를 한 겹 더 어둡게
  if (lightInk) { ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.fillRect(0, 0, W, H); }
  // 글자 뒤 대비를 돕는 부드러운 빛
  const glow = ctx.createRadialGradient(W / 2, 470, 40, W / 2, 470, 720);
  const gc = lightInk ? "0,0,0" : "255,255,255";
  glow.addColorStop(0, `rgba(${gc},${lightInk ? 0.22 : 0.4})`);
  glow.addColorStop(1, `rgba(${gc},0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  // 장식 원
  ctx.fillStyle = lightInk ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.28)";
  ctx.beginPath(); ctx.arc(W - 40, 70, 190, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(30, 760, 120, 0, Math.PI * 2); ctx.fill();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = t.ink;

  // 라벨 (반투명 알약 위에 그려 어떤 배경에서도 읽히게 한다)
  setFont(ctx, 700, 36);
  const labelW = ctx.measureText(SITE_NAME).width + 72;
  ctx.fillStyle = lightInk ? "rgba(0,0,0,0.4)" : "rgba(255,255,255,0.72)";
  rrect(ctx, (W - labelW) / 2, 72, labelW, 64, 32);
  ctx.fill();
  ctx.fillStyle = t.ink;
  ctx.fillText(SITE_NAME, W / 2, 105);

  // 아래쪽 패널 내용 측정 (글자 크기를 줄여 가며 맞춘다)
  const panelX = M, panelW = W - M * 2, pad = 48, bullet = 40;
  const panelBottom = H - 150;
  const maxPanelH = 470;
  const MIN_T = 26;
  let tSize = 36, traitLines, quoteLines, lhT, lhQ, panelH;
  const gapItem = 14, divGap = 26;
  for (; ; tSize -= 2) {
    const qSize = tSize + 2;
    lhT = Math.round(tSize * 1.4);
    lhQ = Math.round(qSize * 1.45);
    setFont(ctx, 600, tSize);
    traitLines = t.traits.map((s) => wrapText(ctx, s, panelW - pad * 2 - bullet));
    setFont(ctx, 700, qSize);
    quoteLines = wrapText(ctx, t.quote, panelW - pad * 2);
    const traitsH = traitLines.reduce((a, l) => a + l.length * lhT, 0) + gapItem * (traitLines.length - 1);
    panelH = pad * 2 + traitsH + divGap * 2 + 2 + quoteLines.length * lhQ;
    if (panelH <= maxPanelH || tSize <= MIN_T) break;
  }
  const panelTop = panelBottom - panelH;

  // 위쪽 영역: 이모지, 코드 알약, 이름, 한 줄 소개
  const zoneTop = 150, zoneBottom = panelTop - 30;
  const avail = zoneBottom - zoneTop;
  const pillH = 64, gap1 = 22, gap2 = 28, gap3 = 18;
  // 이름 크기: 두 줄 안에 들어가는 가장 큰 크기
  let nSize = 84, nameLines;
  for (; nSize >= 52; nSize -= 4) {
    setFont(ctx, 800, nSize);
    nameLines = wrapText(ctx, t.name, W - M * 2);
    if (nameLines.length <= 2) break;
  }
  const lhN = Math.round(nSize * 1.2);
  setFont(ctx, 500, 40);
  const tagLines = wrapText(ctx, t.tagline, W - M * 2).slice(0, 2);
  const lhG = 54;
  const rest = pillH + gap1 + gap2 + nameLines.length * lhN + gap3 + tagLines.length * lhG;
  const eSize = Math.max(110, Math.min(190, Math.floor((avail - rest) / 1.15)));
  const eH = Math.round(eSize * 1.15);
  const total = eH + rest;
  let y = zoneTop + Math.max(0, (avail - total) / 2);

  ctx.fillStyle = t.ink;
  ctx.font = `${eSize}px ${EMOJI}`;
  ctx.fillText(t.emoji, W / 2, y + eH / 2);
  y += eH;

  // 코드 알약 (글자를 한 자씩 배치해 자간을 직접 맞춘다)
  setFont(ctx, 800, 40);
  const spacing = 14;
  const lw = [...code].map((c) => ctx.measureText(c).width);
  const textW = lw.reduce((a, b) => a + b, 0) + spacing * (code.length - 1);
  const pillW = textW + 88;
  y += gap1;
  ctx.fillStyle = t.ink;
  rrect(ctx, (W - pillW) / 2, y, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.fillStyle = lightInk ? t.c1 : "#ffffff";
  ctx.textAlign = "left";
  let cx = (W - textW) / 2;
  [...code].forEach((c, i) => { ctx.fillText(c, cx, y + pillH / 2 + 1); cx += lw[i] + spacing; });
  ctx.textAlign = "center";
  y += pillH + gap2;

  ctx.fillStyle = t.ink;
  setFont(ctx, 800, nSize);
  drawLines(ctx, nameLines, W / 2, y, lhN);
  y += nameLines.length * lhN + gap3;
  setFont(ctx, 500, 40);
  drawLines(ctx, tagLines, W / 2, y, lhG);

  // 패널
  ctx.fillStyle = lightInk ? "rgba(0,0,0,0.3)" : "rgba(255,255,255,0.66)";
  rrect(ctx, panelX, panelTop, panelW, panelH, 44);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = lightInk ? "rgba(255,255,255,0.25)" : "rgba(255,255,255,0.8)";
  ctx.stroke();

  ctx.fillStyle = t.ink;
  ctx.textAlign = "left";
  setFont(ctx, 600, tSize);
  let py = panelTop + pad;
  traitLines.forEach((lines) => {
    ctx.beginPath();
    ctx.arc(panelX + pad + 9, py + lhT / 2, 9, 0, Math.PI * 2);
    ctx.fill();
    drawLines(ctx, lines, panelX + pad + bullet, py, lhT);
    py += lines.length * lhT + gapItem;
  });
  py += -gapItem + divGap;
  ctx.globalAlpha = 0.28;
  ctx.fillRect(panelX + pad, py, panelW - pad * 2, 2);
  ctx.globalAlpha = 1;
  py += 2 + divGap;
  ctx.textAlign = "center";
  setFont(ctx, 700, tSize + 2);
  drawLines(ctx, quoteLines, W / 2, py, lhQ);

  // 푸터: 주소는 줄이기 전에 글자 크기부터 낮추고, 그래도 넘칠 때만 자른다.
  const maxFootW = panelW - 64;
  let fSize = 30;
  setFont(ctx, 600, fSize);
  while (fSize > 22 && ctx.measureText(urlText).width > maxFootW) { fSize -= 2; setFont(ctx, 600, fSize); }
  let foot = urlText;
  while (foot.length > 4 && ctx.measureText(foot).width > maxFootW) foot = foot.slice(0, -2) + "…";
  const footUrlW = ctx.measureText(foot).width;
  const tag = "AI 메이커 유형 테스트";
  setFont(ctx, 600, 26);
  const footW = Math.min(panelW, Math.max(ctx.measureText(tag).width, footUrlW) + 64);
  ctx.fillStyle = lightInk ? "rgba(0,0,0,0.4)" : "rgba(255,255,255,0.72)";
  rrect(ctx, (W - footW) / 2, H - 138, footW, 104, 30);
  ctx.fill();
  ctx.fillStyle = t.ink;
  ctx.fillText(tag, W / 2, H - 106);
  setFont(ctx, 600, fSize);
  ctx.fillText(foot, W / 2, H - 68);
}

export function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    const fromDataUrl = () => {
      try {
        const [head, b64] = canvas.toDataURL("image/png").split(",");
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        resolve(new Blob([bytes], { type: head.match(/:(.*?);/)[1] }));
      } catch (e) { reject(e); }
    };
    if (canvas.toBlob) canvas.toBlob((b) => (b ? resolve(b) : fromDataUrl()), "image/png");
    else fromDataUrl();
  });
}
