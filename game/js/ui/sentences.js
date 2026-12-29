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

// 置き場所の文（「1番か5番から並べると決まります」など）を外したもの。技の詳細では、条件を「いつ決まる？」に別に出すので、「どんな技？」では、くり返さない
const PLACE = /^\s*(?:盤の、?)?(?:冒頭（1番）|1番|どの位置|フレーズの終わり|どこからでも).*(?:決まります|使います)[（）。\s]*/;
export function withoutPlace(text) {
  const all = splitSentences(text), rest = all.filter((s) => !PLACE.test(s));
  return (rest.length ? rest : all).join('').trim();
}

// 説明の要点だけ: 先頭から、文の切れ目で、max 字まで（最初の1文は、必ず入れる）。「1番か5番から並べると決まります」のような置き場所の文は、外す（全文は「くわしく」で読める）
export function gist(text, max = 72) {
  const all = splitSentences(text), body = all.filter((s) => !/(?:決まります|使います)[）。\s]*$/.test(s));
  let out = '';
  for (const s of body.length ? body : all) { if (out && (out + s).length > max) break; out += s; }
  return out.trim();
}
