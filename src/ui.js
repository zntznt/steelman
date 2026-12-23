// Steelman UI. Positive-first, family-routed checklist.
// All reasoning lives in the (tested) engine; this file gathers a paste, a family choice, and a
// virtue checklist, then asks the engine to score. Adding a fallacy never touches this file.
//
// Layout: one structure. The pasted argument rests on a beam across the top, Steely (steely.js) stands
// under it, the reader's answers stack up as his footing, and the questions sit beside him.
//
// Flow: paste -> (cue scan suggests a family) -> pick a family -> confirm the argument's virtues
//       (yes / no / doesn't apply) -> tentative + teaching verdict.

import { loadData, scoreChecklist, suggestFamily, suggestBucket, suggestMoves, reachOf } from './engine.js';
import { mount as mountSteely } from './steely.js';

const app = document.getElementById('app');
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    // aria-*, role, and data-* aren't reflected DOM properties, so Object.assign would silently lose
    // them; route those through setAttribute. Everything else (className, textContent, onclick, ...) is
    // a real property and gets assigned directly.
    if (k === 'role' || k.startsWith('aria-') || k.startsWith('data-')) n.setAttribute(k, v);
    else if (k === 'style') n.style.cssText = v;   // a plain string of inline declarations
    else n[k] = v;
  }
  for (const c of kids) n.append(c);
  return n;
};

let DATA = null;       // loaded bank (incl. families, familyMeta, familyCues, tells)
let argument = '';     // the pasted argument, for reference + cue scan

// The step receipts: what the reader picked at each step, shown in the footing. Reset on restart.
let receipt = { family: '', move: '', checks: '', go: [] };   // go[i] is the screen that reopens step i
const resetReceipt = () => { receipt = { family: '', move: '', checks: '', go: [['pick']] }; };

// Every answer the reader has given about this argument, one set per family: qid -> 'has' | 'lacks' | 'na'.
// Going back never costs them their work, and no screen can forget what they said on another. `keptFor` is
// the argument they belong to.
let kept = {}, keptFor = null;
const answersFor = (familyId) => (kept[familyId] ??= {});
const qidsOf = (fids) => [...new Set(fids.flatMap((f) => (DATA.tells[f] || []).map((t) => t.qid)))];
const tally = (familyId, qids) => {
  const choice = answersFor(familyId), given = (kind) => qids.filter((q) => choice[q] === kind);
  return { affirmed: given('has'), denied: given('lacks'), answered: qids.some((q) => choice[q]) };
};

// ---------- where the reader is ----------
// Every screen is a name and plain arguments, so the browser's own history can hold it. Back, Forward and
// refresh then just work. Everything stays in this tab's history: nothing is sent, and nothing is in the URL.
const SCREENS = {
  start: renderStart, pick: renderFamilyPick, bucket: renderBucketFamilies, moves: renderMovePick,
  move: renderMoveConfirm, miss: renderMoveMiss, sure: renderMakeSure, checks: renderChecklist,
  verdict: renderVerdict, confirmed: renderConfirmed, notThat: renderNotThat, cleared: renderCleared,
};
const RESULTS = ['miss', 'verdict', 'confirmed', 'notThat', 'cleared'];
// Browsers refuse a save that is too big or one of too many (Safari allows 100 in 30 seconds). Losing the way
// back is better than losing the screen, so a refused save is let go.
const save = (how, state) => { try { history[how](state, ''); } catch (err) { console.warn('Could not save your place:', err); } };
function go(name, ...args) {
  clearTimeout(typing);
  save('pushState', { screen: name, args, argument, receipt, kept });
  SCREENS[name](...args);
}
// Keep this screen's entry up to date as the reader types or answers. Typing saves when it pauses.
let typing = 0;
const saveHere = (more) => save('replaceState', { ...history.state, kept, ...more });
function restore(s) {
  argument = s.argument;
  receipt = s.receipt;
  if (s.screen !== 'start') {
    // The newest answers win, except on a result, which must sit beside the answers it came from.
    if (s.argument !== keptFor) kept = s.kept;
    else kept = RESULTS.includes(s.screen) ? { ...kept, ...s.kept } : { ...s.kept, ...kept };
    keptFor = s.argument;
  }
  SCREENS[s.screen](...s.args);
}
addEventListener('popstate', (e) => { clearTimeout(typing); if (DATA && e.state?.screen) restore(e.state); });
const startFresh = () => { argument = ''; kept = {}; keptFor = null; go('start'); };

// ---------- bootstrap ----------
boot();

async function boot() {
  try {
    const [fallacies, questions, families] = await Promise.all([
      fetchJSON('data/fallacies.json'),
      fetchJSON('data/questions.json'),
      fetchJSON('data/families.json'),
    ]);
    DATA = loadData(fallacies, questions, null, families);
    if (DATA.warnings?.length) console.warn('validateBank warnings:', DATA.warnings);
    try {
      if (history.state?.screen) return restore(history.state);   // a refresh: pick up where they were
    } catch (err) { console.warn('Could not pick up where you were:', err); }   // saved by an older version
    argument = '';
    history.replaceState({ screen: 'start', args: [], argument, receipt, kept: {} }, '');
    renderStart();
  } catch (err) {
    renderLoadError(err);
  }
}

async function fetchJSON(path) {
  let res;
  try {
    res = await fetch(path, { cache: 'no-cache' });
  } catch (e) {
    // fetch() of local files fails under file://. That is the most common "blank page" cause.
    throw new Error(
      `Could not load ${path}. If you opened index.html directly from disk, ` +
      `serve the folder instead (e.g. "python3 -m http.server" then open http://localhost:8000). ` +
      `On GitHub Pages this works automatically.`
    );
  }
  if (!res.ok) throw new Error(`Could not load ${path} (HTTP ${res.status}).`);
  return res.json();
}

const familyName = (id) => DATA.familyMeta[id]?.name || id;
// ---------- the desk shell ----------
// The page is one structure. Their argument rests on a beam across the top. Steely stands under the beam
// and holds it. Everything the reader does happens beside him. `load` is what sits on the beam: the paste
// box on the start screen, the quote after that, so the words never leave the place they were pasted.
// On every screen swap focus moves to the heading, which tells a screen reader where it now is.
// `now` is the active step index (0..3) or null on the start screen.
// On the start screen the form on the beam is the main content, so `main` wraps the whole structure there.
const BEAM_MARK = { gap: 'gap', confirmed: 'gap', holds: 'sound' };   // never on an undecided result
function mountDesk(paneNodes, now, pose, load) {
  const pane = el(load ? 'div' : 'main', { className: 'pane' });
  for (const nd of paneNodes) if (nd) pane.append(nd);

  const brand = el('div', { className: 'brand' },
    el('div', { className: 'brand-mark', textContent: 'Steelman' }),
    el('div', { className: 'brand-tag', textContent: 'A fair reading' }));
  // Narrow screens hide the footing (CSS), so the step count and "Start over" move up here.
  if (now != null) brand.append(el('div', { className: 'brand-step', textContent: `step ${now + 1} / 4` }), startOver());

  const beam = el('div', { className: 'beam', 'aria-hidden': 'true' });
  const mark = BEAM_MARK[pose];
  if (mark) beam.append(el('div', { className: 'frame' }, el('span', { className: `beam-mark beam-mark--${mark}` })));

  const on = el('div', { className: 'load' });
  on.append(...(load || (argument ? [railArgument(argument)] : [])));
  const over = el(load ? 'div' : 'header', { className: 'overhead' }, el('div', { className: 'frame' }, brand, on), beam);
  const under = el('div', { className: 'under frame' },
    el('div', { className: 'stand' }, steelyNode(pose), footing(now)), pane);
  const desk = el(load ? 'main' : 'div', { className: 'desk' + (load ? ' desk--start' : '') }, over, under);
  app.replaceChildren(desk);
  shownAt = performance.now();
  sized.disconnect();
  sized.observe(over);
  scrollTo(0, 0);
  const heading = desk.querySelector('h1');
  if (heading) {
    if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }
}

// The second half of a double tap must not answer the next screen. Keyboard clicks have no detail.
let shownAt = 0;
app.addEventListener('click', (e) => { if (e.detail && performance.now() - shownAt < 400) { e.preventDefault(); e.stopPropagation(); } }, true);
// On a phone he grips the beam from in front of it until the page scrolls, then he passes behind.
addEventListener('scroll', () => document.documentElement.classList.toggle('scrolled', scrollY > 2), { passive: true });

// He stays under the beam while a long page scrolls, so the page needs to know how tall the overhead is.
const sized = new ResizeObserver(([e]) => document.documentElement.style.setProperty('--over', `${e.target.offsetHeight}px`));

const STEP_LABELS = ['Where to look', 'Which move', 'The checks', 'The verdict'];

// The footing: the reader's own answers, stacked under his feet as they are given. A finished step is a
// button that reopens it.
function footing(now) {
  const foot = el('nav', { className: 'footing', 'aria-label': 'Your progress' });
  const values = [receipt.family, receipt.move, receipt.checks, ''];
  STEP_LABELS.forEach((label, i) => {
    const value = now == null ? '' : values[i], isNow = i === now;
    const to = !!value && i < now && receipt.go[i];
    const row = el(to ? 'button' : 'div', { className: 'course' + (isNow ? ' is-now' : to ? ' is-done' : ' is-future') },
      el('span', { className: 'course-num', textContent: to ? '✓' : i + 1, 'aria-hidden': 'true' }),
      el('span', { className: 'course-label', textContent: label }),
      el('span', { className: 'course-value', textContent: isNow ? 'now' : value || '' }));
    if (isNow) row.setAttribute('aria-current', 'step');
    if (to) {
      row.type = 'button';
      row.setAttribute('aria-label', `${label}: ${value}. Change this`);
      row.onclick = () => go(...to);
    }
    foot.append(row);
  });
  if (now != null) foot.append(startOver());
  return foot;
}
const startOver = () => el('button', { className: 'link restart', type: 'button', textContent: '↺ Start over',
  'aria-label': 'Start over', onclick: startFresh });

// Decorative: the copy already says everything he does.
function steelyNode(pose) {
  const host = el('div', { className: 'steely', 'aria-hidden': 'true' });
  mountSteely(host, pose);
  return host;
}

// The argument as an italic Fraunces quote. A long paste must not push the choices off the screen, so
// clamp it to two lines and offer a "Show full argument" toggle. Unfolded, it scrolls inside itself (CSS)
// so it always opens where the reader is. Long unbroken tokens (URLs) wrap rather than overflow sideways.
function railArgument(text) {
  const wrap = el('div', { className: 'rail-quote-wrap' });
  const quote = el('blockquote', { className: 'rail-quote clamped', textContent: `“${text}”` });
  const note = el('div', { className: 'rail-note' }, el('span', { textContent: 'Exactly as you pasted it.' }));
  wrap.append(quote, note);
  requestAnimationFrame(() => {
    if (quote.scrollHeight - quote.clientHeight <= 4) {
      quote.classList.remove('clamped');   // short paste: no clamp, no toggle
      return;
    }
    const btn = el('button', { className: 'rail-expand link', type: 'button',
      textContent: 'Show full argument' });
    btn.setAttribute('aria-expanded', 'false');
    btn.onclick = () => {
      const open = quote.classList.toggle('open');
      btn.setAttribute('aria-expanded', String(open));
      btn.textContent = open ? 'Show less' : 'Show full argument';
      quote.scrollTop = 0;
      if (open) quote.tabIndex = 0; else quote.removeAttribute('tabindex');   // so arrow keys can scroll it
    };
    note.append(btn);
  });
  return wrap;
}

// ---------- right-pane building blocks ----------
// Every screen opens the same way: a mono uppercase kicker, a Fraunces h1, then a muted intro line.
function paneHead(kicker, title, muted, opts = {}) {
  const nodes = [el('p', { className: 'kicker', textContent: kicker })];
  const h1 = el('h1', { className: 'pane-title' + (opts.big ? ' pane-title--big' : ''), textContent: title });
  if (opts.titleClass) h1.classList.add(opts.titleClass);
  nodes.push(h1);
  if (muted) nodes.push(el('p', { className: 'pane-intro', textContent: muted }));
  return nodes;
}

// A ruled list row (family pick, bucket families, move pick). `num`/`numColor`/`badge`/`fine` shape
// the leading numeral and the "· suggested" / "it's fine" treatments. The whole row is the button.
function pickRow({ num, kind, title, sub, badge, onPick }) {
  const numSpan = el('span', { className: 'pick-num', textContent: num, 'aria-hidden': 'true' });
  const titleSpan = el('span', { className: 'pick-title', textContent: title });
  if (badge) titleSpan.append(el('span', { className: 'pick-badge', textContent: ' ' + badge }));
  const row = el('button', { className: 'pick-row' + (kind ? ' pick-row--' + kind : ''), type: 'button' },
    numSpan, titleSpan, el('span', { className: 'pick-sub', textContent: sub }),
  );
  row.onclick = onPick;
  return row;
}

function pickList(rows) {
  const list = el('div', { className: 'picker' });
  for (const r of rows) list.append(r);
  return list;
}

// A right-aligned or between footer for the pane. `back` is an underlined link, `note` a faint hint,
// `primary` the ink call-to-action.
function paneFoot({ back, note, primary }) {
  const foot = el('div', { className: 'pane-foot' });
  if (back) {
    foot.append(el('button', { className: 'link link-back', type: 'button', textContent: back.label,
      'aria-label': back.label.replace(/^[^A-Za-z]+/, ''), onclick: back.onClick }));
  }
  if (note) foot.append(el('span', { className: 'pane-note', textContent: note }));
  if (primary) {
    foot.append(el('button', { className: 'btn btn-primary', type: 'button', textContent: primary.label,
      'aria-label': primary.label.replace(/\s*→$/, ''), onclick: primary.onClick }));
  }
  return foot;
}

// ---------- 1. paste ----------
function renderStart() {
  resetReceipt();
  const ta = el('textarea', { id: 'arg', className: 'paste', placeholder: 'Paste what they said here…',
    'aria-label': 'What they said', value: argument });
  const begin = el('button', { className: 'btn btn-primary', type: 'button', textContent: 'Check it →',
    'aria-label': 'Check it' });

  // One of these has a weak spot and one holds up. We never say which, so trying an example does not
  // teach anyone to expect a fault.
  const EXAMPLES = ['We can’t trust her plan. She failed a class in college.',
    'The store closes at nine and it’s a 20 minute drive. It’s 8:50 now, so we won’t make it.'];
  const example = el('div', { className: 'example' },
    el('span', { className: 'example-label', textContent: 'For example, someone says' }));
  for (const text of EXAMPLES) {
    example.append(el('p', { className: 'example-quote', textContent: `“${text}” ` },
      el('button', { className: 'link example-use', type: 'button', textContent: 'Try this one', 'aria-label': `Try this one: ${text}`,
        onclick: () => {
          ta.value = text;
          ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
          begin.focus({ preventScroll: true });
          ta.scrollIntoView({ block: 'nearest' });
        } })));
  }
  // An example must never replace the reader's own words.
  ta.addEventListener('input', () => {
    const own = !!ta.value.trim() && !EXAMPLES.includes(ta.value);
    for (const b of example.querySelectorAll('.example-use')) b.hidden = own;
  });

  const err = el('p', { id: 'arg-err', className: 'error', role: 'alert', hidden: true,
    textContent: 'Paste what someone said first, then check it.' });

  const load = [
    el('h1', { className: 'pane-title pane-title--hero', textContent: 'Does this point actually hold up?' }),
    el('div', { className: 'paste-row' }, ta, begin),
    err,
  ];
  const nodes = [
    el('p', { className: 'pane-intro pane-intro--wide', textContent:
      'Paste something another person said or wrote, the kind of thing you’re not sure about. You’ll ' +
      'answer a few plain questions about how it’s argued. We start by assuming it’s fair, and only ' +
      'point out a weak spot if your answers show one. What you paste stays in your browser.' }),
    el('p', { className: 'pane-gloss', textContent:
      'That kind of weak spot is what people call a “fallacy.” To “steelman” is to ' +
      'read someone’s point at its strongest before you judge it.' }),
    example,
  ];
  mountDesk(nodes, null, 'input', load);
  ta.focus({ preventScroll: true });

  const clearErr = () => {
    err.hidden = true;
    ta.removeAttribute('aria-invalid');
    ta.removeAttribute('aria-describedby');
    ta.classList.remove('is-invalid');
  };
  ta.addEventListener('input', () => { clearErr(); clearTimeout(typing); typing = setTimeout(() => saveHere({ argument: ta.value }), 400); });

  begin.onclick = () => {
    argument = ta.value.trim();
    if (!argument) {
      err.hidden = false;
      ta.setAttribute('aria-invalid', 'true');
      ta.setAttribute('aria-describedby', 'arg-err');
      ta.classList.add('is-invalid');
      ta.focus({ preventScroll: true });
      return;
    }
    saveHere({ argument });
    if (argument !== keptFor) { kept = {}; keptFor = argument; }   // same words, same answers
    go('pick');
  };
}

// ---------- 2. pick a bucket (2-level: bucket -> family). Cue scan suggests, never decides. ----------
function renderFamilyPick() {
  resetReceipt();
  const famSuggestion = suggestFamily(DATA, argument).top;       // strongest single family (fast path)
  const bucketSuggestion = suggestBucket(DATA, argument).top;    // likely bucket
  const order = (DATA.buckets || []).map((b) => b.id);
  const buckets = bucketSuggestion
    ? [bucketSuggestion, ...order.filter((b) => b !== bucketSuggestion)]
    : order;

  const rows = [];
  let n = 0;

  // Fast path: if the scan strongly points at ONE family, offer it directly at the top.
  if (famSuggestion) {
    const meta = DATA.familyMeta[famSuggestion];
    rows.push(pickRow({ num: String(++n), kind: 'suggested', title: meta.name, sub: meta.prompt,
      badge: '· suggested', onPick: () => go('checks', famSuggestion) }));
  }

  // The buckets (each opens its families). Only highlight the suggested bucket when there's no
  // fast-path family shown above. Otherwise the highlight would point at two things at once.
  const bm = Object.fromEntries((DATA.buckets || []).map((b) => [b.id, b]));
  for (const bucket of buckets) {
    const meta = bm[bucket];
    if (!meta) continue;
    const highlight = !famSuggestion && bucket === bucketSuggestion;
    rows.push(pickRow({ num: String(++n), kind: highlight ? 'suggested' : '', title: meta.name,
      sub: meta.prompt || '', badge: highlight ? '· suggested' : '',
      onPick: () => {
        const fams = DATA.bucketFamilies[bucket] || [];
        if (fams.length === 1) return go('checks', fams[0]);
        go('bucket', bucket);
      } }));
  }

  // The goodwill escape hatch.
  rows.push(pickRow({ num: '✓', kind: 'fine', title: 'Nothing. It looks fine to me',
    sub: 'Maybe it really is fine. That happens a lot.',
    onPick: () => result({ familyId: 'none' }) }));

  const nodes = [
    ...paneHead('Where to look', 'What feels wrong about it, if anything?',
      bucketSuggestion
        ? 'Here’s a place to start, but trust your own read. Pick the closest one, then we’ll narrow it.'
        : 'Pick the closest one, then we’ll narrow it. (If it seems fine, you can say that too.)'),
    pickList(rows),
    paneFoot({ note: 'We start by trusting the argument, then look for any real problem.' }),
  ];
  mountDesk(nodes, 0, 'family');
}

// ---------- 2b. pick a family within the chosen bucket ----------
function renderBucketFamilies(bucket) {
  resetReceipt();
  const bm = Object.fromEntries((DATA.buckets || []).map((b) => [b.id, b]));
  const famSuggestion = suggestFamily(DATA, argument).top;
  const fams = (DATA.bucketFamilies[bucket] || []);
  const ordered = famSuggestion && fams.includes(famSuggestion)
    ? [famSuggestion, ...fams.filter((f) => f !== famSuggestion)]
    : fams;

  const rows = ordered.map((fam, i) => {
    const meta = DATA.familyMeta[fam];
    const hl = fam === famSuggestion;
    return pickRow({ num: String(i + 1), kind: hl ? 'suggested' : '', title: meta.name, sub: meta.prompt,
      badge: hl ? '· suggested' : '', onPick: () => go('checks', fam) });
  });

  const nodes = [
    ...paneHead(bm[bucket]?.name || 'Narrow it down', 'Which fits best?', 'Pick the closest one.'),
    pickList(rows),
    paneFoot({ back: { label: '← Pick a different focus', onClick: () => go('pick') },
      note: 'We still start by trusting the argument.' }),
  ];
  mountDesk(nodes, 0, 'family');
}

// Lightweight relevance between a checklist row and the user's pasted argument, used ONLY to break
// ties between equal-weight rows so the most on-topic one leads. Not the engine, not routing: just
// "does this row's concern echo what the user typed." Returns a score; 0 with no argument.
const STOP = new Set(('a an and are as at be by does do for from has have how in is it its not of on or '
  + 'rather than that the their them they this to was what when where which who whom why with you your '
  + 'argument claim point reason really just only made make says said say').split(' '));
const CONCEPTS = [
  { arg: ['everyone', 'everybody', 'all', 'most', 'people', 'popular', 'crowd', 'majority', 'trend', 'trending'],
    row: ['many', 'people', 'believe', 'agree', 'popular', 'crowd'] },
  { arg: ['expert', 'doctor', 'scientist', 'professor', 'famous', 'celebrity', 'official', 'authority'],
    row: ['name', 'backed', 'expert', 'authority'] },
  { arg: ['always', 'tradition', 'traditional', 'ancestors', 'generations'],
    row: ['old', 'traditional', 'lasting', 'long'] },
  { arg: ['new', 'newest', 'latest', 'modern', 'cutting'],
    row: ['new', 'latest', 'newer'] },
];
function relevanceToArgument(rowText) {
  if (!argument) return 0;
  const words = (s) => new Set((String(s).toLowerCase().match(/[a-z]+/g) || []).filter((w) => w.length > 3 && !STOP.has(w)));
  const argWords = words(argument);
  if (!argWords.size) return 0;
  const rowWords = words(rowText);
  let score = 0;
  for (const w of rowWords) if (argWords.has(w)) score++;
  for (const c of CONCEPTS) {
    const argHas = c.arg.some((w) => argWords.has(w));
    const rowHas = c.row.some((w) => rowWords.has(w));
    if (argHas && rowHas) score += 2;
  }
  return score;
}

// ---------- 3a. the "which move is it?" pick ----------
// Surfaces the 2-3 most likely sibling fallacies from the pasted argument (suggestMoves), each as a
// plain label + an everyday example, with a "something else" that reveals the rest. Picking a move
// leads to a short confirm.
function renderMovePick(familyId) {
  receipt.family = familyName(familyId);
  receipt.move = '';
  receipt.checks = '';
  receipt.go = [['pick'], ['moves', familyId]];
  const fids = DATA.families[familyId];
  const { surfaced, allZero } = suggestMoves(DATA, familyId, argument);
  // When NOTHING in the argument matched a move (allZero), show ALL moves at once with honest "nothing
  // jumped out" framing and DON'T single one out. Only when a real cue matched do we surface the few
  // likely moves and fold the rest behind "something else". Engine-mandated behavior, kept as-is.
  const showAll = allZero;
  const shown = showAll ? fids : surfaced;
  const shownSet = new Set(shown);
  const others = showAll ? [] : fids.filter((f) => !shownSet.has(f));

  const mkMove = (fid, i) => {
    const f = DATA.fallacies[fid];
    return pickRow({ num: String(i + 1), title: f.pick_label, sub: f.pick_example,
      onPick: () => go('move', familyId, fid) });
  };

  const list = el('div', { className: 'picker' });
  shown.forEach((fid, i) => list.append(mkMove(fid, i)));

  const nodes = [
    ...paneHead(familyName(familyId), 'Which of these is it doing?',
      allZero
        ? 'Nothing jumped out from your wording, so here are all of them. Pick the one that fits, or go back if none do.'
        : 'Here are the closest matches. Pick the one that fits, or open “something else” to see the rest.'),
    list,
  ];

  if (others.length) {
    const moreList = el('div', { className: 'picker picker--more', hidden: true });
    others.forEach((fid, i) => moreList.append(mkMove(fid, shown.length + i)));
    const toggle = el('button', { className: 'link link-toggle', type: 'button',
      textContent: `Something else (${others.length} more)` });
    toggle.setAttribute('aria-expanded', 'false');
    toggle.onclick = () => {
      const open = moreList.hidden;
      moreList.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      toggle.textContent = open ? '− Show fewer' : `Something else (${others.length} more)`;
    };
    nodes.push(toggle, moreList);
  }

  nodes.push(paneFoot({ back: { label: '← Pick a different focus', onClick: () => go('pick') },
    note: 'We still start by trusting the argument.' }));
  mountDesk(nodes, 1, 'family');
}

// ---------- the tri-state segmented control (shared by all checks screens) ----------
// Replaces the old emoji chips with a text-only segmented control: one wrapper, three buttons.
// Clicking a selected option deselects it (tri-state toggle). Keeps the aria-pressed + full aria-label.
// Every question asks about something fair, so "no" is the one that finds a problem. Readers kept getting
// that backwards, so each answer says what it means. It describes the argument and never keeps score, so
// nobody picks an answer for the result it gives.
function checkCard(row, choice, onChange) {
  const mkBtn = (kind, label, effect, cls) => {
    const b = el('button', { className: `seg-btn ${cls}`, type: 'button' }, label,
      el('span', { className: 'seg-effect', textContent: effect }));
    b.setAttribute('aria-label', `${label}, ${effect}: ${row.text}`);
    b.setAttribute('aria-pressed', 'false');
    b.onclick = () => { choice[row.qid] = choice[row.qid] === kind ? undefined : kind; refresh(); saveHere(); onChange?.(); };
    return b;
  };
  const yes = mkBtn('has', 'Yes', 'it’s fair here', 'seg-yes');
  const no = mkBtn('lacks', 'No', 'it falls short', 'seg-no');
  const na = mkBtn('na', 'Doesn’t apply', 'skip this one', 'seg-na');
  function refresh() {
    for (const [b, k] of [[yes, 'has'], [no, 'lacks'], [na, 'na']]) {
      const on = choice[row.qid] === k;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
  }
  refresh();   // reflect any carried-forward choice
  return el('div', { className: 'check-card' },
    el('span', { className: 'check-q', textContent: row.text }),
    el('span', { className: 'seg' }, yes, no, na),
  );
}

// The foot of every checks screen. With nothing answered there is nothing to say, so it asks for an answer
// instead of handing out a verdict nobody earned. `clear` hides that request once they answer.
function checksFoot(familyId, qids, back, onResult) {
  const err = el('p', { className: 'error', role: 'alert', hidden: true,
    textContent: 'Answer at least one first. If a question has nothing to do with this argument, choose “Doesn’t apply.”' });
  const foot = paneFoot({ back, primary: { label: 'See the result →', onClick: () => {
    const t = tally(familyId, qids);
    if (t.answered) return onResult(t);
    err.hidden = false;
    app.querySelector('.seg-btn').focus();
  } } });
  return { nodes: [err, foot], clear: () => { err.hidden = true; } };
}
const HOW_TO_ANSWER = 'Answer what you see. If a question has nothing to do with this argument, choose “Doesn’t apply.”';

// ---------- 3b. the short confirm for one picked move ----------
function renderMoveConfirm(familyId, fid) {
  const f = DATA.fallacies[fid];
  receipt.move = f.pick_label;
  receipt.checks = '';
  receipt.go = [['pick'], ['moves', familyId], ['move', familyId, fid]];
  const tells = DATA.tells[fid] || [];
  const choice = answersFor(familyId);

  const foot = checksFoot(familyId, qidsOf([fid]), { label: '← Other moves', onClick: () => go('moves', familyId) }, (t) => {
    // Safety net: if they denied nothing, this move probably isn't what's happening. The other moves are
    // still unchecked, so say so before calling the whole argument fine.
    if (t.denied.length === 0) return go('miss', familyId, fid, t);
    result({ familyId, ...t });
  });
  const list = el('div', { className: 'checks' });
  for (const t of tells) list.append(checkCard({ qid: t.qid, text: t.text }, choice, foot.clear));

  mountDesk([
    ...paneHead(f.pick_label, `${tells.length === 2 ? 'Two' : 'Three'} quick checks on that.`,
      'Each one asks about something a fair argument does. ' + HOW_TO_ANSWER),
    list, ...foot.nodes,
  ], 2, 'checklist');
}

// Shown when the user picked a move but didn't mark a "no" on any of its checks: the move probably
// isn't what the argument is doing. Offer the other moves, or let them call it fine on what they checked.
function renderMoveMiss(familyId, fid, t) {
  const f = DATA.fallacies[fid], passed = t.affirmed.length === qidsOf([fid]).length;
  receipt.checks = `${t.affirmed.length} yes · 0 no`;
  const g = el('div', { className: 'action-row' });
  // Same weight for both, so the page never leans toward finding a fault.
  g.append(
    el('button', { className: 'btn btn-secondary', type: 'button', textContent: 'See the other moves',
      onclick: () => go('moves', familyId) }),
    el('button', { className: 'btn btn-secondary', type: 'button', textContent: 'It looks fine to me',
      onclick: () => result(t.affirmed.length ? { familyId, ...t } : { familyId: 'none' }) }));
  mountDesk([
    ...paneHead('Not that one', passed ? 'It passes those checks.' : 'That might not be the move.', ''),
    el('p', { className: 'pane-body', textContent: (passed
      ? `You answered “yes” to every check for “${f.pick_label}”, so that isn’t what’s going on here. `
      : `You didn’t answer “no” to any check for “${f.pick_label}”, so it may not be what’s going on here. `) +
      'Want to look at the other moves, or does it look fine to you?' }),
    g, changeRow(),
  ], 2, 'easy');
}

// "Make sure": from an undecided result, the user zooms in on ONE close candidate to settle it. It shows
// the answers they already gave. If its own checks name it, that settles it. If not, the result is worked
// out from everything they said about the family, so a "no" given elsewhere still counts. `from` is where
// they came from: its receipt and its screen.
function renderMakeSure(familyId, fid, from) {
  const f = DATA.fallacies[fid], all = qidsOf(DATA.families[familyId]);
  const choice = answersFor(familyId);
  receipt = { ...from.receipt, move: f.pick_label || f.name,
    go: [['pick'], ['checks', familyId], ['sure', familyId, fid, from]] };

  const back = () => { receipt = from.receipt; go(...from.screen); };
  const foot = checksFoot(familyId, qidsOf([fid]), { label: '← Back', onClick: back }, (own) => {
    const whole = tally(familyId, all);
    const alone = scoreChecklist(DATA, { familyId, ...own });
    result({ familyId, ...whole }, alone.kind === 'accuse' && alone.fallacy === fid ? { kind: 'accuse', fallacy: fid } : {});
  });
  const list = el('div', { className: 'checks' });
  for (const t of DATA.tells[fid] || []) list.append(checkCard({ qid: t.qid, text: t.text }, choice, foot.clear));

  mountDesk([
    ...paneHead('A closer look', `Is it ${f.name}?`,
      'A few checks on just this one, with the answers you already gave. Change any that don’t look right.'),
    list, ...foot.nodes,
  ], 2, 'checklist');
}

// ---------- 3. the positive-first virtue checklist (classic path) ----------
function renderChecklist(familyId) {
  // Deeper-branch redesign (deflection only, for now): families with authored move content use the
  // "which move is it?" pick instead of a wall of virtue rows. Families without it fall through here.
  const hasMoveContent = (DATA.families[familyId] || []).every((fid) => DATA.fallacies[fid]?.pick_label);
  if (hasMoveContent) return renderMovePick(familyId);

  receipt.family = familyName(familyId);
  receipt.move = 'not needed';
  receipt.checks = '';
  receipt.go = [['pick'], null, ['checks', familyId]];

  // Collect every tell for the family's fallacies, de-duplicated by question id. Carry each tell's
  // diagnostic weight so we can lead with the most telling questions.
  const qById = Object.fromEntries((DATA.questions || []).map((q) => [q.id, q]));
  const seen = new Set();
  const rows = [];
  for (const fid of DATA.families[familyId]) {
    for (const t of (DATA.tells[fid] || [])) {
      if (seen.has(t.qid)) continue;
      seen.add(t.qid);
      const q = qById[t.qid];
      const w = q ? Math.max(...DATA.families[familyId].map((f) => (q.lr[f] && q.lr[f].yes) || 0)) : 0;
      rows.push({ qid: t.qid, text: t.text, w, rel: relevanceToArgument(t.text) });
    }
  }
  // Sort by diagnostic weight, breaking ties toward the row that best echoes the argument. This only
  // reorders ties, so it never changes which fallacy scores or the verdict.
  rows.sort((a, b) => (b.w - a.w) || (b.rel - a.rel));

  const LEAD = 4;
  const willFold = rows.length > 6;       // <=6 isn't a wall; show all
  const choice = answersFor(familyId);
  const foot = checksFoot(familyId, rows.map((r) => r.qid), { label: '← Pick a different focus', onClick: () => go('pick') },
    (t) => result({ familyId, ...t }));

  const lead = willFold ? rows.slice(0, LEAD) : rows;
  const folded = willFold ? rows.slice(LEAD) : [];

  const list = el('div', { className: 'checks' });
  for (const r of lead) list.append(checkCard(r, choice, foot.clear));

  const nodes = [
    ...paneHead(familyName(familyId), 'Here’s what a fair argument would do. Does this one?',
      HOW_TO_ANSWER + ' Many won’t apply, and that’s fine.'),
    list,
  ];

  if (folded.length) {
    const more = el('div', { className: 'checks checks--more', hidden: true });
    for (const r of folded) more.append(checkCard(r, choice, foot.clear));
    const label = () => `+ Show ${folded.length} more check${folded.length > 1 ? 's' : ''}`;
    const toggle = el('button', { className: 'link link-toggle', type: 'button', textContent: label() });
    toggle.setAttribute('aria-expanded', 'false');
    toggle.onclick = () => {
      const open = more.hidden;
      more.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      toggle.textContent = open ? '− Show fewer' : label();
    };
    nodes.push(toggle, more);
    if (folded.some((r) => choice[r.qid])) toggle.click();   // coming back: show the answers already given
  }

  nodes.push(...foot.nodes);
  mountDesk(nodes, 2, 'checklist');
}

// ---------- 4. verdicts (tentative + teaching) ----------
// `marked` carries the user's own ticks ({affirmed, denied} qid lists) so a verdict can cite them as
// its premises: the user supplies the observations, the app performs the one step they can't do
// alone, composing those observations into a named pattern from the catalog.
// Score the answers and show the verdict. The engine's session object stays behind: history holds plain data.
function result({ familyId, affirmed = [], denied = [] }, settled = {}) {
  const { state, ...scored } = scoreChecklist(DATA, { familyId, affirmed, denied });
  go('verdict', { ...scored, ...settled }, familyId === 'none' ? null : familyId, { affirmed, denied });
}
function renderVerdict(result, familyId, marked = {}) {
  const yes = marked.affirmed?.length || 0, no = marked.denied?.length || 0;
  if (familyId) receipt.checks = yes + no ? `${yes} yes · ${no} no` : 'none applied';
  // The "seems fine" skim path never picks a family; label its first receipt so the trail still reads.
  else { resetReceipt(); receipt.family = 'Looks fine'; }
  switch (result.kind) {
    case 'accuse': return renderAccuse(result, marked, familyId);
    case 'inconclusive_lean': return renderInconclusive(result, marked, familyId);
    case 'valid_earned': return renderValid('earned', marked, result, familyId);
    case 'cynic_valid':
    default: return renderValid(no ? 'short' : yes ? 'checked' : 'skimmed', marked, result, familyId);
  }
}

// The text of a tell by qid, from any fallacy that owns it (first match). Used to echo the user's own
// ticks back on the lean/earned screens where any owner's wording says the same thing.
function anyTellText(qid) {
  for (const ts of Object.values(DATA.tells)) {
    const t = ts.find((x) => x.qid === qid);
    if (t) return t.text;
  }
  return null;
}

// The line scale (replaces the old fill bars). The engine names a fallacy by a RATIO threshold, not
// by "biggest raw belief", so we plot the ONE thing that decides the verdict: how far the leading
// suspicion reached toward the naming line. A gilt tick sits at the fixed line; a dot shows the reach.
const WEIGH_LINE = 66;   // percent of the track where the gilt "name a weak spot" threshold sits
// A lean has two honest reasons: nothing crossed the line, or something did and a second one is too close
// behind to say which. The copy has to give the right one.
const crossedButTied = (result) => result.kind === 'inconclusive_lean' && reachOf(result.beliefs, result.leanFallacy) >= 1;

// The candidates that actually moved on a lean (the split): reach well above the flat baseline. Used
// both for the split scale and the "make sure" buttons, so they always agree. Empty for non-leans.
function weighSplitCandidates(result, familyId) {
  const P = result?.beliefs;
  if (result?.kind !== 'inconclusive_lean' || !P || !DATA.families[familyId]) return [];
  return DATA.families[familyId]
    .map((f) => [f, reachOf(P, f)])
    .filter(([, r]) => r >= 0.25)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([f]) => f);
}

// One scale row: name, a track with the gilt line and a reach dot, an end label. `tone` is one of
// 'named' (rust, crossed), 'held' (green), 'partway' (neutral).
function scaleRow(fid, reach, endLabel, tone, unnamed = 'Nothing here') {
  const dotLeft = Math.max(2, Math.min(97, reach * WEIGH_LINE));
  const track = el('span', { className: 'scale-track' },
    el('span', { className: 'scale-line' }),
    el('span', { className: 'scale-tick' }),
    el('span', { className: 'scale-dot', style: `left:${dotLeft.toFixed(1)}%` }),
  );
  return el('div', { className: 'scale-row scale-' + tone },
    el('span', { className: 'scale-name', textContent: fid ? DATA.fallacies[fid].name : unnamed }),
    track,
    el('span', { className: 'scale-end', textContent: endLabel }),
  );
}

function scaleBlock(result, familyId, saidNo = false) {
  const P = result.beliefs;
  if (!P || !familyId || !DATA.families[familyId]) return null;
  const fids = DATA.families[familyId];
  const ranked = fids.map((f) => [f, reachOf(P, f)]).sort((a, b) => b[1] - a[1]);
  const named = result.kind === 'accuse';
  // Lead with the one that was named, even if a sibling the reader set aside reached further.
  const [leadId, leadReach] = (named && ranked.find(([f]) => f === result.fallacy)) || ranked[0] || [null, 0];
  if (!leadId) return null;

  const wrap = el('div', { className: 'scale' });
  const ends = el('div', { className: 'scale-ends' },
    el('span', { className: 'scale-ends-mid' },
      el('span', { textContent: 'held up' }),
      el('span', { textContent: 'weak spot' }),
    ),
  );

  if (result.kind === 'inconclusive_lean') {
    const ids = weighSplitCandidates(result, familyId);
    const show = (ids.length ? ids : [leadId]).map((f) => [f, reachOf(P, f)]);
    wrap.append(el('p', { className: 'scale-lead', textContent: 'How the suspicion split:' }));
    for (const [fid, r] of show) wrap.append(scaleRow(fid, r, r >= 1 ? 'crossed' : 'partway', 'partway'));
    wrap.append(ends);
    wrap.append(el('p', { className: 'scale-note', textContent:
      crossedButTied(result)
        ? 'We only name a weak spot when one clearly stands out. These are too close to call, so we name none of them.'
        : show.length > 1
        ? 'Each came partway. None crossed the line, and the concern is split between them, so we name none of them.'
        : 'It came partway but stayed short of the line, so nothing was named.' }));
    return wrap;
  }

  const nameLead = named || leadReach >= 0.5;   // don't spotlight a barely-moved sibling on a holds-up
  wrap.append(el('p', { className: 'scale-lead', textContent:
    named ? 'How far it crossed the line:' : 'How close it came to a weak spot:' }));
  // Something they marked moved the dot, so it can't be labelled "nothing here, held up".
  if (saidNo && !named) wrap.append(scaleRow(null, leadReach, 'partway', 'partway', 'What you marked'));
  else wrap.append(scaleRow(nameLead ? leadId : null, leadReach, named ? 'named' : 'held up', named ? 'named' : 'held'));
  wrap.append(ends);

  const others = ranked.length - 1;
  let note = named ? 'It crossed the line, so we named a weak spot.'
                   : 'It stayed short of the line, so nothing was named.';
  const alsoCrossed = ranked.filter(([f, reach]) => f !== leadId && reach >= 1).length;
  if (alsoCrossed) {
    note += ` ${alsoCrossed === 1 ? 'One other possibility' : alsoCrossed + ' other possibilities'} in this group crossed it too. Each was weighed on its own.`;
  } else if (nameLead && others > 0) {
    note += ` The other ${others === 1 ? 'possibility' : others + ' possibilities'} in this group stayed short of it. Each was weighed on its own.`;
  } else if (!nameLead) {
    note += ` All ${ranked.length} possibilities in this group were weighed on their own. None crossed it.`;
  }
  wrap.append(el('p', { className: 'scale-note', textContent: note }));
  return wrap;
}

// The premises block: each cited tell echoed with the user's own call attached. `call` is 'no' for a
// denied virtue, 'yes' for an affirmed one.
function premiseBlock(lead, texts, call) {
  const block = el('div', { className: 'premises' },
    el('p', { className: 'premises-lead', textContent: lead }));
  for (const t of texts) {
    block.append(el('p', { className: 'premise' },
      el('span', { className: 'premise-q', textContent: `“${t}” ` }),
      el('span', { className: 'premise-call premise-call--' + call, textContent: `your call: ${call}` })));
  }
  return block;
}

function renderAccuse(result, marked = {}, familyId = null) {
  const f = DATA.fallacies[result.fallacy];
  // The premises of this accusation are the accused fallacy's OWN tells the user marked absent.
  const deniedSet = new Set(marked.denied || []);
  const cited = (DATA.tells[result.fallacy] || []).filter((t) => deniedSet.has(t.qid));

  const nodes = [
    ...paneHead('One thing to check', `There may be a weak spot here. It looks like ${f.name}.`, '',
      { big: true, titleClass: 'title-accuse' }),
  ];
  const scale = scaleBlock(result, familyId);
  if (scale) nodes.push(scale);
  if (cited.length) {
    nodes.push(premiseBlock('This comes from your own answers, put together:', cited.map((t) => t.text), 'no'));
    nodes.push(el('p', { className: 'pane-body', textContent:
      'Each of those is an honest observation. Together, they form a pattern with a name.' }));
  } else {
    nodes.push(el('p', { className: 'pane-body', textContent:
      'That’s just what we noticed. You’re the judge.' }));
  }
  // Teach the word "fallacy" folded into a details, attached to the concrete example on screen.
  const teach = el('details', { className: 'teach' },
    el('summary', { className: 'teach-summary', textContent: `What “${f.name}” means` }),
    el('p', { className: 'teach-body' },
      document.createTextNode(f.teaching + ' '),
      el('span', { className: 'teach-aside', textContent:
        '(A weak spot like this is what people call a “fallacy.”)' }),
    ),
  );
  nodes.push(teach);
  nodes.push(el('p', { className: 'teach-check', textContent:
    `${f.confirm_check} You’re the judge of whether it fits.` }));

  const actions = el('div', { className: 'action-row' });
  // Same weight for both: agreeing with us must not look like the expected answer.
  const yes = el('button', { className: 'btn btn-secondary', type: 'button', textContent: 'Yes, that fits' });
  const no = el('button', { className: 'btn btn-secondary', type: 'button', textContent: 'No, that’s not it' });
  yes.onclick = () => go('confirmed', result.fallacy);
  no.onclick = () => go('notThat', result.fallacy, familyId, marked);
  actions.append(yes, no);
  nodes.push(actions, changeRow());

  mountDesk(nodes, 3, 'gap');
}

function renderConfirmed(fid) {
  const f = DATA.fallacies[fid];
  const nodes = [
    ...paneHead('You made the call', `It looks like ${f.name}.`, '',
      { big: true, titleClass: 'title-accuse' }),
    el('p', { className: 'pane-body', textContent:
      'You confirmed it. The argument depends on this instead of standing on its own. Naming it isn’t ' +
      'a way to “win,” though. The real point underneath might still be worth taking seriously ' +
      'once it’s made fairly. The fair next move is to ask for the stronger version.' }),
    el('p', { className: 'pane-body pane-body--muted', textContent:
      'Spotting the weak spot is the easy part. Building the strongest version of what’s left is the ' +
      'generous one, and the whole point here.' }),
    changeRow('done'),
  ];
  mountDesk(nodes, 3, 'confirmed');
}

function renderInconclusive(result, marked = {}, familyId = null) {
  const f = result.leanFallacy ? DATA.fallacies[result.leanFallacy] : null;
  const tied = crossedButTied(result);
  const lean = tied
    ? 'Your answers fit more than one weak spot, and no single one clearly stands out, so we won’t guess.'
    : f
    ? `There might be something here, maybe ${f.name}, but not enough to be sure.`
    : 'There might be something here, but not enough to be sure.';

  const nodes = [
    ...(tied
      ? paneHead('More than one possibility', 'There may be a weak spot here, but it’s too close to say which.', '', { big: true })
      : paneHead('It comes down to one thing', 'Almost. One check would settle it.', '', { big: true })),
  ];
  const no = noBlock(marked);
  if (no) nodes.push(no);
  nodes.push(el('p', { className: 'pane-body', textContent:
    lean + (tied ? ' You can settle it.' : ' It did not cross the line on its own, but you can settle it.') }));
  const scale = scaleBlock(result, familyId);
  if (scale) nodes.push(scale);

  const from = { receipt, screen: ['verdict', result, familyId, marked] };

  // Path 1, "take a closer look": zoom into one close candidate for a focused check.
  const closeIds = weighSplitCandidates(result, familyId);
  if (closeIds.length) {
    nodes.push(el('p', { className: 'action-lead', textContent:
      'Take a closer look at whichever felt closest:' }));
    const g = el('div', { className: 'action-row' });
    for (const fid of closeIds) {
      g.append(el('button', { className: 'btn btn-secondary', type: 'button',
        textContent: DATA.fallacies[fid].name,
        onclick: () => go('sure', familyId, fid, from) }));
    }
    nodes.push(g);
  }

  // Path 2, "just call it": the forced fork. The engine will not manufacture certainty, but the user
  // can and should decide. Never leaves them stranded.
  // On a tie we just said we won't guess, so we don't put one name in their mouth either: a closer look
  // names it.
  const forkId = result.leanFallacy || closeIds[0], fork = DATA.fallacies[forkId];
  if (fork) {
    nodes.push(el('p', { className: 'action-lead', textContent: tied
      ? 'Or, if none of them fits:' : 'Or make the call yourself, it is a fair one to make:' }));
    const g = el('div', { className: 'action-row' });
    if (!tied) g.append(el('button', { className: 'btn btn-secondary', type: 'button',
      textContent: `Yes, it leans on ${fork.name}`, onclick: () => go('confirmed', forkId) }));
    g.append(el('button', { className: 'btn btn-secondary', type: 'button',
      textContent: 'No, the point holds up', onclick: () => go('cleared', marked) }));
    nodes.push(g);
  }

  nodes.push(changeRow('open'));
  mountDesk(nodes, 3, 'unsure');
}

// mode: 'earned' (user affirmed virtues, denied none -> positively justified), 'checked' (inspected a
// family, denied nothing), 'short' (denied something, but not enough to name), 'skimmed' ("seems fine" -> not inspected, just stands). result + familyId
// drive the scale, shown only on the inspected paths (earned / checked), never on skimmed.
function renderValid(mode, marked = {}, result = null, familyId = null) {
  const COPY = {
    earned: {
      title: 'No weak spot here. It’s argued fairly.',
      green: true,
      body: 'You marked the things a fair argument does, and they checked out. This isn’t just ' +
        '“nothing wrong found.” The way it’s argued does its job.',
      muted: 'This isn’t a ruling that the other person is right. It only means the reasoning has no ' +
        'obvious hole. You can still disagree; the fair way is to answer the actual point.',
    },
    checked: {
      title: 'No clear weak spot in how it’s argued.',
      green: true,
      body: 'You looked closely at this kind of problem and gave it a fair chance. The reasoning held up. ' +
        'Nothing clearly wrong with how the point is made.',
      muted: 'You can still think they’re wrong; just take on the actual point rather than a weak spot.',
    },
    short: {
      title: 'Not enough here to name a weak spot.',
      body: 'Something fell short, and you caught it. It wasn’t enough on its own to call it a weak spot, so ' +
        'the argument gets the benefit of the doubt.',
      muted: 'It’s still fair to ask about what you marked. That’s often the most useful question to bring back.',
    },
    skimmed: {
      title: 'Nothing jumped out. The reasoning seems fine.',
      green: true,
      body: 'You read it fairly and didn’t spot a problem worth digging into. Nothing clearly wrong ' +
        'with how it’s argued.',
      muted: 'This doesn’t crown a winner; it just means no obvious hole turned up. If something still ' +
        'nags at you, pick the kind of problem it might be and check.',
    },
  };
  const c = COPY[mode] || COPY.checked;
  const nodes = [
    ...paneHead('About how it’s argued, not who’s right', c.title, '',
      { big: true, titleClass: c.green && 'title-valid' }),
    el('p', { className: 'pane-body', textContent: c.body }),
  ];
  if (mode === 'short') nodes.push(noBlock(marked));
  if (mode !== 'skimmed') {
    const scale = scaleBlock(result || {}, familyId, mode === 'short');
    if (scale) nodes.push(scale);
  }
  // Earned means the user vouched for specific virtues; show them their own case.
  if (mode === 'earned') {
    const vouched = (marked.affirmed || []).map(anyTellText).filter(Boolean).slice(0, 3);
    const more = (marked.affirmed || []).length - vouched.length;
    if (vouched.length) {
      nodes.push(premiseBlock(
        more > 0 ? `The case you built for it (and ${more} more):` : 'The case you built for it:',
        vouched, 'yes'));
    }
  }
  nodes.push(el('p', { className: 'pane-body pane-body--muted', textContent: c.muted }));
  nodes.push(changeRow('done'));
  mountDesk(nodes, 3, mode === 'earned' ? 'holds' : mode === 'short' ? 'unsure' : 'easy');
}

// The reader turned down the name we offered. That clears the name, not the argument, so nothing here says
// "it holds up" for them. What they marked still stands, and the next step is theirs.
function renderNotThat(fid, familyId, marked) {
  const f = DATA.fallacies[fid];
  const g = el('div', { className: 'action-row' });
  const moves = (DATA.families[familyId] || []).every((id) => DATA.fallacies[id]?.pick_label);
  for (const [label, ...to] of [
    [moves ? 'See the other moves' : 'Look at the checks again', 'checks', familyId],
    ['Look somewhere else', 'pick'],
    ['It looks fine to me', 'cleared', marked],
  ]) g.append(el('button', { className: 'btn btn-secondary', type: 'button', textContent: label, onclick: () => go(...to) }));
  mountDesk([
    ...paneHead('You made the call', 'Not that one, then.', '', { big: true }),
    el('p', { className: 'pane-body', textContent:
      `You looked at whether it was ${f.name} and decided it didn’t fit. We won’t reach for a second-best label.` }),
    noBlock(marked),
    el('p', { className: 'action-lead', textContent: 'Where to next?' }),
    g, changeRow('open'),
  ], 3, 'unsure');
}

// The reader weighed it and called it fine. Their call, said as theirs.
function renderCleared(marked) {
  mountDesk([
    ...paneHead('You made the call', 'Your call: the point holds up.', '', { big: true, titleClass: 'title-valid' }),
    el('p', { className: 'pane-body', textContent:
      'You looked at what might be wrong and decided it doesn’t sink the argument. That’s a fair way to read it.' }),
    noBlock(marked),
    el('p', { className: 'pane-body pane-body--muted', textContent:
      'You can still disagree with the conclusion. The fair way is to answer the actual point.' }),
    changeRow('done'),
  ], 3, 'easy');
}

// Every "no" the reader gave, echoed back, so no result can quietly drop one.
function noBlock(marked) {
  const said = (marked.denied || []).map(anyTellText).filter(Boolean);
  if (!said.length) return null;
  const shown = said.slice(0, 3);
  return premiseBlock(`You answered “no” to ${said.length === 1 ? 'one check' : said.length + ' checks'}` +
    `${said.length > shown.length ? `. Here are ${shown.length}` : ''}:`, shown, 'no');
}

// The foot of every result: back to the answers with nothing lost, and on to another argument. "Examine
// another" is only the loud button when this one is finished ('done').
function changeRow(another) {
  const checks = receipt.checks && receipt.go[2];
  const row = paneFoot({ back: { label: checks ? '← Change my answers' : '← Look again', onClick: () => go(...(checks || ['pick'])) } });
  if (another) row.append(el('button', { className: another === 'done' ? 'btn btn-primary' : 'link', type: 'button', textContent: 'Examine another →',
    'aria-label': 'Examine another', onclick: startFresh }));
  return row;
}

function renderLoadError(err) {
  const nodes = [
    ...paneHead('Couldn’t start', 'Steelman', ''),
    el('p', { className: 'error', textContent: err.message || String(err) }),
  ];
  mountDesk(nodes, null, 'oops');
}
