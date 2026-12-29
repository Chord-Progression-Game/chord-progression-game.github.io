// 点が動いた理由（core/scorediff.js）のテスト。2026-12-01 夜。
//   ・内訳の行の合計 = 合計点（右の「技」の欄の足し算が、合計と合う）
//   ・駒を置く・外す・置きかえる・動かすと、差の行の合計 = 合計点の差。理由（技・ジャッジ・コンボ・種類ボーナス・高度なコード）が、出る
//   ・無作為な盤で、何度でも、この2つが成り立つ
import { ChordTable } from '../js/core/chords.js';
import { analyze } from '../js/core/tricks.js';
import { scoreItems, scoreDelta, listExtras, listSum, pickLines, trickLabel, changeText } from '../js/core/scorediff.js';

export async function run(t) {
  const table = new ChordTable(await (await fetch('../data/chords.json')).json());
  const pieces = table.pieces();
  const board = (spec) => {
    const out = spec.trim().split(/\s+/).filter(Boolean).map((tok) => {
      if (tok === '-') return null;
      if (tok === '→') return table.repeatId;
      const c = table.byName(tok);
      if (!c) throw new Error('知らない駒: ' + tok);
      return c.id;
    });
    while (out.length < 8) out.push(null);
    return out;
  };
  const an = (spec) => analyze(board(spec), table);
  const sum = (items) => items.reduce((s, x) => s + x.points, 0);

  // ============ 1. 内訳 ============
  {
    const r = an('Ⅰ Ⅱm7 Ⅴ7 Ⅵm7');
    const items = scoreItems(r);
    t.ok('内訳: 偽終止・強進行などの技の行・ジャッジの行・種類ボーナスの行がある', [...items.values()].some((x) => x.kind === 'trick') && [...items.values()].some((x) => x.kind === 'judge') && [...items.values()].some((x) => x.kind === 'variety'));
    t.eq('内訳: 行の合計 = 合計点（0点で切る前の値）', listSum(r), r.score.raw);
    t.eq('内訳: 右の欄に足す行（種類ボーナス・高度なコード・上限）の合計 + 技・「？」・ジャッジの行の合計 = 合計点', sum(listExtras(r)) + r.instances.reduce((s, i) => s + i.total, 0) + (r.oddities || []).reduce((s, o) => s + o.total, 0) + r.critiques.reduce((s, c) => s + c.points, 0), r.score.raw);
    t.ok('内訳: 種類ボーナスの行は、「種類ボーナス（N種類）」', listExtras(r).some((x) => /^種類ボーナス（\d+種類）$/.test(x.label)));
  }
  {
    // ご指定の例（点の内訳が、合計と合わなかった盤）: 一覧の技 + ジャッジの行の合計と、合計点の差が、種類ボーナスと高度なコード
    const r = an('ⅣM7 Ⅲ7 Ⅴ#dim7 Ⅵm7 Ⅰ7');
    const listed = r.instances.reduce((s, i) => s + i.total, 0) + r.critiques.reduce((s, c) => s + c.points, 0) + (r.oddities || []).reduce((s, o) => s + o.total, 0);
    t.eq('内訳: 欄の行（技・ジャッジ・「？」）だけの合計との差 = 種類ボーナス + 高度なコード + 上限の調整', r.score.raw - listed, sum(listExtras(r)));
  }
  t.eq('内訳: 空の盤は、行がない', scoreItems(an('')).size, 0);

  // ============ 2. 差 ============
  {
    const e = an('');
    let d = scoreDelta(e, an('Ⅰ'));
    t.eq('差: 技にならない駒を1つ置くと、点は動かない（行なし）', [d.total, d.items.length], [0, 0]);
    const a = an('Ⅰ Ⅱm7 Ⅴ7'), b = an('Ⅰ Ⅱm7 Ⅴ7 Ⅵm7');
    d = scoreDelta(a, b);
    t.eq('差: Ⅴ7 の後に Ⅵm7 を置く（偽終止）: 差の行の合計 = 合計点の差', [sum(d.items), d.total], [b.score.total - a.score.total, b.score.total - a.score.total]);
    t.ok('差: 新しく決まった技（偽終止）が、「新しい」行で、一番上（差が大きい）に出る', d.items[0].kind === 'trick' && d.items[0].change === 'new' && /偽終止/.test(d.items[0].label) && d.items[0].points > 0, d.items.map((x) => `${x.label}${x.points}`).join(' / '));
    d = scoreDelta(b, a);
    t.eq('差: Ⅵm7 を外す: 差の合計 = 合計点の差（マイナス）。偽終止が、「なくなった」行で、マイナスで出る', [d.total < 0, sum(d.items) === d.total, d.items.some((x) => x.change === 'gone' && /偽終止/.test(x.label) && x.points < 0)], [true, true, true]);
    t.eq('差: 外すとき、changeText は「なくなった」', changeText(d.items.find((x) => x.change === 'gone')), 'なくなった');
  }
  {
    // 冒頭のドミナントは、−100（「？」）
    const a = an(''), b = an('Ⅴ7');
    const d = scoreDelta(a, b);
    t.eq('差: 冒頭（1番）に Ⅴ7 を置く: 「？」の行が、−100。合計点は 0 で止まる（0点より下にはならない）ので、差の合計 = 合計点の差は「その他」で合わせる', [d.total, sum(d.items), d.items.some((x) => x.kind === 'odd' && x.points === -100)], [0, 0, true]);
    t.ok('差: 0点で止まったことは、「0点より下にはなりません」の行（floor）で、分かる', d.items.some((x) => x.kind === 'other' && x.floor && /0点より下/.test(x.label) && x.points === 100));
    t.eq('差: 「0点より下にはなりません」は、札の行（+100）にはしない（合計のそばに書く）', pickLines(d, 3).lines.map((x) => x.label), ['？ 冒頭のドミナント']);
    // 0点で止まっていた減点が、次の駒で効く: 内訳の合計と、合計点の差の食いちがいを、「0点で止まっていた減点」の行で出す
    const p = an('Ⅴ7 Ⅵm Ⅳ Ⅴ'), q = an('Ⅴ7 Ⅵm Ⅳ Ⅴ Ⅰ'), e2 = scoreDelta(p, q);
    t.eq('差: 0点から上がるとき: 差の行の合計 = 合計点の差・「その他」とは書かない', [sum(e2.items), e2.items.some((x) => /その他/.test(x.label))], [q.score.total - p.score.total, false]);
  }
  {
    // 同じ技の形が変わっただけのとき: 「なくなった」と「新しく」の2行にしない（2026-12-30）
    const go = (x, y) => scoreDelta(an(x), an(y));
    let d = go('ⅣM7 Ⅲ7 Ⅵm7', 'ⅣM7 Ⅲ7 Ⅵm7 Ⅰ7');
    let r = d.items.filter((x) => x.kind === 'trick' && /丸サ/.test(x.label));
    t.eq('差: 丸サ進行が「Ⅰ7まで」に のびる: 丸サの行は1つ（のびた・プラス）・「なくなった」は出ない', [r.length, r[0].change, r[0].note, r[0].points > 0, d.items.some((x) => x.change === 'gone')], [1, 'changed', 'のびた', true, false]);
    d = go('ⅣM7 Ⅲ7 Ⅵm7 Ⅰ7', 'ⅣM7 Ⅲ7 Ⅵm7'); r = d.items.filter((x) => /丸サ/.test(x.label));
    t.eq('差: Ⅰ7 を外す: 「短くなった」の1行（マイナス）', [r.length, r[0].note, r[0].points < 0], [1, '短くなった', true]);
    d = go('Ⅱm7 Ⅴ7', 'Ⅱm7 Ⅴ7 ⅠM7'); r = d.items.filter((x) => /ツーファイブワン/.test(x.label));
    t.eq('差: 強進行がツーファイブワンになる: 1行で「強進行から」', [r.length, r[0].note, d.items.some((x) => x.change === 'gone')], [1, '強進行から', false]);
    t.eq('差: まとめても、差の行の合計 = 合計点の差', [sum(go('Ⅰ Ⅴ Ⅵm Ⅲm', 'Ⅰ Ⅴ Ⅵm Ⅲm Ⅳ').items), sum(d.items)], [an('Ⅰ Ⅴ Ⅵm Ⅲm Ⅳ').score.total - an('Ⅰ Ⅴ Ⅵm Ⅲm').score.total, d.total]);
  }
  {
    // コンボ: 技が2つつながると、倍率が上がり、前からあった技の点も、増える
    const a = an('Ⅱm7 Ⅴ7'), b = an('Ⅱm7 Ⅴ7 Ⅰ');
    const d = scoreDelta(a, b);
    t.eq('差: 差の合計 = 合計点の差（Ⅱm7 Ⅴ7 → Ⅱm7 Ⅴ7 Ⅰ）', sum(d.items), b.score.total - a.score.total);
  }
  {
    // 無作為な盤で、何度でも成り立つ（置く・外す・置きかえる）
    let seed = 20261201;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    const ids = [...pieces.map((c) => c.id), null, null, table.repeatId];
    let bad = 0, n = 0, rawBad = 0;
    for (let k = 0; k < 600; k++) {
      const bd = Array.from({ length: 8 }, () => ids[Math.floor(rnd() * ids.length)]);
      const before = analyze(bd, table);
      if (listSum(before) !== before.score.raw) { rawBad++; if (rawBad <= 3) t.log && t.log(`raw不一致: 盤 ${bd.map((x) => (x === null ? '-' : table.byId(x).name)).join(' ')} / listSum ${listSum(before)} raw ${before.score.raw} / 技 ${before.instances.map((i) => i.id + ':' + i.total).join(',')} / 講評 ${before.critiques.map((c) => c.id + ':' + c.points).join(',')} / 「？」 ${(before.oddities || []).map((o) => o.total).join(',')} / ${JSON.stringify(before.score)}`); }
      const slot = Math.floor(rnd() * 8);
      const bd2 = bd.slice(); bd2[slot] = ids[Math.floor(rnd() * ids.length)];
      const after = analyze(bd2, table);
      const d = scoreDelta(before, after);
      n++;
      if (sum(d.items) !== d.total || d.total !== after.score.total - before.score.total) bad++;
    }
    t.eq(`無作為 ${600} 盤: 内訳の行の合計 = 0点で切る前の合計（raw）`, rawBad, 0);
    t.eq(`無作為 ${600} 盤（1つ置きかえ）: 差の行の合計 = 合計点の差`, bad, 0);
  }

  // ============ 3. 画面に出す行 ============
  {
    const lines = (n) => ({ items: Array.from({ length: n }, (_, i) => ({ key: `k${i}`, points: 100 - i * 10, label: `行${i}` })) });
    let p = pickLines(lines(2), 3);
    t.eq('行の選び方: 3行以内なら、そのまま', [p.lines.length, p.rest], [2, null]);
    p = pickLines(lines(4), 3);
    t.eq('行の選び方: 4行までは、全部見せる（残りが1件だけのとき、「ほか 1 件」にしない）', [p.lines.length, p.rest], [4, null]);
    p = pickLines(lines(6), 3);
    t.eq('行の選び方: 6行なら、上から3行 + 「ほか3件」（点は、残りの合計）', [p.lines.map((x) => x.key), p.rest], [['k0', 'k1', 'k2'], { count: 3, points: 70 + 60 + 50 }]);
  }
  t.eq('技の名前: 変種があれば、（）で添える', trickLabel({ name: 'ドミナントモーション', variant: '強進行', sub: null, color: '#fff' }), 'ドミナントモーション（強進行）');
  t.eq('技の名前: よく知られた名前（sub）があれば、それを大きく', trickLabel({ name: 'Ⅳ-Ⅴ-Ⅲ-Ⅵ進行', sub: '王道進行', variant: null }), '王道進行（Ⅳ-Ⅴ-Ⅲ-Ⅵ進行）');
}
