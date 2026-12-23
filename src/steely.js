// Steely: one posable steel beam, drawn as flat two-colour print. No dependencies.
//
// draw(pose) turns plain numbers into SVG. Every number rides its own spring, so he has weight:
// the beam flexes, the hands trail behind it, and everything settles.
// Local beam coordinates: u runs across, d runs up from the base.
const INK = '#211f1a', STEEL = '#b4b8b1', PAPER = '#fffdf8', RUST = '#8a3324';
export const W = 284, H = 218;

const REST = {
  tx: 0, bend: 0, top: 62, hips: 177,          // head offset, belly bow, head and base heights
  // Each arm: wrist x, wrist y, wrist bend away from the forearm, elbow x, elbow y, open hand.
  lx: 76, ly: 34, lr: 14, lex: 90, ley: 88, lo: 0,
  rx: 76, ry: 34, rr: 14, rex: 90, rey: 88, ro: 0,
  gx: 0, gy: 0, open: 1, happy: 0,             // gaze, eye height, crescent eyes
  bl: 0, br: 0, tilt: 0,                       // brow lift each side, inner ends up
  smile: 4, mw: 8, skew: 0, mo: 0,             // mouth depth, half width, one raised corner, open mouth
  sag: 0,                                      // how far the beam overhead dips under a load
  fl: 21, fr: 21,                              // foot spread
};
export const POSES = {
  input:     { ...REST, tx: 9, bend: -3, rx: 96, ry: 72, rr: 24, ro: 1, rex: 88, rey: 120, gx: 4, gy: -4,
               smile: 7, mw: 9.5, mo: 1, bl: 3, br: 3 },
  family:    { ...REST, tx: -13, bend: 4, rx: 27, ry: 142, rr: 52, rex: 112, rey: 180, gx: 5, gy: -1,
               bl: -1, br: 7, smile: 1.5, mw: 6.5, skew: 2 },
  checklist: { ...REST, gx: 4, gy: 2, bl: 1, br: 1 },
  gap:       { ...REST, tx: 12, bend: -3, rx: 89, ry: 78, rr: 20, ro: 1, rex: 82, rey: 126, gx: 5, gy: -4,
               bl: 2, br: 2, tilt: 5, smile: 1.2, mw: 6, skew: -1 },
  confirmed: { ...REST, tx: 3, bend: -1, gx: 3, gy: -2, bl: 3, br: 3, tilt: 3, smile: 3, mw: 7 },
  holds:     { ...REST, top: 55, rx: 59, ry: 150, rr: 6, rex: 112, rey: 115,
               happy: 1, smile: 9, mw: 11, mo: 1, bl: 4, br: 4, fl: 27, fr: 27 },
  // Nothing found, and not enough to say, both keep two hands on the beam: he only lets go to point.
  easy:      { ...REST, gx: 3, open: .85, smile: 5.5, mw: 9, skew: 1.5, bl: 3, br: 3 },
  unsure:    { ...REST, gx: 4, gy: -3, smile: 2, mw: 6.5, bl: 1, br: 4 },
  oops:      { ...REST, tx: -7, bend: 3, rx: 62, ry: 52, rr: -26, rex: 112, rey: 70, gx: -4, gy: 2, bl: 3, br: 3, tilt: 4, smile: 2, mw: 7, skew: 2 },
};

const n = (x) => +x.toFixed(2);
const FW = 50, WEB = 30, FT = 15, FIL = 10;    // flange half width, web half width, flange thickness, fillet

// ---------- the ink plates ----------
// He is printed, not shaded: flat plates of colour, halftone dots for the tones between them, and a black
// key line on top, a hair out of register. Every dot is pinned to the steel, so the texture bends with him.
const LIGHT = '#d6d9d1', DARK = '#868c85', SIDE = '#666c66', UNDER = '#3c403b', SHADE = '#d3ccbb', HIDE = '#6e3426', HIDE_LIT = '#a4604b';
const TALL = 115;                              // the height the plates were cut for
const inside = (u, d, m) => Math.abs(u) < (d < FT || d > TALL - FT ? FW : WEB) - m && d > m && d < TALL - m;
// One screen of dots, only where the light falls away: low and to the right. The face stays clean.
const SCREEN = [[], [], []];
for (let i = -40; i < 40; i++) for (let j = -40; j < 40; j++) {
  const u = (i - j) * 2.35, d = (i + j) * 2.35 + TALL / 2;                         // a 45 degree screen
  if (!inside(u, d, 3) || d < FT + 2 || d > 58) continue;
  const k = u / WEB * .75 + Math.max(0, 1 - d / 74) * .45 - .32;
  if (k > .08) SCREEN[Math.min(2, Math.floor(k * 4))].push([u, d]);
}
const RUSTY = [[-41, 9], [-38.5, 6.5], [-42.5, 6], [22, 34], [24.5, 31.5], [21, 30.5]];
const SHADOW = [[], [], []];
for (let j = 0; j < 4; j++) for (let i = -26; i <= 26; i++) { const x = i * 3.1 + (j % 2) * 1.55, e = 1 - (x / 58) ** 2 - ((j - 1.2) / 3.2) ** 2; if (e > 0) SHADOW[Math.min(2, Math.floor(e * 3))].push(`M${n(x)} ${n(207 + j * 2.7)}h0`); }

export function draw(p) {
  const cx = W / 2, B = [cx, p.hips], T = [cx + p.tx, p.top], len = p.hips - p.top;
  const C = [cx + p.bend, (p.hips + p.top) / 2];
  const at = (u, d) => {                       // beam coordinates onto the bent spine
    const t = d / len, s = 1 - t;
    const x = s * s * B[0] + 2 * s * t * C[0] + t * t * T[0], y = s * s * B[1] + 2 * s * t * C[1] + t * t * T[1];
    const dx = 2 * s * (C[0] - B[0]) + 2 * t * (T[0] - C[0]), dy = 2 * s * (C[1] - B[1]) + 2 * t * (T[1] - C[1]);
    const m = Math.hypot(dx, dy);
    return [x - dy / m * u, y + dx / m * u];
  };
  const P = (u, d) => at(u, d).map(n).join(' ');
  const along = (u, a, b) => 'M' + [0, .25, .5, .75, 1].map((k) => P(u, a + (b - a) * k)).join('L');
  // Plates were cut for one height. Keep the flanges their true thickness and let only the web stretch.
  const fit = (d) => d < 30 ? d : d > 50 ? len - (TALL - d) : 30 + (d - 30) * (len - 95) / 20;
  const dots = (list, size, colour, o = 1) => list.length ? `<path d="${list.map(([u, d]) => `M${P(u, fit(d))}h0`).join('')}" stroke="${colour}" stroke-width="${size}" opacity="${o}"/>` : '';

  // The I section: base flange, web, top flange, with rolled fillets in the corners.
  const half = [[0, 0], [FW, 0], [FW, FT]], q = (i) => i / 5 * Math.PI / 2;
  for (let i = 0; i <= 5; i++) half.push([WEB + FIL - FIL * Math.sin(q(i)), FT + FIL - FIL * Math.cos(q(i))]);
  for (let i = 1; i < 8; i++) half.push([WEB, FT + FIL + (len - 2 * FT - 2 * FIL) * i / 8]);
  for (let i = 5; i >= 0; i--) half.push([WEB + FIL - FIL * Math.sin(q(i)), len - FT - FIL + FIL * Math.cos(q(i))]);
  half.push([FW, len - FT], [FW, len], [0, len]);
  const pts = [...half, ...half.slice().reverse().map(([u, d]) => [-u, d])].map(([u, d]) => at(u, d));
  const body = 'M' + pts.map((k) => k.map(n).join(' ')).join('L') + 'Z';

  // The length of the beam running away from us: each edge that faces right or down gets its own plate.
  const OX = 12, OY = 6.6, walls = { [SIDE]: '', [UNDER]: '' };
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length], nx = a[1] - b[1], ny = b[0] - a[0], m = Math.hypot(nx, ny);
    if (m < .01 || nx * OX + ny * OY <= 0) return;
    walls[ny / m > .55 ? UNDER : SIDE] += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}l${OX} ${OY}L${n(a[0] + OX)} ${n(a[1] + OY)}Z`;
  });
  const wall = Object.entries(walls).map(([c, d]) => `<path d="${d}" fill="${c}" stroke="${c}" stroke-width=".8"/>`).join('');
  const corner = (u, d) => `M${P(u, d)}l${OX} ${OY}`;
  const run = (u, a, b, k) => along(u, a, b).replace(/[ML]([-\d.]+) ([-\d.]+)/g, (t, x, y) => `${t[0]}${n(+x + OX * k)} ${n(+y + OY * k)}`);
  const beam = `<g fill="${INK}" stroke-width="4"><path d="${walls[SIDE]}${walls[UNDER]}"/><path d="${body}"/></g>${wall}
    <path d="${run(WEB, 34, len - 34, .4)}${run(FW, 3, FT - 3, .55)}${run(FW, len - FT + 3, len - 3, .55)}" stroke="${DARK}" stroke-width="1.3"/>
    <path d="${corner(FW, len - FT)}${corner(FW, len)}${corner(FW, 0)}${corner(FW, FT)}" stroke-width="2.2"/>
    <path d="${body}" fill="${PAPER}"/><path d="${body}" fill="${STEEL}" transform="translate(1.1 .9)"/>
    ${SCREEN.map((l, i) => dots(l, 1.3 + i * .8, DARK, .8)).join('')}${dots(RUSTY, 1.7, RUST, .6)}
    <path d="${along(-WEB + 5.5, 36, len - 62)}M${P(-WEB + 5.5, 29)}L${P(-WEB + 5.5, 30)}M${P(-FW + 6, len - 5)}L${P(-FW + 36, len - 5)}M${P(-FW + 43, len - 5)}L${P(-FW + 44, len - 5)}M${P(-FW + 6, FT - 4)}L${P(-FW + 13, FT - 4)}" stroke="${PAPER}" stroke-width="2.8"/>
    <path d="${body}" stroke-width="2.8"/>`;

  const deg = (d) => { const a = at(0, d - 1), b = at(0, d + 1); return Math.atan2(b[0] - a[0], a[1] - b[1]) * 180 / Math.PI; };
  const stamp = `<g transform="translate(${P(0, 5)}) rotate(${n(deg(5))})" stroke="none" text-anchor="middle" font-family="ui-monospace,Menlo,Monaco,monospace" font-size="7.4" font-weight="700" letter-spacing="1.5"><text fill="${SIDE}">STEELMAN</text></g>`;

  const fd = len - 40;
  // Limbs are rubber hose: a black key line around a dark core, so they have a body of their own.
  const hose = (d, w) => `<path d="${d}" stroke-width="${w}"/><path d="${d}" stroke="#4f554f" stroke-width="${n(w - 5.4)}"/>`;
  // Arms are bolted through the web. The right one leaves the side wall we can see. The left one leaves the
  // far wall, so it comes out from behind him. The wrist sits on the end of the forearm, always.
  const arm = (side, x, wy, bend, ex, ey, o) => {
    // A hand on the beam rides with the beam. A free hand rides with him. Elbows follow, or they fold flat.
    const grip = Math.max(0, Math.min(1, (66 - wy) / 20)), low = p.top - REST.top;
    const y = wy + p.sag * grip + low * (1 - grip);
    ey += low * (1 - grip / 2);
    const [ax, ay] = at(side * WEB, len - 66), sx = ax + (side < 0 ? 1 : OX * .68), sy = ay + OY * .6;
    const EX = cx + side * ex, X = cx + side * x, washer = side > 0 ? `<ellipse cx="${n(sx)}" cy="${n(sy)}" rx="4.7" ry="9.5" fill="${LIGHT}" stroke-width="2.6"/>` : '';
    const aim = Math.atan2(side * (X - EX), ey - y) * 180 / Math.PI, turn = Math.max(-60, Math.min(60, bend));
    // Three fingers and a thumb. Closed they are knuckles, open they stretch and spread.
    const tip = (i) => { const a = (i * 9 * o + 5 * o) * Math.PI / 180, l = 4.5 + 8 * o + (i ? 0 : 1.6); return `M${n(i * 5.3)} -13L${n(i * 5.3 + Math.sin(a) * l)} ${n(-13 - Math.cos(a) * l)}`; };
    const fingers = [-1, 0, 1].map(tip).join(''), thumb = `M-5.5 -5.5Q${n(-10 - 1.5 * o)} -7 ${n(-10.5 - 2.5 * o)} ${n(-11 - 2.5 * o)}`;
    const palm = 'M-5 0C-8.6-4-9-9-7.8-14H7.8C9-9 8.4-4 5 0Z';
    return {
      arm: washer + hose(`M${n(sx)} ${n(sy)}Q${n(EX)} ${n(ey)} ${n(X)} ${n(y)}`, 9.4),
      hand: `<g transform="translate(${n(X)} ${n(y)}) scale(${n(side * 1.1)} 1.1)"><g transform="rotate(${n(aim + turn)})">
        <path d="${fingers}" stroke-width="9.6"/><path d="${thumb}" stroke-width="10"/><path d="${palm}" fill="${PAPER}" stroke-width="5"/>
        <path d="${fingers}" stroke="${PAPER}" stroke-width="4.4"/><path d="${thumb}" stroke="${PAPER}" stroke-width="4.8"/><path d="${palm}" fill="${PAPER}" stroke="none"/>
        <path d="M-3.4 -5.6Q-5 -8 -4.6 -10.6" stroke-width="1.6"/></g>
        <g transform="rotate(${n(aim + turn * .45)})"><rect x="-7.6" y="-2.4" width="15.2" height="7" rx="3" fill="${SHADE}" stroke-width="2.6"/></g></g>`,
    };
  };
  const left = arm(-1, p.lx, p.ly, p.lr, p.lex, p.ley, p.lo), right = arm(1, p.rx, p.ry, p.rr, p.rex, p.rey, p.ro);
  const leg = (side, f) => { const [ax, ay] = at(side * 21, 4), h = [ax + 5, ay + 3], x = cx + 4 + side * f, X = (k) => n(x + side * k); return hose(`M${h.map(n).join(' ')}Q${X(5)} ${n((h[1] + 202) / 2)} ${n(x)} 199`, 10) + `
    <path d="M${X(-8)} 207V198Q${X(-7)} 192.5 ${n(x)} 192.5Q${X(6)} 192.5 ${X(8)} 197.5Q${X(20)} 198 ${X(19)} 207Z" fill="${HIDE}" stroke-width="2.6"/>
    <path d="M${X(11)} 200.6Q${X(15)} 200.8 ${X(16)} 203.4" stroke="${HIDE_LIT}" stroke-width="2"/>
    <path d="M${X(3.4)} 195.4L${X(6.4)} 197.6M${X(1.4)} 198.6L${X(5)} 200.8" stroke="${PAPER}" stroke-width="1.3"/>
    <path d="M${X(-8.4)} 208.4H${X(19.4)}" stroke-width="4"/>`; };

  const joy = p.happy > .5;
  const eye = (side) => {
    const x = side * 10.5 + p.gx, y = p.gy, by = y - 13.5 - (side < 0 ? p.bl : p.br);
    const e = joy ? `<path d="M${n(x - 6)} ${n(y + 3)}Q${n(x)} ${n(y - 8)} ${n(x + 6)} ${n(y + 3)}" stroke-width="3"/>`
      : `<g transform="translate(${n(x)} ${n(y)}) scale(1 ${n(Math.max(.08, p.open))})" stroke="none"><ellipse rx="5.4" ry="8.4" fill="${INK}"/><circle cx="${n(.8 + p.gx * .28)}" cy="${n(-3 + p.gy * .3)}" r="2.2" fill="${PAPER}"/></g>`;
    const inner = by - p.tilt, outer = by + p.tilt * .5, L = side < 0 ? outer : inner, R = side < 0 ? inner : outer;
    // Brows are brush strokes, fat in the middle.
    return e + `<path d="M${n(x - 5.5)} ${n(L)}Q${n(x)} ${n(by - 4.2)} ${n(x + 5.5)} ${n(R)}Q${n(x)} ${n(by - 1.4)} ${n(x - 5.5)} ${n(L)}Z" fill="${INK}" stroke-width="1.5"/>`;
  };
  const m = p.mw, mx = p.gx * .6, my = 14 + p.gy * .4, lip = p.smile * 1.35;
  const curve = `M${n(mx - m)} ${n(my)}C${n(mx - m * .55)} ${n(my + lip)} ${n(mx + m * .55)} ${n(my + lip)} ${n(mx + m)} ${n(my - p.skew)}`;
  const jaw = my + lip + 7 * p.mo, h = jaw - my;
  const mouth = p.mo > .15
    ? `<path d="M${n(mx - m)} ${n(my)}Q${n(mx)} ${n(my + lip * .35)} ${n(mx + m)} ${n(my)}C${n(mx + m * .8)} ${n(jaw)} ${n(mx - m * .8)} ${n(jaw)} ${n(mx - m)} ${n(my)}Z" fill="${INK}" stroke-width="2.6"/>
       <path d="M${n(mx - m * .72)} ${n(my + h * .14)}Q${n(mx)} ${n(my + h * .32)} ${n(mx + m * .72)} ${n(my + h * .14)}L${n(mx + m * .62)} ${n(my + h * .25)}Q${n(mx)} ${n(my + h * .42)} ${n(mx - m * .62)} ${n(my + h * .25)}Z" fill="${PAPER}" stroke="none"/>
       <ellipse cx="${n(mx)}" cy="${n(my + h * .62)}" rx="${n(m * .42)}" ry="${n(h * .12)}" fill="#c4705c" stroke="none"/>`
    : `<path d="${curve}" stroke-width="3"/>`;
  const cheek = (s) => `<ellipse cx="${n(s * 19.5 + p.gx * .4)}" cy="${n(10 + p.gy * .4)}" rx="4.6" ry="3.2" fill="${RUST}" stroke="none" opacity=".5"/>`;
  const ground = `<g transform="translate(${n(cx + 5)} 0)" stroke="${INK}" opacity=".5">${SHADOW.map((l, i) => `<path d="${l.join('')}" stroke-width="${n(.7 + i * .55)}"/>`).join('')}</g>`;

  return `<g fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">
    ${ground}${leg(-1, p.fl)}${leg(1, p.fr)}${left.arm}${beam}${stamp}
    <g transform="translate(${P(0, fd)}) rotate(${n(deg(fd))})">${cheek(-1)}${cheek(1)}${eye(-1)}${eye(1)}${mouth}</g>
    ${right.arm}${left.hand}${right.hand}</g>`;
}

// ---------- life ----------
// One Steely per page. The app rebuilds its sidebar on every screen, so his state lives out here and
// carries over: he moves from wherever he was. The loop sleeps once he has settled.
const spring = (v = 0) => ({ x: v, v: 0 });
const me = Object.fromEntries(Object.entries(POSES.input).map(([k, v]) => [k, spring(v)]));
// Speed per part. Body first, hands a beat later, face quickest. [stiffness, damping]
const feel = (k, careful) => {
  if (careful) return /^(g|b|open|tilt)/.test(k) ? [90, 19] : [42, 13];    // the weak spot: slow, no bounce
  if (/^(gx|gy|open|bl|br|tilt|smile|mw|mo|skew|happy)$/.test(k)) return [260, 27];
  if (/^(tx|top|hips)$/.test(k)) return [190, 13];
  if (k === 'bend') return [240, 9];
  if (k === 'sag') return [230, 12];
  if (/^[lr]x$/.test(k)) return [62, 13];      // hands drop first, then cross, so they never pass over his face
  return [130, 15];
};
let g = null, pose = 'input', look = null, raf = 0, last = 0, timer = 0;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const settled = () => Object.values(me).every((s) => Math.abs(s.v) < .02 && Math.abs(s.x - s.to) < .02);
const kick = (o) => { if (still()) return; for (const k in o) me[k].v += o[k]; wake(); };

// Reactions sit on top of the pose and never replace it. `held` lasts while the reader stays on something,
// `beat` passes in under a second. A plain number nudges the pose; a number in [brackets] overrides it.
let held = null, beat = null, beatTimer = 0;
function aim() {
  const p = POSES[pose];
  for (const k in p) me[k].to = p[k];
  // He looks where the reader is working, except at a weak spot: there he only ever looks at the argument.
  if (look && !/gap|confirmed|holds/.test(pose)) { me.gx.to = look[0]; me.gy.to = look[1]; me.tx.to += look[0] * .5; }
  for (const o of [held, beat]) for (const k in o) me[k].to = Array.isArray(o[k]) ? o[k][0] : me[k].to + o[k];
}
const hold = (o) => { if (still() || held === o) return; held = o; aim(); wake(); };
const react = (o, ms = 750) => {
  if (still()) return;
  beat = o; aim(); wake(); clearTimeout(beatTimer);
  beatTimer = setTimeout(() => { beat = null; aim(); wake(); }, ms);
};
// The beam he holds is the page's own, so the drawing leaves it out and tells the page how far it dips.
const narrow = typeof matchMedia === 'function' && matchMedia('(max-width: 820px)');
let dip = 0;
function paint() {
  const p = Object.fromEntries(Object.entries(me).map(([k, s]) => [k, s.x]));
  g.innerHTML = draw(p);
  const now = n(p.sag * (narrow.matches ? .5 : 1.05));
  if (now !== dip) document.querySelector('.overhead')?.style.setProperty('--sag', `${dip = now}px`);
}
// Scrolled out of sight he settles at once and costs nothing.
let seen = true, eyes = null;
const settle = () => { for (const k in me) { me[k].x = me[k].to; me[k].v = 0; } paint(); };
const onSeen = (list) => {
  seen = list[list.length - 1].isIntersecting;
  if (seen) wake(); else { cancelAnimationFrame(raf); raf = 0; settle(); }
};
function wake() { if (!raf && g && seen) { last = 0; raf = requestAnimationFrame(tick); } }
function tick(t) {
  raf = 0;
  if (!g.isConnected) return;
  let dt = Math.min(.05, last ? (t - last) / 1000 : 1 / 60); last = t;
  for (; dt > 0; dt -= 1 / 240) for (const k in me) {
    const s = me[k], [st, da] = feel(k, pose === 'gap'), h = Math.min(dt, 1 / 240);
    s.v += (st * (s.to - s.x) - da * s.v) * h; s.x += s.v * h;
  }
  paint();
  if (settled()) settle(); else raf = requestAnimationFrame(tick);
}
// One small sign of life after each screen or tap, over well inside five seconds. Then he keeps still,
// because people are reading.
function idle() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (!g?.isConnected || document.hidden || still()) return;
    me.open.to = .06; wake();
    setTimeout(() => { aim(); wake(); }, 110);
    if (pose === 'input') { kick({ rr: 420 }); setTimeout(() => kick({ rr: -520 }), 170); }      // another small wave
  }, 2200 + Math.random() * 1600);
}

export function mount(host, name) {
  const next = POSES[name] ? name : 'input', caught = pose === 'input' && !/input|oops/.test(next);
  host.innerHTML = `<svg viewBox="0 20 ${W} ${H - 20}" aria-hidden="true"><g></g></svg>`;
  g = host.querySelector('g');
  pose = next; held = beat = look = null; clearTimeout(beatTimer); aim();
  cancelAnimationFrame(raf); raf = 0;
  seen = true; dip = 0; eyes?.disconnect(); eyes = new IntersectionObserver(onSeen); eyes.observe(host);
  if (still()) return settle();
  paint(); wake(); idle();
  if (caught) setTimeout(() => kick({ top: 380, hips: 130, bend: 90, sag: 170 }), 130);   // the argument lands and he takes the weight
  host.firstChild.onpointerdown = () => { kick({ tx: 190, bend: -420, open: -9 }); };    // knock on steel
}
// ---------- what he does when the reader does something ----------
// The three answers are equals. Each gets its own gesture, the same size, length and warmth. None of
// them is a reward or a wince, because he must never nudge the reader toward an answer.
const PALM = { rx: [86], ry: [90], rr: [48], ro: [1], rex: [68], rey: [134] };
const ANSWER = {
  yes: { top: -15, hips: -7, bl: 4, br: 4, smile: 1.5 },                       // stands a little taller
  no:  { tx: 10, bend: -3, bl: -1, br: 6, smile: 1.5 },                        // leans in for a closer look
  na:  { ...PALM, tx: -4, bl: 4, br: 4, smile: 1.5 },                          // sets it aside with an open palm
};
const UNDO = { tx: -5, bl: 2, br: 2 };                                         // fair enough, take it back
const PEEK = { top: -10, hips: -9, bl: 4, br: 4 };                             // up on his toes to see more
const HEFT = { top: 10, bend: 3, gx: [0], gy: [-6], bl: 3, br: 0, smile: 1 };      // the whole argument, unfolded
const READY = { tx: -9, rx: [76], ry: [34], rr: [14], ro: [0], rex: [90], rey: [88], sag: 3 };
const EMPTY = { ...PALM, tx: [-4], mo: [0], smile: -3, skew: 2, tilt: 2 };
// Weighing one possibility against the next: he tips the other way each time. Every row gets the same
// face, "it looks fine to me" included, so he never shows which one he would pick.
const WEIGH = [{ tx: -4, bl: 2, br: 2 }, { tx: 4, bl: 2, br: 2 }];
export const REACTIONS = { ANSWER, WEIGH };

const watch = (x, y) => {
  if (!g?.isConnected || still()) return;
  const r = g.ownerSVGElement.getBoundingClientRect();
  if (!r.width) return;
  const dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height * .45), far = Math.hypot(dx, dy) || 1, pull = Math.min(1, far / 220);
  look = [n(dx / far * 6 * pull), n(dy / far * 5 * pull)]; aim(); wake();
};
const middle = (e) => { const b = e.getBoundingClientRect(); watch(b.left + Math.min(b.width / 2, 200), b.top + b.height / 2); };
const rows = (e) => [...e.parentElement.querySelectorAll('.pick-row')].indexOf(e);

function onPoint(e) {                          // pointer or keyboard focus lands on something
  const row = e.target.closest?.('.pick-row');
  if (row) { middle(row); hold(WEIGH[rows(row) % 2]); }
  else if (pose === 'family') hold(null);
}
function onPress(e) {
  const t = e.target.closest?.('button,summary');
  if (!t || !g?.isConnected) return;
  idle();
  if (t.isConnected) middle(t);                // on touch there is no hover, so the tap tells him where to look
  if (t.matches('.seg-btn')) {
    const on = t.getAttribute('aria-pressed') === 'true';
    react(!on ? UNDO : t.matches('.seg-yes') ? ANSWER.yes : t.matches('.seg-no') ? ANSWER.no : ANSWER.na);
    // Every check on the page answered: once he has reacted, he looks to the button that comes next.
    const open = [...document.querySelectorAll('.check-card')].filter((c) => c.offsetParent && !c.querySelector('.on'));
    const next = document.querySelector('.pane .btn-primary');
    if (on && !open.length && next) setTimeout(() => { if (next.isConnected) middle(next); }, 800);
  } else if (t.matches('.rail-expand')) react(t.getAttribute('aria-expanded') === 'true' ? HEFT : UNDO, 1000);
  else if (t.matches('summary,.link-toggle')) react(PEEK, 900);
  else if (pose === 'input' && t.isConnected && document.querySelector('.paste.is-invalid')) react(EMPTY, 1500);
}
let bob = 0;
function onType(e) {
  if (!e.target.matches?.('.paste')) return;
  const b = e.target.getBoundingClientRect(), len = e.target.value.length;
  hold(len ? READY : null);                    // something is coming: second hand on the beam
  watch(b.left + 20 + (len * 9) % Math.max(1, b.width - 40), b.top + 30);
  if (e.inputType === 'insertFromPaste') kick({ top: -190, hips: -60 });
  else if (e.timeStamp - bob > 160) { bob = e.timeStamp; kick({ top: 28 }); }
}
if (typeof document !== 'undefined') {
  // He only follows the pointer on the start screen. After that people are reading, so he waits for them to act.
  document.addEventListener('pointermove', (e) => { if (pose === 'input' && e.pointerType !== 'touch') watch(e.clientX, e.clientY); }, { passive: true });
  document.addEventListener('pointerover', (e) => { if (e.pointerType !== 'touch') onPoint(e); }, { passive: true });
  document.addEventListener('focusin', (e) => { if (e.target.matches('button,textarea,summary')) { middle(e.target); onPoint(e); } });
  document.addEventListener('click', onPress);
  document.addEventListener('input', onType);
}
