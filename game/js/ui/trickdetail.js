// 技の詳細の画面。盤の上の技の枠（名前と点数の四角）・右の「技」の一覧の行・「理由」の欄の「くわしく」を押すと開く。
//   ・どんな技か / いつ決まるか / この盤での点数のしくみ / 固有進行なら、その進行が使われている曲（名前だけ。歌詞・メロディは出さない）
//   ・曲の「▶ 動画」: YouTube の公式の動画を、その場で再生する（押したときだけ、YouTube の埋め込みの再生画面を出す。2026-12-22）。動画の ID がない曲は、「YouTube で探す」のリンク
//   画面の部品だけ。中身は core/trickinfo.js（trickDetail）が作る。
import { h, clear } from './dom.js';
import { trickDetail } from '../core/trickinfo.js';
import { richNodes, seenSet } from './richtext.js';
import { withoutPlace } from './sentences.js';
import { SONGS, ytEmbedUrl, ytWatchUrl, ytSearchUrl } from '../core/songs.js';

const signed = (n) => (n < 0 ? `−${-n}` : `+${n}`);

export class TrickDetail {
  constructor({ root, onOpen = () => {}, onClose = () => {}, audition = null, onListen = null, onVideo = () => {}, onEvent = () => {} }) {
    Object.assign(this, { root, onOpen, onClose, audition, onListen, onVideo, onEvent });
    this.isOpen = false;
    this.current = null;
    this.video = null;                         // いま開いている動画の行 { li, id }（あれば）
    root.addEventListener('click', (e) => { if (e.target === root) this.close(); });          // 外側（暗いところ）をクリックしても、閉じる
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.isOpen) { this.close(); e.preventDefault(); } });
  }

  show(ins) {
    const d = trickDetail(ins);
    if (!d) return false;
    this.current = ins;
    this.build(d);
    this.root.classList.remove('hidden');
    if (!this.isOpen) { this.isOpen = true; this.onOpen(); }
    const body = this.root.querySelector('.td-body'); if (body) body.scrollTop = 0;
    return true;
  }
  close() {
    if (!this.isOpen) return;
    this.stopVideo();
    this.isOpen = false; this.current = null;
    this.root.classList.add('hidden');
    clear(this.root);
    this.onClose();
  }

  build(d) {
    const card = h('div', { class: 'card td-card', role: 'dialog', 'aria-label': `${d.name}の詳細`, style: { '--c': d.color } });
    const head = h('div', { class: 'td-head' },
      h('div', { class: 'td-titles' },
        h('span', { class: 'td-group' }, d.groupLabel),
        h('h3', { id: 'td-name' }, d.name, d.sub ? h('small', {}, d.sub) : null),
        h('div', { class: 'td-chords', id: 'td-chords' }, d.chordsLine, d.symbolsLine ? h('small', {}, d.symbolsLine) : null)),
      h('div', { class: 'td-btns' },
        !d.warn && this.onListen && this.current && this.current.chords && this.current.chords.length >= 2 ? h('button', { class: 'chip listen', id: 'td-listen', title: 'この技の和音の並びを、聴いてみる', onclick: () => this.onListen(this.current) }, h('b', {}, '▶'), ' 聴く') : null,
        h('button', { class: 'chip', id: 'td-close', onclick: () => this.close() }, '閉じる')));
    const body = h('div', { class: 'td-body' });
    const seen = this.seen = seenSet();                                      // この窓で、もう青くした用語（同じ用語は、最初の1回だけ青くする）
    const P = (text, cls = null) => h('p', cls ? { class: cls } : {}, ...richNodes(text, seen));          // 用語は、青い下線（タップで説明）

    if (d.warn) {
      body.append(this.section('どうして「？」？', P(d.explain)),
        this.section('いつ出る？', P(d.condition)),
        this.section('点数', h('p', {}, `${signed(d.total)}点（減点）。場所: ${d.positions.join('・')}番`)));
    } else {
      body.append(this.section('どんな技？', P(withoutPlace(d.explain)), d.groupNote ? P(d.groupNote, 'td-note') : null));
      const others = d.variants.filter((v) => !v.here);                       // いま盤にある形は、題と「どんな技？」に出ているので、ここではくり返さない
      if (others.length) body.append(this.section(others.length < d.variants.length ? 'ほかの形' : '形の違い', ...others.map((v) => h('div', { class: 'td-var' }, h('b', {}, v.name), P(withoutPlace(v.text))))));
      body.append(this.section('いつ決まる？', P(d.condition), d.overlayNote ? P(d.overlayNote, 'td-note') : null));
      body.append(this.pointsSection(d));
      const songs = this.songsSection(d); if (songs) body.append(songs);          // 曲の例がない技では、何も出さない（append(null) は「null」という文字になる。2026-12-30）
    }
    card.append(head, body);
    clear(this.root).append(card);
  }

  section(title, ...children) { return h('section', { class: 'td-sec' }, h('h4', {}, title), ...children.filter(Boolean)); }

  // 点数: 基本の点 → 同じ種類の技の繰り返し・コンボの倍率 → この盤での点
  pointsSection(d) {
    const p = d.points;
    const rows = [h('div', { class: 'td-pts' },
      h('span', {}, '基本の点'), h('b', {}, `${p.base}`),
      p.extra ? [h('span', {}, '形の上乗せ'), h('b', {}, signed(p.extra))] : null,
      h('span', {}, '同じ種類の繰り返し'), h('b', {}, `×${p.repeatMult}`),
      h('span', {}, 'コンボ'), h('b', {}, `×${p.comboMult}`),
      h('span', { class: 'sum' }, 'この盤での点'), h('b', { class: 'sum' }, `${p.total}`))];
    return this.section('点数のしくみ', ...rows,
      h('p', { class: 'td-note' }, `同じ種類の技は、2回目から点が下がります（${p.repeatRule.map((m) => `×${m}`).join('・')}…）。隣り合う技が駒をつないでいるとコンボの倍率がつきます。${d.seam ? 'ループのつなぎ目の技は、単独で、コンボには数えません。' : ''}`),
      d.pointsNote ? h('p', { class: 'td-note' }, ...richNodes(d.pointsNote, this.seen)) : null);
  }

  // この進行が使われている曲の例（固有進行など。名前だけ）
  songsSection(d) {
    const s = d.songs;
    if (!s) {
      if (d.group === 'named' && !d.custom) return this.section('この進行が使われている曲', h('p', { class: 'td-note' }, '曲の例は、まだ調べていません。'));
      return null;
    }
    const intro = [];
    if (s.viaMaruSa) intro.push(h('p', { class: 'td-note' }, 'ⅣM7 → Ⅲ7 → Ⅵm7 の形は「丸サ進行」と呼ばれます。次の曲が、この形を使っています。'));
    intro.push(h('p', { class: 'td-note' }, '資料に載っていた例です。曲の一部分（サビ・Aメロなど）で使われていて、調やコードの細かい形は曲ごとに違います。'));
    if (s.noJapanese) intro.push(h('p', { class: 'td-note warn' }, '日本の曲の例は、確認できていません。'));
    const withVideo = s.list.filter((x) => x.yt).length;
    if (withVideo) intro.push(h('p', { class: 'td-note' }, `「▶ 動画」を押すと、YouTube の公式の動画をここで再生します（${withVideo}曲）。`));
    const list = h('ul', { class: 'td-songs', id: 'td-songs' }, ...s.list.map((x) => {
      const li = h('li', { class: `${x.en ? 'en' : 'jp'}${x.yt ? ' has-video' : ''}`, dataset: x.yt ? { yt: x.yt } : {} },
        h('span', { class: 'st' }, x.t), h('span', { class: 'sa' }, x.a),
        x.yt
          ? h('button', { type: 'button', class: 'chip sv yt-play', title: `${x.t}（${x.a}）の動画を、ここで再生する`, onclick: () => this.toggleVideo(li, x) }, h('b', {}, '▶'), ' 動画')
          : h('a', { class: 'sv yt-find', href: ytSearchUrl(x), target: '_blank', rel: 'noopener noreferrer', title: `YouTube で「${x.t} ${x.a}」を探す（別のタブで開きます）` }, 'YouTube で探す ↗'),
        x.part ? h('span', { class: 'sp' }, x.part) : null, x.note ? h('span', { class: 'sn' }, x.note) : null, x.ytnote ? h('span', { class: 'sn yn' }, `動画: ${x.ytnote}`) : null);
      return li;
    }));
    return this.section(`この進行が使われている曲（${s.list.length}）`, ...intro, list, h('p', { class: 'td-src' }, `資料: ${s.sourceLabels.join(' / ')}`));
  }

  // 動画（YouTube の公式の埋め込みの再生画面）。押したときだけ読み込む。同時に開くのは 1本・もう一度押す（または「とじる」）と閉じる。ゲームの演奏は、再生のあいだ、止める（onVideo）
  toggleVideo(li, song) {
    const same = this.video && this.video.li === li;
    this.stopVideo();
    if (same) return;
    this.onVideo(true);
    const box = h('div', { class: 'td-yt', role: 'group', 'aria-label': `${song.t}（${song.a}）の動画` },
      h('iframe', { src: ytEmbedUrl(song.yt), title: `${song.t}（${song.a}）`, allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowfullscreen: '', referrerpolicy: 'strict-origin-when-cross-origin', loading: 'lazy' }),
      h('div', { class: 'td-ytbar' }, h('span', {}, 'YouTube の公式の動画を表示しています'), h('a', { href: ytWatchUrl(song.yt), target: '_blank', rel: 'noopener noreferrer' }, 'YouTube で開く ↗'), h('button', { type: 'button', class: 'chip yt-close', onclick: () => this.stopVideo() }, '閉じる')));
    li.append(box);
    li.classList.add('playing');
    const btn = li.querySelector('.yt-play'); if (btn) btn.setAttribute('aria-pressed', 'true');
    this.video = { li, id: song.yt, box };
    this.onEvent('yt_open', { title: song.t, a: song.a, yt: song.yt });
    if (box.scrollIntoView) { try { box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* 何もしない */ } }
  }
  stopVideo() {
    const v = this.video;
    if (!v) return;
    this.video = null;
    v.li.classList.remove('playing');
    const btn = v.li.querySelector('.yt-play'); if (btn) btn.setAttribute('aria-pressed', 'false');
    v.box.remove();                                            // iframe を外すと、再生も止まる
    this.onVideo(false);
  }
}

export { SONGS };
