/* =========================================================
   UI layer: boot loader, text decryption, reveals, counters,
   hero terminal, tilt cards, magnetic buttons, cursor, tag sphere.
   ========================================================= */
window.__uiReady = true;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- Boot loader ---------- */
const loader = $('#loader');
const bootLines = [
  ['[ 0.000] booting harshit.sec', ''],
  ['[ 0.112] loading detection rules ........ ', 'ok'],
  ['[ 0.241] attaching ebpf probes .......... ', 'ok'],
  ['[ 0.377] calibrating soft-404 baseline .. ', 'ok'],
  ['[ 0.502] validating session tokens ...... ', 'ok'],
  ['[ 0.640] collapsing event horizon ....... ', 'ok'],
];
let loaderDone = false;
function finishLoader() {
  if (loaderDone || !loader) return;
  loaderDone = true;
  loader.classList.add('is-done');
  document.body.classList.add('is-loaded');
  setTimeout(() => loader.remove(), 900);
  startPage();
}
async function runLoader() {
  if (!loader) return startPage();
  const skip = reduceMotion || sessionStorage.getItem('booted') === '1';
  if (skip) { finishLoader(); return; }
  sessionStorage.setItem('booted', '1');
  const log = $('#loaderLog');
  const bar = $('#loaderProgress');
  const start = performance.now();
  const sceneReady = new Promise((r) => (window.__sceneReady ? r() : window.addEventListener('scene-ready', r, { once: true })));
  const hardStop = sleep(3800);
  for (let i = 0; i < bootLines.length; i++) {
    const [txt, status] = bootLines[i];
    log.insertAdjacentHTML('beforeend', esc(txt) + (status ? `<span class="ok">${status}</span>` : '') + '\n');
    bar.style.width = `${((i + 1) / (bootLines.length + 1)) * 100}%`;
    await sleep(170);
  }
  await Promise.race([sceneReady, hardStop]);
  log.insertAdjacentHTML('beforeend', '<span class="warn">access granted</span>');
  bar.style.width = '100%';
  const minTime = 1500 - (performance.now() - start);
  if (minTime > 0) await sleep(minTime);
  await sleep(260);
  finishLoader();
}
// Never let the loader block content
setTimeout(finishLoader, 5000);

/* ---------- Text decryption ---------- */
const GLYPHS = '!<>-_\\/[]{}=+*^?#01$%&@ABCDEFXZ';
function scramble(el, duration = 1100) {
  const final = el.dataset.text || el.textContent;
  el.dataset.text = final;
  if (!el.hasAttribute('aria-label') && el.tagName !== 'SPAN') el.setAttribute('aria-label', final);
  if (reduceMotion) { el.textContent = final; return; }
  const start = performance.now();
  const order = [...final].map((_, i) => (i / final.length) * 0.65 + Math.random() * 0.35);
  function frame(now) {
    const t = Math.min(1, (now - start) / duration);
    let out = '';
    for (let i = 0; i < final.length; i++) {
      const c = final[i];
      if (c === ' ' || t >= order[i]) out += esc(c);
      else out += `<span class="scr">${esc(GLYPHS[(Math.random() * GLYPHS.length) | 0])}</span>`;
    }
    el.innerHTML = out;
    if (t < 1) requestAnimationFrame(frame);
    else el.textContent = final;
  }
  requestAnimationFrame(frame);
}

/* ---------- Counters ---------- */
function countUp(el) {
  const to = parseFloat(el.dataset.count);
  const from = parseFloat(el.dataset.from || '0');
  const dec = parseInt(el.dataset.decimals || '0', 10);
  const fmt = (n) => n.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  if (reduceMotion) { el.textContent = fmt(to); return; }
  const dur = from > to ? 2200 : 1600;
  const start = performance.now();
  (function step(now) {
    const t = Math.min(1, (now - start) / dur);
    const e = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
    el.textContent = fmt(from + (to - from) * e);
    if (t < 1) requestAnimationFrame(step);
  })(start);
}

/* ---------- Hero terminal typing ---------- */
async function typeTerminal() {
  const body = $('#heroTerminal');
  if (!body || reduceMotion) return;
  const lines = body.innerHTML.split('\n');
  body.innerHTML = '';
  for (const line of lines) {
    const m = line.match(/^(<span class="t-p">[^<]*<\/span>)\s?(.*)$/);
    if (m && !m[2].includes('caret')) {
      body.insertAdjacentHTML('beforeend', m[1] + ' ');
      const cmd = document.createTextNode('');
      body.appendChild(cmd);
      const text = m[2].replace(/&amp;/g, '&');
      for (const ch of text) { cmd.textContent += ch; await sleep(38 + Math.random() * 50); }
      body.insertAdjacentHTML('beforeend', '\n');
      await sleep(220);
    } else {
      body.insertAdjacentHTML('beforeend', line + (line.includes('caret') ? '' : '\n'));
      await sleep(90);
    }
  }
}

/* ---------- Reveal + triggers ---------- */
function setupObservers() {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const el = en.target;
      if (el.hasAttribute('data-reveal')) {
        const siblings = el.parentElement ? $$(':scope > [data-reveal]', el.parentElement) : [];
        const idx = Math.max(0, siblings.indexOf(el));
        el.style.transitionDelay = `${Math.min(idx, 6) * 90}ms`;
        el.classList.add('is-visible');
        setTimeout(() => { el.style.transitionDelay = ''; }, 1200 + Math.min(idx, 6) * 90);
      }
      if (el.hasAttribute('data-scramble') && !el.dataset.done) { el.dataset.done = '1'; scramble(el); }
      $$('[data-count]', el).forEach((c) => { if (!c.dataset.done) { c.dataset.done = '1'; countUp(c); } });
      io.unobserve(el);
    });
  }, { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });
  $$('[data-reveal], [data-scramble]').forEach((el) => io.observe(el));
}

/* ---------- Nav ---------- */
function setupNav() {
  const nav = $('#nav');
  const bar = $('#scrollProgress');
  const toggle = $('#navToggle');
  const links = $$('#navLinks a');
  let ticking = false;
  function onScroll() {
    const max = document.documentElement.scrollHeight - innerHeight;
    const p = max > 0 ? scrollY / max : 0;
    bar.style.transform = `scaleX(${p})`;
    nav.classList.toggle('is-scrolled', scrollY > 30);
    ticking = false;
  }
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  const sections = links.map((a) => $(a.getAttribute('href'))).filter(Boolean);
  const spy = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (en.isIntersecting) {
        links.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === `#${en.target.id}`));
      }
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  sections.forEach((s) => spy.observe(s));

  const close = () => { nav.classList.remove('is-open'); toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-label', 'Open menu'); };
  toggle.addEventListener('click', () => {
    const open = !nav.classList.contains('is-open');
    nav.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  $$('a[href^="#"]').forEach((a) => a.addEventListener('click', () => {
    close();
    window.dispatchEvent(new Event('scene-burst'));
  }));
}

/* ---------- Tilt cards ---------- */
function setupTilt() {
  if (!finePointer || reduceMotion) return;
  $$('[data-tilt]').forEach((el) => {
    const max = el.classList.contains('terminal') ? 8 : 6;
    let raf = 0;
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.transform = `perspective(1100px) rotateX(${(0.5 - y) * max}deg) rotateY(${(x - 0.5) * max}deg) translateZ(0)`;
        el.style.setProperty('--gx', `${x * 100}%`);
        el.style.setProperty('--gy', `${y * 100}%`);
      });
    });
    el.addEventListener('pointerenter', () => { el.style.transition = 'transform .12s ease-out'; });
    el.addEventListener('pointerleave', () => {
      el.style.transition = 'transform .6s cubic-bezier(.2,.8,.2,1)';
      el.style.transform = '';
    });
  });
}

/* ---------- Magnetic buttons ---------- */
function setupMagnetic() {
  if (!finePointer || reduceMotion) return;
  $$('[data-magnetic]').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const x = e.clientX - (r.left + r.width / 2);
      const y = e.clientY - (r.top + r.height / 2);
      el.style.transform = `translate(${x * 0.22}px, ${y * 0.32}px)`;
    });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; });
  });
}

/* ---------- Cursor ---------- */
function setupCursor() {
  if (!finePointer || reduceMotion) return;
  const root = $('.cursor');
  const dot = $('.cursor__dot');
  const ring = $('.cursor__ring');
  let x = -100, y = -100, rx = -100, ry = -100, moving = false;
  // the cursor only animates while it is catching up, instead of running every frame forever
  function loop() {
    rx += (x - rx) * 0.18; ry += (y - ry) * 0.18;
    dot.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    ring.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
    if (Math.abs(x - rx) + Math.abs(y - ry) > 0.2) requestAnimationFrame(loop);
    else moving = false;
  }
  addEventListener('pointermove', (e) => {
    x = e.clientX; y = e.clientY;
    if (!moving) { moving = true; requestAnimationFrame(loop); }
  }, { passive: true });
  addEventListener('pointerdown', () => root.classList.add('is-down'));
  addEventListener('pointerup', () => root.classList.remove('is-down'));
  document.addEventListener('pointerover', (e) => {
    root.classList.toggle('is-hover', !!e.target.closest('a, button, [data-tilt]'));
  });
}

/* ---------- Skills tag sphere ---------- */
function setupSphere() {
  const box = $('#tagSphere');
  if (!box) return;
  const seen = new Set();
  const words = $$('.skillset .chips li').map((li) => li.textContent.trim()).filter((w) => !seen.has(w) && seen.add(w));
  const picks = words.slice(0, 32);
  const tags = picks.map((w, i) => {
    const el = document.createElement('span');
    el.className = 'sphere__tag' + (i % 5 === 2 ? ' is-red' : '');
    el.textContent = w;
    box.appendChild(el);
    return el;
  });
  const n = tags.length;
  const pts = tags.map((_, i) => {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = Math.PI * (3 - Math.sqrt(5)) * i;
    return [Math.cos(th) * r, y, Math.sin(th) * r];
  });
  let sizes = tags.map((t) => [t.offsetWidth, t.offsetHeight]);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { sizes = tags.map((t) => [t.offsetWidth, t.offsetHeight]); fitRadius(); });
  // Radius: 40% of the box, but small enough that even the widest tag, scaled up at the front
  // (up to 1.25x), stays inside the screen. Tags poking past the edge made phones zoom the page out.
  let R = 0;
  function fitRadius() {
    const r = box.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const room = Math.min(cx, document.documentElement.clientWidth - cx);
    const widest = Math.max(0, ...sizes.map((sz) => sz[0])) * 0.63;
    R = Math.max(r.width * 0.2, Math.min(r.width * 0.4, room - widest - 8));
  }
  fitRadius();
  addEventListener('resize', () => { sizes = tags.map((t) => [t.offsetWidth, t.offsetHeight]); fitRadius(); });

  let ax = 0.0016, ay = 0.0032;
  let tx = ax, ty = ay;
  if (finePointer) {
    box.parentElement.addEventListener('pointermove', (e) => {
      const r = box.getBoundingClientRect();
      ty = ((e.clientX - (r.left + r.width / 2)) / r.width) * 0.02;
      tx = (-(e.clientY - (r.top + r.height / 2)) / r.height) * 0.02;
    });
    box.parentElement.addEventListener('pointerleave', () => { tx = 0.0016; ty = 0.0032; });
  }

  let visible = false;
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) requestAnimationFrame(render); }).observe(box);

  function rotate(p, a, b) {
    const [x, y, z] = p;
    const cy = Math.cos(b), sy = Math.sin(b);
    const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
    const cx = Math.cos(a), sx = Math.sin(a);
    return [x1, y * cx - z1 * sx, y * sx + z1 * cx];
  }
  function render() {
    if (!visible) return;
    ax += (tx - ax) * 0.05; ay += (ty - ay) * 0.05;
    const speed = reduceMotion ? 0.15 : 1;
    for (let i = 0; i < n; i++) {
      pts[i] = rotate(pts[i], ax * speed, ay * speed);
      const [x, y, z] = pts[i];
      const s = 0.55 + (z + 1) * 0.35;
      const [w, h] = sizes[i];
      tags[i].style.transform = `translate3d(${x * R - w / 2}px, ${y * R - h / 2}px, 0) scale(${s})`;
      tags[i].style.opacity = (0.18 + (z + 1) * 0.41).toFixed(2);
      tags[i].style.zIndex = String(Math.round((z + 1) * 50));
    }
    requestAnimationFrame(render);
  }
}

/* ---------- Copy email ---------- */
function setupCopy() {
  const btn = $('#copyEmail');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    const label = btn.querySelector('span');
    try {
      await navigator.clipboard.writeText(btn.dataset.email);
      label.textContent = 'Copied';
    } catch (e) {
      label.textContent = btn.dataset.email;
    }
    setTimeout(() => { label.textContent = 'Copy email'; }, 2000);
  });
}

/* ---------- Boot ---------- */
let started = false;
function startPage() {
  if (started) return;
  started = true;
  setupObservers();
  typeTerminal();
}

const yearEl = $('#year');
if (yearEl) yearEl.textContent = String(new Date().getFullYear());
setupNav();
setupTilt();
setupMagnetic();
setupCursor();
setupSphere();
setupCopy();
runLoader();
