'use strict';
// GuptiOS · Hologram mode. Projects the desktop as light, and back again.
// Uses app.js globals: safeRead, safeSave, hidePopups, openWindows, soundOn.
// The look lives in holo.css; this file runs the switch and the transformation.
(() => {
  const root = document.documentElement;
  const toggle = document.getElementById('holo-toggle');
  if (!toggle) return;

  const STORE = 'guptios-holo', SEEN = 'guptios-holo-seen';
  const CHARGE = 320;   // servos engage
  const SCAN = 1000;    // beam crosses the screen
  const SETTLE = 1000;  // brackets lock, status types in
  const CRT_AT = 760;   // projector has cut out; the tube starts (matches holo.css)
  const CRT = 640;      // tube warms up
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const isOn = () => root.classList.contains('holo');
  let busy = false;

  /* ---------- Copy that changes with the mode ---------- */
  const firstText = el => el && [...el.childNodes].find(n => n.nodeType === 3 && n.nodeValue.trim());
  const sigNode = firstText(document.querySelector('.desktop-signature small'));
  const captionNode = firstText(document.querySelector('.desktop-caption'));
  const hintNode = firstText(document.querySelector('.caption-hint'));
  const COPY = {
    sig: [sigNode?.nodeValue, 'HOLOGRAPHIC EDITION · EST. 2026'],
    caption: [captionNode?.nodeValue, ' A little corner of the internet, in light.'],
    hint: [hintNode?.nodeValue, 'Switch back with HOLO in the taskbar.']
  };

  /* ---------- Decoding text, character by character ---------- */
  const GLYPHS = '▓▒░<>/\\|=+*#%01ΞΣΔ';
  function decodeNode(node, text, delay = 0, duration = 620) {
    if (!node) return;
    cancelAnimationFrame(node._holoRaf);
    node._holoText = text;
    if (reduced()) { node.nodeValue = text; return; }
    const start = performance.now() + delay, len = text.length;
    const reveal = Array.from({ length: len }, (_, i) => (i / Math.max(1, len)) * 0.6 + Math.random() * 0.4);
    const frame = now => {
      const p = (now - start) / duration;
      let out = '';
      for (let i = 0; i < len; i++) out += text[i] === ' ' || p >= reveal[i] ? text[i] : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      node.nodeValue = out;
      if (p < 1) node._holoRaf = requestAnimationFrame(frame);
      else node.nodeValue = text;
    };
    node._holoRaf = requestAnimationFrame(frame);
  }
  function decodeEl(el, delay, duration) {
    if (!el) return;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) if (walker.currentNode.nodeValue.trim()) nodes.push(walker.currentNode);
    nodes.forEach(n => decodeNode(n, n._holoText ?? n.nodeValue, delay, duration));
  }
  function setText(node, text, animate, delay) {
    if (!node || text == null) return;
    if (animate) decodeNode(node, text, delay, 700);
    else { cancelAnimationFrame(node._holoRaf); node._holoText = text; node.nodeValue = text; }
  }

  /* ---------- State shown around the switch ---------- */
  const statusText = document.getElementById('holo-status-text');
  function renderStatus() {
    if (!isOn() || !statusText) return;
    const open = [...openWindows.values()].filter(s => !s.minimized);
    root.classList.toggle('holo-maxed', open.some(s => s.maximized));
    const n = open.length;
    const time = new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    statusText.textContent = `HOLOGRAM MODE  │  ${String(n).padStart(2, '0')} ${n === 1 ? 'WINDOW' : 'WINDOWS'}  │  ${time}`;
  }
  function syncUI(animate = false, delays = {}) {
    const on = isOn(), i = on ? 1 : 0;
    toggle.setAttribute('aria-checked', String(on));
    toggle.title = on ? 'Hologram mode: on. Click to return to the desktop.' : 'Hologram mode: off. Click to project GuptiOS as a hologram.';
    const box = document.getElementById('holo-setting');
    if (box) box.checked = on;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = on ? '#02070d' : root.classList.contains('sunset') ? '#282433' : '#c0c0c0';
    setText(sigNode, COPY.sig[i], animate, delays.sig);
    setText(captionNode, COPY.caption[i], animate, delays.caption);
    setText(hintNode, COPY.hint[i], animate, delays.caption);
    if (on) renderStatus(); else root.classList.remove('holo-maxed');
  }
  function setBusy(state) {
    busy = state;
    if (state) toggle.setAttribute('aria-busy', 'true'); else toggle.removeAttribute('aria-busy');
  }
  function markSeen() { safeSave(SEEN, true); toggle.classList.remove('is-new'); }

  /* ---------- Sound (only when interface sounds are on) ---------- */
  function sound(kind) {
    if (typeof soundOn === 'undefined' || !soundOn) return;
    try {
      const c = new AudioContext(), t = c.currentTime + 0.02;
      const tone = (type, f0, f1, at, len, peak, sweep) => {
        const o = c.createOscillator(), g = c.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f0, at);
        if (f1) o.frequency.exponentialRampToValueAtTime(f1, at + len);
        let node = o;
        if (sweep) {
          const f = c.createBiquadFilter();
          f.type = 'lowpass'; f.Q.value = 6;
          f.frequency.setValueAtTime(sweep[0], at);
          f.frequency.exponentialRampToValueAtTime(sweep[1], at + len);
          o.connect(f); node = f;
        }
        node.connect(g); g.connect(c.destination);
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(peak, at + Math.min(0.12, len / 3));
        g.gain.exponentialRampToValueAtTime(0.0001, at + len);
        o.start(at); o.stop(at + len + 0.05);
      };
      if (kind === 'in') {
        [0, 0.08, 0.16].forEach((d, i) => tone('square', 1500 - i * 260, 0, t + d, 0.045, 0.02));       // servos
        [110, 165, 220].forEach(f => tone('sawtooth', f, f * 2, t + 0.3, 1.05, 0.02, [240, 5200]));     // projector spins up
        tone('sine', 1320, 1760, t + 1.3, 0.6, 0.022);                                                // locked in
      } else {
        [220, 330].forEach(f => tone('sawtooth', f, f / 4, t, 0.62, 0.022, [4200, 160]));              // powers down
        tone('sine', 1800, 320, t + 0.56, 0.14, 0.018);                                               // point of light
        tone('square', 72, 48, t + 0.76, 0.1, 0.03);                                                  // CRT thunk
      }
      setTimeout(() => c.close(), 2600);
    } catch { /* audio is a nicety */ }
  }

  /* ---------- Where the beam is, for everything on screen ---------- */
  // The beam crosses the large viewport (what a view transition snapshots), not just the visible part.
  function scanHeight() {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100vh;height:100lvh;visibility:hidden;pointer-events:none';
    document.body.append(probe);
    const h = probe.offsetHeight || innerHeight;
    probe.remove();
    return h;
  }
  function measure() {
    const h = scanHeight();
    const at = y => Math.round(Math.min(1, Math.max(0, 1 - y / h)) * SCAN);
    const box = el => el.getBoundingClientRect();
    const windows = [...document.querySelectorAll('#windows .window:not(.hidden)')].map(el => {
      const r = box(el), bar = el.querySelector('.titlebar');
      return { el, mid: at((r.top + r.bottom) / 2), title: el.querySelector('.window-title'), titleAt: at(bar ? box(bar).bottom : r.top) };
    });
    const icons = [...document.querySelectorAll('.shortcut')].map(el => ({ el, at: at(box(el).bottom) }));
    const bits = ['.taskbar', '.desktop-signature', '.desktop-caption'].map(s => document.querySelector(s)).filter(Boolean)
      .map(el => { const r = box(el); return { el, at: at((r.top + r.bottom) / 2) }; });
    return { windows, icons, bits, sig: bits.find(b => b.el.matches('.desktop-signature'))?.at ?? 0, caption: bits.find(b => b.el.matches('.desktop-caption'))?.at ?? 0 };
  }
  // A window unfolds from the line the beam draws across its middle.
  function stamp(m) {
    m.windows.forEach(w => w.el.style.setProperty('--holo-delay', w.mid + 'ms'));
    m.icons.forEach(i => i.el.style.setProperty('--holo-delay', i.at + 'ms'));
    m.bits.forEach(b => b.el.style.setProperty('--holo-delay', b.at + 'ms'));
  }
  function unstamp(m) { [...m.windows, ...m.icons, ...m.bits].forEach(x => x.el.style.removeProperty('--holo-delay')); }
  function decodeScene(m) {
    m.windows.forEach(w => decodeEl(w.title, w.titleAt, 520));
    m.icons.forEach(i => decodeEl(i.el.querySelector('.shortcut-label'), i.at, 440));
    decodeEl(document.querySelector('.desktop-signature>span'), m.sig, 760);
  }
  function placeSlices() {
    document.querySelectorAll('#holo-fx .fx-slice').forEach((s, i) => {
      s.style.setProperty('--y', (10 + Math.random() * 78).toFixed(1) + '%');
      s.style.setProperty('--h', Math.round(2 + Math.random() * 7) + 'px');
      s.style.setProperty('--d', Math.round(i * 75 + Math.random() * 40) + 'ms');
    });
  }

  /* ---------- On: servos, scan beam, lock-in ---------- */
  async function engage() {
    setBusy(true);
    markSeen();
    safeSave(STORE, true);
    hidePopups();
    if (reduced()) { root.classList.add('holo'); syncUI(false); setBusy(false); return; }
    sound('in');
    root.style.setProperty('--scan', SCAN + 'ms');

    placeSlices();
    root.classList.add('holo-charge', 'holo-fx-charge');
    await wait(CHARGE);
    root.classList.remove('holo-charge', 'holo-fx-charge');

    const m = measure();
    const withVT = typeof document.startViewTransition === 'function';
    const update = () => {
      root.classList.add('holo', 'holo-arrive', 'holo-fx-scan');
      stamp(m);
      syncUI(true, { sig: m.sig, caption: m.caption });
      decodeScene(m);
    };
    if (withVT) {
      root.classList.add('holo-vt-in');
      try { await document.startViewTransition(update).finished; }
      catch { if (!isOn()) update(); }
      root.classList.remove('holo-vt-in', 'holo-fx-scan');
    } else {
      update();
      await wait(SCAN);
      root.classList.remove('holo-fx-scan');
    }
    await wait(SETTLE);
    root.classList.remove('holo-arrive');
    unstamp(m);
    setBusy(false);
  }

  /* ---------- Off: the projector cuts out, the CRT warms up ---------- */
  async function disengage() {
    setBusy(true);
    safeSave(STORE, false);
    hidePopups();
    const leave = () => { root.classList.remove('holo', 'holo-pointer'); syncUI(false); };
    if (reduced()) { leave(); setBusy(false); return; }
    sound('out');
    if (typeof document.startViewTransition === 'function') {
      root.classList.add('holo-vt-out');
      try { await document.startViewTransition(() => { leave(); root.classList.add('holo-fx-off'); }).finished; }
      catch { if (isOn()) leave(); }
      root.classList.remove('holo-vt-out', 'holo-fx-off');
    } else {
      root.classList.add('holo-blackout', 'holo-exiting', 'holo-fx-off');
      await wait(CRT_AT);
      root.classList.remove('holo-exiting');
      leave();
      root.classList.add('holo-crt');
      await wait(CRT);
      root.classList.remove('holo-crt', 'holo-blackout', 'holo-fx-off');
    }
    setBusy(false);
  }

  window.toggleHolo = force => {
    const want = typeof force === 'boolean' ? force : !isOn();
    if (busy) { syncUI(false); return; }
    if (want === isOn()) { syncUI(false); return; }
    return want ? engage() : disengage();
  };
  toggle.addEventListener('click', () => window.toggleHolo());
  // The lighting switch waits while the projector is mid-change.
  addEventListener('click', e => {
    if (busy && e.target instanceof Element && e.target.closest('#sunset-toggle')) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  /* ---------- New windows project open; the HUD keeps count ---------- */
  let pending = 0;
  new MutationObserver(records => {
    for (const r of records) for (const node of r.addedNodes) {
      if (!(node instanceof HTMLElement) || !node.matches('.window') || !isOn() || root.classList.contains('holo-arrive')) continue;
      decodeEl(node.querySelector('.window-title'), 180, 480);
    }
    if (!pending) pending = requestAnimationFrame(() => { pending = 0; renderStatus(); });
  }).observe(document.getElementById('windows'), { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  setInterval(renderStatus, 1000);

  /* ---------- A light that follows the pointer ---------- */
  const spot = document.querySelector('.holo-spot');
  if (spot && matchMedia('(pointer: fine)').matches) {
    let raf = 0, x = 0, y = 0;
    addEventListener('pointermove', e => {
      if (!isOn()) return;
      x = e.clientX; y = e.clientY;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; spot.style.transform = `translate3d(${x}px,${y}px,0)`; root.classList.add('holo-pointer'); });
    }, { passive: true });
    root.addEventListener('mouseleave', () => root.classList.remove('holo-pointer'));
  }

  /* ---------- The room's light follows the lighting switch ---------- */
  const desk = document.getElementById('desktop');
  const lightUp = () => { root.dataset.light = safeRead('guptios-theme', 'sunset'); };
  if (desk) new MutationObserver(lightUp).observe(desk, { attributes: true, attributeFilter: ['style'] });
  lightUp();

  if (safeRead(SEEN, false)) toggle.classList.remove('is-new');
  syncUI(false);
})();
