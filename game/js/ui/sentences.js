// 文を、1文ずつに分ける（句点「。」で。かっこ・かぎかっこの中の「。」では分けない）。
//   「音楽理論の基礎」の本文を、1文1行にして、先頭の1文を太くするために使う（2026-12-17 のゼミのご指摘: 活字が苦手な人が見ると、圧倒される）。
//   つなげると、もとの文と、まったく同じになる（trim しない。文字は、足さない・消さない）
const OPEN = '（(「『［[';
const CLOSE = '）)」』］]';

export function splitSentences(text) {
  const src = String(text == null ? '' : text);
  const out = [];
  let depth = 0, buf = '';
  for (const ch of src) {
    buf += ch;
    if (OPEN.includes(ch)) depth++;
    else if (CLOSE.includes(ch)) depth = Math.max(0, depth - 1);
    else if (ch === '。' && depth === 0) { out.push(buf); buf = ''; }
  }
  if (buf) out.push(buf);
  return out.filter((s) => s.trim() !== '');
}
