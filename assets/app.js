/* Divyarann, the live site (Threshold design; built by tools/build_site_v2.py). Real paths, the reader's progress kept
   under the same keys as the earlier site, the Kit sign-up. Was the Threshold rebuild prototype. Threshold, a rebuild of divyarann.com: the pages, the router, the tear between pages, the threshold intro, reading,
   the codex dial and the sound. Plain DOM; every word stays real HTML. The WebGL scene (gl.js) only listens. */
(function () {
  "use strict";
  const C = window.DV_CONTENT;
  const root = document.documentElement;
  const view = document.getElementById("view");
  const gs = window.gsap || null, ST = window.ScrollTrigger || null;
  const reduceMQ = window.matchMedia("(prefers-reduced-motion: reduce)");

  // ---------- PERF 1: how heavy this device is, and when the page rests ----------
  // Traces of the page alone (no wheel) on a 144 Hz laptop showed where the main thread goes, and almost none of it was script. (a) Two frame loops never stop:
  // GSAP's ticker and ScrollTrigger's own "rAF bug fix" ask for a frame at every vsync for ever, and while any frame loop runs every animation costs a style
  // recalc, a paint and a commit per frame (the scroll cue and the next chapter's ring alone were 4 to 8% of the thread at rest). (b) Every scroll listener read
  // layout (scrollY, getBoundingClientRect) after another had written, and Lenis's scrollTo ran after GSAP had written, so each frame recalculated style two or
  // three times. (c) The thread pulse read layout on every frame. (d) The reading line repainted a drop-shadow filter on every scroll event.
  // The fixes are marked PERF 1 to 6: 1 device class and rest, 2 one ordered frame, 3 the ticker and ScrollTrigger's loop sleep at rest, 4 the endless CSS loops,
  // 5 the thread pulse, 6 the reading line. They do not depend on the wheel.
  const CORES = navigator.hardwareConcurrency || 8, COARSE = window.matchMedia("(pointer: coarse)").matches;
  const CPU = (() => { const run = () => { const t = performance.now(); let x = 0; for (let i = 0; i < 400000; i++) x += Math.sqrt(i) * 1.0001 + (i & 7); return performance.now() - t + (x < 0 ? 1 : 0); }; const r = [run(), run(), run(), run(), run()].slice(1); return Math.min(...r) / 0.5; })();   // the fastest of four runs (noise only slows): about 1 on a fast laptop, 5 under 4x throttling
  // Only a measurably slow CPU counts as weak here (this laptop reads 1 to 2, under 4x throttling 3.4 to 7): the wheel's governor then starts a step down. The prototype's
  // visible changes for phones and small CPUs (native scrolling instead of Lenis, no reveal tweens, a 30 fps ticker, the title rising as one piece, html.dv-weak) are
  // not switched on: they wait for the author's decision.
  const WEAK = CPU > 3;
  window.DVCPU = { cpu: +CPU.toFixed(1), cores: CORES, coarse: COARSE, weak: WEAK };
  let quiet = false;   // M1: a rebuild of the same page (the codex dial, a sync) does not replay its entrance
  const plain = () => quiet || reduced();
  const FPSQ = /[?&]fps=(\d+)/.exec(location.search), PAGE_FPS = FPSQ ? +FPSQ[1] : 60;   // the ticker never asks for more frames than this
  // the page rests a few seconds after the last input: endless decorative loops pause (CSS, html.dv-rest), the thread pulse waits, the ticker sleeps
  let sleepFrame = -1;   // the ticker's frame count when the page put it to sleep: if it has moved, GSAP woke itself (a tween was made)
  const rest = (() => {
    let last = performance.now(), on = false;
    const set = (v) => { if (v === on) return; on = v; root.classList.toggle("dv-rest", v); if (v) setTimeout(trySleep, 400); };
    const touch = () => { last = performance.now(); if (on) { set(false); if (window.DVAsleep) { window.DVAsleep = false; gs.ticker.wake(); } if (api.onWake) api.onWake(); } };
    ["pointermove", "pointerdown", "keydown", "wheel", "touchstart", "scroll", "resize", "hashchange", "popstate", "focus", "online"].forEach((t) => window.addEventListener(t, touch, { passive: true }));
    document.addEventListener("visibilitychange", touch);
    setInterval(() => {
      if (!on && performance.now() - last > 5000) set(true);
      if (on && gs) { if (window.DVAsleep && gs.ticker.frame !== sleepFrame) window.DVAsleep = false; if (!window.DVAsleep) trySleep(); }   // asleep again once whatever woke it is done
    }, 1000);
    const api = { get on() { return on; }, touch, onWake: null };
    return api;
  })();
  const reduced = () => reduceMQ.matches || root.classList.contains("dv-still");
  const WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen", "Twenty", "Twenty-one", "Twenty-two", "Twenty-three", "Twenty-four", "Twenty-five", "Twenty-six"];
  const DEVA = (n) => String(n).replace(/\d/g, (d) => "०१२३४५६७८९"[d]);
  const pad = (n) => String(n).padStart(2, "0");
  const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const $ = (s, el) => (el || document).querySelector(s);
  function rng(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function jagged(a, b, depth, rough, R) { let pts = [a, b]; for (let k = 0; k < depth; k++) { const next = [pts[0]]; for (let i = 0; i < pts.length - 1; i++) { const [px, py] = pts[i], [qx, qy] = pts[i + 1]; const dx = qx - px, dy = qy - py, len = Math.hypot(dx, dy) || 1, off = (R() - 0.5) * len * rough; next.push([(px + qx) / 2 - dy / len * off, (py + qy) / 2 + dx / len * off], pts[i + 1]); } pts = next; rough *= 0.92; } return pts; }

  // ---------- the reader's progress (kept apart from the live site) ----------
  const KEY = "divyarann-progress";
  let P = { read: {}, demo: 0 };
  try { P = Object.assign(P, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
  // reader accounts (the block near the end) hear of every change to what follows a reader between devices: chapters, bookmarks, text size, colours
  let synced = null;
  const changed = () => { if (synced) synced(); };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) {} changed(); };
  const fire = () => window.dispatchEvent(new CustomEvent("dvr:progress"));
  const DVR = window.DVR = {
    reached() { if (P.demo) return P.demo; let m = 0; for (const k in P.read) m = Math.max(m, +k); return Math.min(m, C.released); },
    isRead: (n) => !!P.read[n] || (P.demo >= n),
    markRead(n) { if (P.read[n]) return false; P.read[n] = Date.now(); P.demo = 0; save(); fire(); return true; },
    setReached(n) { P.read = {}; P.demo = 0; for (let i = 1; i <= n; i++) P.read[i] = 1; P.reset = Date.now(); save(); fire(); },   // set by hand: on another device it wins over what was read there before
    demo(n) { P.demo = n; save(); fire(); },
  };
  // the bookmark: one word in each chapter, kept as { chapter: { p: paragraph, o: where in it, w: the word, t: when } }
  const BKEY = "divyarann-bookmark";
  let BM = {}, BMG = {};   // BMG: when each chapter's bookmark was removed, so a removal reaches the reader's other devices
  try { BM = JSON.parse(localStorage.getItem(BKEY) || "{}") || {}; BMG = JSON.parse(localStorage.getItem("divyarann-bmgone") || "{}") || {}; } catch (e) {}
  const bmSave = () => { try { localStorage.setItem(BKEY, JSON.stringify(BM)); localStorage.setItem("divyarann-bmgone", JSON.stringify(BMG)); } catch (e) {} changed(); };
  // a bookmark left after the last chapter they finished is where they stopped reading
  const bmBack = () => { let last = 0, best = 0; for (const k in P.read) last = Math.max(last, +P.read[k] || 0); for (const k in BM) if (chap(+k) && BM[k].t > last && (!best || BM[k].t > BM[best].t)) best = +k; return best; };
  function updateCount() {
    const n = DVR.reached(), el = $("#litCount b"); if (el) el.textContent = pad(n);
    document.querySelectorAll("#litRing line").forEach((l, i) => l.classList.toggle("on", i < n));   // the bar's ring of eighteen ticks: one lit for every chapter read
    const a = $("#litCount"); if (a) a.setAttribute("aria-label", `${pad(n)} / 18 lit. Each chapter you read lights a point on the wheel. Open the chapters.`);
  }
  window.addEventListener("dvr:progress", updateCount);

  // ---------- pages ----------
  const chap = (n) => C.chapters.find((c) => c.n === n);
  const nextLine = () => (C.next ? (C.next.date ? `Chapter ${WORDS[C.next.n]} arrives ${C.next.date}.` : `Chapter ${WORDS[C.next.n]} is on its way.`) : "");
  // the countdown to the next chapter (8 November 2026, the author: early visitors should see when it opens): a live "opens in" beside the line above,
  // within a week of the moment (content.next.at); at the moment, "Opening now" for five minutes while the new build reaches the site, then a link
  // that reloads the page (target=_self: the router lets it through) so the reader gets the new content
  const cdAt = () => (C.next && C.next.at ? Date.parse(C.next.at) : 0);
  const cdText = (left, lc) => {
    if (left <= 0) return "";
    const s = Math.floor(left / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60, p2 = (v) => String(v).padStart(2, "0");
    return `${lc ? "opens" : "Opens"} in ${d ? d + (d === 1 ? " day " : " days ") : ""}${p2(h)}:${p2(m)}:${p2(x)}`;
  };
  const cd = (lc) => { const t = cdAt(), left = t - Date.now(); return t && left > -864e5 && left < 7 * 864e5 ? `<span class="cd" data-at="${t}"${lc ? ' data-lc="1"' : ""}>${esc(cdText(left, lc) || (lc ? "opening now" : "Opening now"))}</span>` : ""; };
  (() => {
    const tick = () => {
      if (document.hidden) return;
      document.querySelectorAll(".cd").forEach((el) => {
        const left = +el.dataset.at - Date.now(), lc = !!el.dataset.lc, txt = cdText(left, lc), now = lc ? "opening now" : "Opening now";
        if (txt) { if (el.textContent !== txt) el.textContent = txt; return; }
        if (left > -3e5) { if (el.textContent !== now) el.textContent = now; return; }
        if (!el.querySelector("a")) el.innerHTML = `<a href="/read/${C.next.n}/" target="_self">Out now · open it</a>`;
      });
    };
    setInterval(tick, 1000); document.addEventListener("visibilitychange", tick);
  })();
  // read ahead and support (website/config.json early_access and support): nothing at all until they have an address. Supporters read new chapters early
  const ahead = () => {
    const e = C.early, s = C.support; if (!e && !s) return "";
    return `<div class="ahead">${e ? `<p class="u-k">Read ahead</p><p class="fine">Supporters read new chapters before they open here.</p>` : `<p class="u-k">Support the book</p>`}
      <p class="ahead-links">${e ? `<a class="cta" href="${esc(e.url)}" rel="noopener">${esc(e.label || "Read ahead")}</a>` : ""}${s ? `<a class="cta ghost" href="${esc(s.url)}" rel="noopener">${esc(s.label || "Support the author")}</a>` : ""}</p></div>`;
  };
  const foot = () => `<footer class="foot"><div class="foot-in"><p>© ${C.year || new Date().getFullYear()} ${esc(C.author)}. All rights reserved.</p>
      <p>Divyarann is a work of fiction. This is the draft web edition of Book One: chapters may be revised, and this edition may be withdrawn when the book is published. Please share the link rather than reposting chapters elsewhere.</p>
      <p class="foot-links"><a href="/guide/">How to read here</a><a href="/about/">About and privacy</a><a href="/author/">About the author</a><a href="/disclaimer/">Disclaimer</a><a href="mailto:hello@divyarann.com">hello@divyarann.com</a>${C.support ? `<a href="${esc(C.support.url)}" rel="noopener">${esc(C.support.label || "Support the author")}</a>` : ""}${C.instagram ? `<a href="${esc(C.instagram)}" rel="noopener">Instagram</a>` : ""}<a href="/feed.xml">RSS</a></p></div></footer>`;
  // the chapter-email form, wherever it stands; data-where names the place for the counter (week one of the reader-growth plan, 12 November 2026)
  const signupForm = (where) => { const nl = C.newsletter; return nl ? `<form class="follow-form" data-where="${where}" action="${esc(nl.action)}" method="post"><label class="visually-hidden" for="em-${where}">Email address</label><input id="em-${where}" type="email" name="${esc(nl.field)}" placeholder="Your email" autocomplete="email" enterkeyhint="send" autocapitalize="none" spellcheck="false" required><button type="submit">Get each chapter</button></form>
      <p class="fine">One email when a chapter is released, nothing else. The list is kept by Kit, the mail service; every email has a one-click unsubscribe.</p>` : ""; };
  const subscribed = () => { try { return !!localStorage.getItem("divyarann-subscribed"); } catch (e) { return false; } };
  const follow = () => {
    const insta = C.instagram, handle = insta ? insta.replace(/\/+$/, "").split("/").pop() : "";
    return `<section class="section follow"><h2>Be told when the next tear opens</h2>
      <p class="follow-lead">${esc(C.nextLead || "")}</p>
      ${signupForm("home")}
      <p class="follow-links">${insta ? `<a href="${esc(insta)}" rel="noopener">Instagram @${esc(handle)}</a>` : ""}<a href="/feed.xml">RSS feed</a></p>${ahead()}</section>`;
  };

  function home() {
    const r = DVR.reached();
    const begin = r >= C.released ? 1 : r + 1;
    const nextN = r >= C.released ? 0 : r + 1;
    const back = bmBack();
    const rows = C.chapters.map((c) => `
      <li class="ix-row${DVR.isRead(c.n) ? " is-read" : ""}${c.n === nextN ? " is-next" : ""}" data-n="${c.n}"><a class="ix-link" href="/read/${c.n}/">
        <span class="ix-side ix-l"><span class="ix-t">${esc(c.title)}</span><span class="ix-g">${esc(c.gloss)}</span></span>
        <span class="ix-node"><span class="ix-no" lang="hi">${DEVA(pad(c.n))}</span></span>
        <span class="ix-side ix-r"><span class="ix-meta">${DVR.isRead(c.n) ? "Lit" : c.n === nextN ? (r ? "Next" : "Begin") + " · " + c.minutes + " min" : c.minutes + " min"}</span><span class="ix-teaser">${esc(c.teaser)}</span></span></a></li>`).join("");
    const locked = C.next ? `<li class="ix-row is-locked"><span class="ix-link"><span class="ix-side ix-l"><span class="ix-t">Sealed</span></span><span class="ix-node"><span class="ix-no" lang="hi">${DEVA(pad(C.next.n))}</span></span><span class="ix-side ix-r"><span class="ix-meta">Soon${C.early ? ` · <a href="${esc(C.early.url)}" rel="noopener">${esc(C.early.label || "Read ahead")}</a>` : ""}</span><span class="ix-teaser">${esc(nextLine())}${cd()}</span></span></span></li>` : "";
    return `
      <div class="torn" id="torn"><svg class="thread" id="thread" aria-hidden="true"></svg><svg class="thread thread-pulse" id="threadPulse" aria-hidden="true"></svg>
      <section class="hero" data-gl="hero">
        <div class="hero-wheel" data-wheel>${fallbackWheel()}</div>
        <div class="hero-type">
          <div class="hero-sub"><p class="title-deva" lang="hi">दिव्यारण</p></div>
          <h1 class="title" aria-label="Divyarann">${"Divyarann".split("").map((ch, i) => `<span style="--i:${i}" aria-hidden="true">${ch}</span>`).join("")}</h1>
        </div>
      </section>
      <section class="section premise" data-scene="hero">
        <p class="premise-text" data-lines data-hush>${esc(C.lede)}</p>
        <div class="cta-row" data-hush><a class="cta" href="/read/${back || begin}/">${back ? "Your bookmark, Chapter " + WORDS[back] : r === 0 ? "Begin Chapter One" : r >= C.released ? "Read again from Chapter One" : "Continue with Chapter " + WORDS[begin]}</a><a class="cta ghost" href="/read/">All chapters</a></div>
        <p class="guide-line" data-hush>New here? <a href="/guide/">How to read here</a></p>
        ${cd() ? `<p class="cd-line" data-hush>Chapter ${WORDS[C.next.n]}${C.next.title ? ", " + esc(C.next.title) + "," : ""}${cd(true)}</p>` : ""}
        <p class="nogl-note fine" style="margin-top:28px">The sky would not open on this device. The story is all here.</p>
      </section>
      <section class="section index" data-scene="index">
        <header class="sec-head" data-hush><p class="kicker"><span>${C.released} of 26 chapters out</span></p><h2>The chapters</h2></header>
        <ol class="ix">${rows}${locked}</ol>
      </section></div>
      <section class="section four" data-scene="four">
        <header class="sec-head"><h2>Four ordinary people</h2></header>
        <div class="four-grid">${C.cards.map((k) => `<a class="four-card" href="/codex/"><span class="four-name">${esc(k.name)}</span><span class="four-line">${esc(k.line)}</span></a>`).join("")}</div>
      </section>
      ${follow()}${foot()}`;
  }

  function contents() {
    return `
      <section class="page-head"><p class="kicker"><span>${C.released} chapters out</span></p><h1 class="page-title">Chapters</h1>
        <p class="page-lede">Each is titled with one Sanskrit word. A point on the wheel lights for every chapter you read.</p></section>
      <ol class="toc">${C.prologue ? `
        <li class="toc-row is-prologue${DVR.isRead(1) ? " is-read" : ""}"><a href="/read/1/">
          <span class="toc-n">${esc(C.prologue.label)}</span><span class="toc-t">${esc(C.prologue.title)}</span>${C.prologue.deva ? `<span class="toc-d" lang="sa">${esc(C.prologue.deva)}</span>` : ""}
          <span class="toc-s">${esc(C.prologue.line || "")}</span><span class="toc-m">Opens Chapter One · ${C.prologue.minutes} min</span></a></li>` : ""}${C.chapters.map((c) => `
        <li class="toc-row${DVR.isRead(c.n) ? " is-read" : ""}" data-n="${c.n}"><a href="/read/${c.n}/">
          <span class="toc-n">Chapter ${WORDS[c.n]}</span><span class="toc-t">${esc(c.title)}</span><span class="toc-d" lang="hi">${esc(c.deva)}</span>
          <span class="toc-s">${esc(DVR.isRead(c.n) ? c.summary : (c.teaser || ""))}</span><span class="toc-m">${esc(c.pov)} · ${c.minutes} min${DVR.isRead(c.n) ? " · lit" : ""}${BM[c.n] ? " · bookmarked" : ""}</span></a></li>`).join("")}
        ${C.next ? `<li class="toc-row is-locked"><span><span class="toc-n">Chapter ${WORDS[C.next.n]}</span><span class="toc-t">Sealed</span><span class="toc-s">${esc(nextLine())}${cd()}</span></span></li>` : ""}
      </ol>${follow()}${foot()}`;
  }

  function reader(n) {
    const c = chap(n); if (!c) return contents();
    const prev = chap(n - 1), next = chap(n + 1);
    const newCodex = C.codex.filter((e) => e.ch === n), newWords = C.glossary.filter((g) => g.ch === n);
    // the email is asked for at the end of Chapter One and of the latest chapter, where a reader most wants the next one; it takes the place of the sign-in line there
    const ask = !!C.newsletter && (n === 1 || !next) && !subscribed();
    const pro = n === 1 && C.prologue;   // the Prologue (approved 8 November 2026) opens Chapter One's page, above its card; the reading line and the bookmark stay on the chapter's own text
    return `${pro ? `
      <section class="prologue" aria-label="${esc(pro.label)}">
        <header class="ch-card is-prologue">
          <p class="kicker"><span>${esc(pro.label)}</span><span>${pro.minutes} min read</span></p>
          <h2 class="ch-title">${esc(pro.title)}</h2>${pro.deva ? `
          <p class="ch-deva" lang="sa">${esc(pro.deva)}</p>` : ""}
        </header>
        <div class="prose">${pro.html}</div>
      </section>` : ""}
      <article class="chapter" data-n="${n}">
        <header class="ch-card">
          <p class="kicker"><span>Chapter ${WORDS[n]}</span><span>${esc(c.pov)}</span><span>${c.minutes} min read</span></p>
          <h1 class="ch-title">${esc(c.title)}</h1>
          <p class="ch-deva" lang="sa">${esc(c.deva)}</p>
          <p class="ch-gloss">${esc(c.gloss)}</p>
        </header>
        <div class="prose" id="prose">${c.html}</div>
        <footer class="ch-end" id="chEnd">
          <p class="end-mark" aria-hidden="true">✦</p>
          <p class="kicker"><span>End of Chapter ${WORDS[n]}</span></p>
          <div class="unlock">
            ${newCodex.length ? `<div><p class="u-k">Opened in your codex</p><ul>${newCodex.slice(0, 8).map((e) => `<li><b>${esc(e.name)}.</b> ${esc(e.text)}</li>`).join("")}</ul></div>` : ""}
            ${newWords.length ? `<div><p class="u-k">Words from this chapter</p><p class="u-words">${newWords.map((g) => esc(g.term)).join(" · ")}</p></div>` : ""}
          </div>
          <div class="ch-next">${next ? `<span class="kicker"><span>Next</span><span>Chapter ${WORDS[n + 1]}</span></span><a href="/read/${n + 1}/">${esc(next.title)}</a>` : `<span class="fine">${esc(nextLine())}${cd()}</span>`}
            ${prev ? `<a class="ch-prev" href="/read/${n - 1}/">← ${esc(prev.title)}</a>` : ""}</div>
          ${ask ? `<div class="ch-ask"><p class="u-k">The next chapter, by email</p><p class="ch-ask-t">One email each Sunday when a new chapter opens.${C.next ? ` ${esc(nextLine())}` : ""}</p>${signupForm("ch" + n)}</div>` : acct.nudge()}
          ${next ? "" : ahead()}
        </footer>
      </article>${foot()}`;
  }

  function codex() {
    const r = DVR.reached(), shown = Math.min(r, C.released);
    const dial = Array.from({ length: C.released + 1 }, (_, i) => `<button type="button" data-set="${i}" aria-pressed="${i === shown}" aria-label="I have read ${i ? "up to Chapter " + WORDS[i] : "nothing yet"}" title="${i ? "Chapter " + WORDS[i] : "Nothing read yet"}" lang="hi">${DEVA(i)}</button>`).join("");
    const cards = C.cards.map((k) => {
      const facts = k.facts.filter((f) => f.ch <= shown);
      return `<article class="card"><p class="kicker"><span>${facts.length} of ${k.facts.length} known</span></p><h3>${esc(k.name)}</h3><p class="card-line">${esc(k.line)}</p>
        ${facts.length ? `<ul class="facts">${facts.map((f) => `<li><span>Ch. ${f.ch}</span>${esc(f.text)}</li>`).join("")}</ul>` : `<p class="sealed-note">Sealed until Chapter ${WORDS[k.ch]}</p>`}</article>`;
    }).join("");
    const kinds = [["person", "People"], ["place", "Places"], ["thing", "Things"], ["sign", "Signs"]];
    const groups = kinds.map(([k, label]) => {
      const items = C.codex.filter((e) => e.kind === k); if (!items.length) return "";
      return `<div><h3>${label}</h3><dl>${items.map((e) => e.ch <= shown ? `<dt>${esc(e.name)}</dt><dd>${esc(e.text)}${e.id === "black-bow" ? ` <a class="cx-go" href="/powers/void-bow/">See it, and draw it →</a>` : ""}</dd>` : `<dt class="is-sealed">Sealed until Chapter ${WORDS[e.ch]}</dt><dd class="is-sealed">Opens when you read it.</dd>`).join("")}</dl></div>`;
    }).join("");
    return `
      <section class="page-head"><p class="kicker"><span>${shown} of ${C.released} chapters read</span></p><h1 class="page-title">Codex</h1>
        <p class="page-lede">Everything here opens as you read: the four, the places, the signs. Reading on another device? Set where you are.</p>
        <div class="dial" role="group" aria-label="Where you are in the book"><span class="dial-k">Read up to</span><span class="dial-b">${dial}</span><span class="dial-now" aria-live="polite">${shown ? "Chapter " + WORDS[shown] : "Nothing yet"}</span></div></section>
      <h2 class="visually-hidden">The four</h2><section class="cards">${cards}</section>
      <section class="section"><header class="sec-head"><h2>The map</h2></header><div class="map" id="map"></div></section>
      <h2 class="visually-hidden">Index</h2><section class="cx">${groups}</section>${foot()}`;
  }

  function story() {
    const r = DVR.reached();
    const beats = (C.premise.match(/[^.!?]+[.!?]+/g) || [C.premise]).map((s) => `<p class="beat" data-beat>${esc(s.trim())}</p>`).join("");
    return `
      <section class="page-head"><h1 class="page-title">The Story</h1></section>
      <section class="beats">${beats}</section>
      <h2 class="visually-hidden">The trilogy</h2><section class="trilogy"><div class="book"><p class="kicker"><span>Book One</span><span>being written</span></p><h3>Vinash <span lang="hi">विनाश</span></h3><p>The beginning of the crisis. Four people awaken under the Dwarka tear, lose people they promised to save, and learn what their power costs.</p></div>
        <div class="book later"><p class="kicker"><span>Books Two and Three</span></p><h3>Sealed</h3><p>They open when Book One ends.</p></div></section>
      <h2 class="visually-hidden">Chapter by chapter</h2><ol class="sums">${C.chapters.map((c) => `<li class="${c.n <= r ? "" : "is-veiled"}"><p class="kicker"><span>Chapter ${WORDS[c.n]}</span><span>${esc(c.pov)}</span></p><h3>${esc(c.title)} <span lang="sa">${esc(c.deva)}</span></h3><p>${c.n <= r ? esc(c.summary) : "Read Chapter " + WORDS[c.n] + " to unveil this."}</p></li>`).join("")}</ol>${foot()}`;
  }
  // the disclaimer and the author's page: their paragraphs come from tools/site_v2/disclaimer.md and author.md (already escaped by the build)
  const paras = (ps) => (ps || []).map((p) => (p.v ? `<p class="verse" lang="sa">${p.t}</p>` : p.h ? `<h2>${p.t}</h2>` : `<p>${p.t.replace("{year}", new Date().getFullYear())}</p>`)).join("");
  // How to read here (8 November 2026, the author: a place that tells readers how the bookmark works and how the site grows): its paragraphs come from
  // tools/site_v2/guide.md; the next chapter's line and the email sign-up close it
  const guide = () => `<section class="page-head"><h1 class="page-title">How to read here</h1></section>
      <section class="about guide">${paras(C.guide || [])}<h2>New chapters</h2><p>${esc(C.nextLead || "")}${cd()}</p></section>${follow()}${foot()}`;
  const disclaimer = () => `<section class="page-head"><h1 class="page-title">A work of fiction</h1></section>
      <section class="about">${paras(C.disclaimer)}</section>${foot()}`;
  const author = () => `<section class="page-head"><h1 class="page-title">${esc(C.authorFull || C.author)}</h1></section>
      <section class="about">${paras(C.authorBio) || "<p>A few words from the author are on their way.</p>"}<p>Write to hello@divyarann.com.</p></section>${foot()}`;
  const sealedPage = (kick, title, line) => `<section class="page-head sealed-page">${kick ? `<p class="kicker"><span>${kick}</span></p>` : ""}<h1 class="page-title">${title}</h1><p class="page-lede">${line}</p><p class="sealed-line">${esc(nextLine())}${cd()}</p></section>${foot()}`;
  // ---------- Powers (/powers/): the bow's own page opens here for a reader who has read Chapter Eight (3 December 2026, the author: it belongs under Powers) ----------
  function powers() {
    const r = DVR.reached(), lede = "One energy, latent in everyone, answering what a person is actually resolved to do." + (r < 7 ? " Nobody has awakened yet." : "");
    if (C.released < 8 || r < 8) return sealedPage("", "Powers", esc(lede)).replace('<p class="sealed-line">', '<p class="sealed-line">Sealed until Chapter Eight. ');
    const bow = (C.codex || []).find((e) => e.id === "black-bow") || { name: "The Void Bow", text: "" };
    return `<section class="page-head"><h1 class="page-title">Powers</h1><p class="page-lede">${esc(lede)}</p></section>
      <section class="power"><a class="power-art" href="/powers/void-bow/" aria-hidden="true" tabindex="-1"><img src="/powers/void-bow/void-bow-art.webp" alt="" loading="lazy" decoding="async"></a>
        <div class="power-text"><p class="kicker"><span>Samyukt · Chapter Eight</span></p><h2>${esc(bow.name)}</h2><p>${esc(bow.text)}</p>
        <p><a class="cta" href="/powers/void-bow/">See it, and draw it</a></p></div></section>${foot()}`;
  }

  // ---------- the Seven Tears atlas (/tears/) ----------
  // Dwarka at night opens from Chapter One (the city view, atlas city.js: our own map of the sector grid, the places the author has pinned and the characters' journeys); the globe (atlas.js, the stations
  // and the seven concentrations) opens from Chapter Two, with a way down into Dwarka. Since 29 October the page opens any of seven cities: Dwarka's tear is marked from Chapter Six and the other six cities
  // (each its own config and city file, src/city/<id>.json) open from their own chapter, each from its marker on the globe or from /tears/#<id>. The build writes into C.atlas, C.city and C.cities only what the
  // released chapters give, and the page shows what the reader has reached. The three.js code is fetched only when this page mounts and is taken down when it is left (pageLeave); a city's file is fetched only
  // when that city is opened; the lists, the cards and the plain fallback are here.
  const dwarkaId = () => ((C.city || {}).config || {}).id || "dwarka";
  const cityBlock = (id) => (C.city && id === dwarkaId() ? C.city : ((C.cities || {})[id] || null));
  const tearUp = (id) => { const B = cityBlock(id), t = B && B.config && B.config.tear; return !!(t && t.placed !== false && t.crack !== false && DVR.reached() >= (t.ch || 99)); };   // its crack in the sky is drawn
  const cityIdOf = (f) => String(f.id).replace(/^city-/, "");
  const tearsOpen = () => { const A = C.atlas, r = DVR.reached(); return A && A.features ? A.features.filter((f) => f.ch <= r).map((f) => (f.tear && (f.tearCh || 0) > r ? (({ tear, ...g }) => g)(f) : f)) : []; };
  const tearsFill = (s, o) => String(s).replace(/\{(\w+)\}/g, (m, k) => (k in o ? o[k] : m));
  const tearsWords = () => (C.atlas.copy.tears || {});
  const cityWords = (id) => ((C.atlas.copy.cities || {})[id] || {});
  const cityMetaOf = (f) => {   // "Country · Tear · Chapter N": where it is, and that a tear has opened there (a draft position says so)
    const A = C.atlas, T = tearsWords(), id = cityIdOf(f), base = id === dwarkaId() ? A.copy.city.globeMeta : cityWords(id).place;
    const tear = f.tear ? (f.tear.draft ? T.metaDraft : tearsFill(T.meta, { chapter: WORDS[f.tearCh || f.ch] })) : "";
    return [base, tear].filter(Boolean).join(" · ");
  };
  const tearsMeta = (f) => { const m = C.atlas.copy.meta; return f.kind === "city" ? cityMetaOf(f) : [f.uncertain ? m.uncertain : m[f.kind], tearsFill(m.chapter, { chapter: WORDS[f.ch] })].join(" · "); };
  const cityOpen = () => {
    const K = C.city, r = DVR.reached(); if (!K) return null;
    // an event layer's events and the marks they leave (C.city.events, Dwarka's only), cut to the chapters the reader has reached; a mark whose place does not ship is listed with the places, small and without a beam
    // 5 November: the figures and the aircraft are cut to the reader's chapter too, and they or a damage stage the reader has reached start the layer by themselves (before, only events or marks
    // did, so a reader before the column's chapters had none of the approved figures, aircraft or damage)
    const E = K.events, ev = E ? { ...E, list: E.list.filter((e) => e.ch <= r), marks: E.marks.filter((m) => m.ch <= r), figures: (E.figures || []).filter((f) => f.ch <= r), air: (E.air || []).filter((a) => a.ch <= r) } : null;
    const any = ev && (ev.list.length || ev.marks.length || ev.figures.length || ev.air.length || ((E.damage && E.damage.stages) || []).some((s) => s.ch <= r));
    const extra = E ? E.places.filter((p) => p.ch <= r).map((p) => ({ ...p, cls: "is-trace", beam: false })) : [];
    return { places: K.places.filter((p) => p.ch <= r).concat(extra), paths: K.paths.filter((p) => p.ch <= r), chars: K.characters.filter((c) => c.ch <= r), events: any ? ev : null };
  };
  const cityCopy = () => C.atlas.copy.city;
  // The city's file and code are asked for as soon as the page is made (a Chapter One reader's page opens on the city, and so does #<id>), in step with each other instead of one after the other: the file
  // does not wait for three.js to load and run, and the libraries' own chain (city.js, then three.js, then its core) is flattened with modulepreload. Nothing here runs before the page's first paint
  // has what it needs: these are only requests, and the post stack and the ambient occlusion are fetched later still, by the module, after its first frame. Only the city that opens first is asked for.
  // 29 October: a city chosen on the globe (its card shown) is asked for too, so that "Fly down" finds it on hand (a newer choice replaces an older one; a reader who asked the browser to save data is not)
  let cityPrime = null;
  const saveData = () => { const c = navigator.connection; return !!(c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ""))); };
  function primeCity(id) {
    const K = cityBlock(id), M = C.city && C.city.module;
    if ((cityPrime && cityPrime.id === id) || !K || !M || typeof DecompressionStream !== "function" || !window.WebGL2RenderingContext) return;
    cityPrime = { id, file: fetch(K.file).catch(() => null) };
    let im = {}; try { im = JSON.parse(document.querySelector('script[type="importmap"][data-atlas]').textContent).imports || {}; } catch (e) {}
    const core = Object.keys(im).find((k) => /\/three\.core\.js$/.test(k));
    const lay = id === dwarkaId() && (cityOpen() || {}).events ? (C.city.layers || []).map((m) => M.replace("city.js", m)) : [];   // Dwarka's event layer's module, when the reader has reached its events
    [M, M.replace("city.js", "city_data.js"), M.replace("city.js", "city_shaders.js"), ...lay, im.three, core && im[core], im["three/addons/controls/OrbitControls.js"]].filter(Boolean).forEach((href) => {
      const l = document.createElement("link"); l.rel = "modulepreload"; l.href = href; document.head.appendChild(l);
    });
  }
  const takeCityFile = (id) => { const f = cityPrime && cityPrime.id === id ? cityPrime.file : null; if (f) cityPrime.file = null; return f || undefined; };   // used once: a second visit reads the browser's cache

  /* ---------- what the device can afford (29 October): one class for the globe and the city ----------
     strong: a discrete GPU, six cores or more and a CPU the site does not call weak (the look as it was: the globe's tile detail 3, the city's high tier); mid: an integrated GPU (Intel, AMD's APU
     graphics, Apple's in Safari) or a weak CPU on a computer (detail 4, the city's mid tier, a lower pixel ratio); phone: a touch screen or a small one (as before: detail 4.5, no post); low: software
     rendering, a phone with a weak CPU, little memory or four cores, a very slow CPU, or the site's own governor already two steps down (detail 6 at one device pixel per CSS pixel, no post).
     The GPU's name comes from the WebGL check below (no context of its own). ?dev=strong|mid|phone|low forces a class, for measuring. */
  let gpuName = null, devClass = null;
  function deviceClass() {      // decided once, when the first map opens (the site's governor level is read then: later it rises with the maps' own loading, and a city opened mid-dive got the lightest tier)
    if (devClass) return devClass;
    const q = new URLSearchParams(location.search).get("dev"), gpu = gpuName || "", cpu = window.DVCPU || {}, gov = window.DVPerf || {};
    const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 8;
    const phone = matchMedia("(pointer: coarse)").matches || (navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 820);     // a touch screen (Samsung's count as a fine pointer: audit city-3), not a small window (31 October: a laptop's browser under 700 px tall counted as a phone)
    const soft = /swiftshader|basic render|llvmpipe|software/i.test(gpu);
    const discrete = /nvidia|geforce|quadro|rtx|gtx|radeon rx|radeon pro|apple m\d|arc\(tm\) a|arc a\d/i.test(gpu);
    const slow = (cpu.cpu || 0) > 8 || (gov.lv || 0) >= 2;
    let cls = soft || slow ? "low" : phone ? (cpu.weak || mem <= 3 || cores <= 4 ? "low" : "phone") : discrete && !cpu.weak && cores >= 6 ? "strong" : "mid";
    if (["strong", "mid", "phone", "low"].includes(q)) cls = q;
    return (devClass = { cls, gpu, phone, cpu: cpu.cpu || 0, cores, mem, level: gov.lv || 0 });
  }

  /* ---------- the seamless entry (29 October): one continuous move between the globe and a city ----------
     The plans (divePlan, climbPlan: the path, its timing, the gate, the blur) are in atlas.js, which only /tears/ loads; the page below runs them (dive, toGlobe). */
  const wait = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
  // which city the address names (#dwarka, or another city's id), if the reader has reached it: Dwarka opens from Chapter One, the others when their marker has opened on the globe
  const hashCity = (feats) => { let h = ""; try { h = decodeURIComponent(location.hash.replace(/^#/, "")); } catch (e) {} return h && (h === dwarkaId() || (feats || tearsOpen()).some((f) => f.kind === "city" && cityIdOf(f) === h)) ? h : ""; };
  function tearsPage() {
    const A = C.atlas, K = C.city, cc = A && A.copy && A.copy.city, r = Math.min(DVR.reached(), C.released);
    if (!A || !K || !cc) {   // a build without the city: the earlier page (the globe from Chapter Two)
      const feats0 = tearsOpen();
      if (!feats0.length) return sealedPage("", "The Seven Tears", "The sky has not opened yet. This atlas fills in as the story reaches the tears.");
    }
    if (K && r < 1) return sealedPage("", "The Seven Tears", esc(cc.sealed));
    const open = tearsOpen(), T = tearsWords();
    const feats = open.filter((f) => f.kind !== "city"), hasGlobe = open.length > 0, cityF = open.find((f) => f.kind === "city" && cityIdOf(f) === dwarkaId());
    const tearFs = open.filter((f) => f.kind === "city" && f !== cityF);
    const glyph = (f) => `<i class="tl-glyph ${f.kind === "station" ? "is-station" : "is-conc" + (f.uncertain ? " is-faint" : "")}" aria-hidden="true"></i>`;
    const group = (k) => {
      const fs = feats.filter((f) => f.kind === k); if (!fs.length) return "";
      return `<div><h2 class="u-k tl-group">${esc(A.copy.groups[k])}</h2><ul class="tl-list" aria-label="${esc(A.copy.groups[k])}">${fs.map((f) => `<li><button type="button" class="tl-item" data-id="${esc(f.id)}" aria-pressed="false">${glyph(f)}<span class="tl-name">${esc(f.name)}</span><span class="tl-meta">${esc(tearsMeta(f))}</span></button><p class="tl-text">${esc(f.text)}</p></li>`).join("")}</ul></div>`;
    };
    const cityGlyph = (f) => `<i class="tl-glyph is-city${f.tear ? " is-tear" + (f.tear.draft ? " is-draft" : "") : ""}" aria-hidden="true"></i>`;
    const cityItem = (f) => `<li><button type="button" class="tl-item" data-id="${esc(f.id)}" aria-pressed="false">${cityGlyph(f)}<span class="tl-name">${esc(f.name)}</span><span class="tl-meta">${esc(tearsMeta(f))}</span></button><p class="tl-text">${esc(f.text)}</p></li>`;
    const legend = [["station", feats.some((f) => f.kind === "station"), { kind: "station" }], ["concentration", feats.some((f) => f.kind === "concentration"), { kind: "concentration" }],
      ["uncertain", feats.some((f) => f.uncertain), { kind: "concentration", uncertain: true }]].filter((l) => l[1]).map((l) => `<li>${glyph(l[2])}${esc(A.copy.legend[l[0]])}</li>`).join("")
      + (open.some((f) => f.tear) && T.legend ? `<li><i class="tl-glyph is-city is-tear" aria-hidden="true"></i>${esc(T.legend)}</li>` : "") + (open.some((f) => f.tear && f.tear.draft) && T.legendDraft ? `<li><i class="tl-glyph is-city is-tear is-draft" aria-hidden="true"></i>${esc(T.legendDraft)}</li>` : "");
    const lede = (cc.ledes.filter((l) => l.from <= r).pop() || {}).text || "";
    const globeSide = hasGlobe ? `<div class="side-globe"><div class="atlas-tools"><p class="atlas-hint fine">${esc(A.copy.hint)}</p><ul class="atlas-legend fine" aria-label="Key">${legend}</ul><p><button type="button" class="cta" id="atlasHome">${esc(A.copy.home)}</button></p></div>${cityF ? `<div><h2 class="u-k tl-group">${esc(cc.globeName)}</h2><ul class="tl-list">${cityItem(cityF)}</ul></div>` : ""}${tearFs.length ? `<div><h2 class="u-k tl-group">${esc(T.group || "")}</h2><ul class="tl-list" aria-label="${esc(T.group || "")}">${tearFs.map(cityItem).join("")}</ul></div>` : ""}${group("station")}${group("concentration")}</div>` : "";
    const o = cityOpen();
    const startId = hashCity(open) || (!hasGlobe ? dwarkaId() : "");
    if (K && K.module && startId) primeCity(startId);
    const chapters = [...new Set(o.paths.map((p) => p.ch).concat(o.events ? o.events.list.map((e) => e.ch) : []))].sort((a, b) => a - b);   // a chapter replays its journeys, its events, or both
    const cityMeta = (p) => tearsFill(cc.placeMeta, { chapter: WORDS[p.ch] });
    const hideIf = (id) => (startId && startId !== id ? " hidden" : "");
    const citySide = `<div class="side-city" data-city="${esc(dwarkaId())}"${hideIf(dwarkaId())}>
        <div class="atlas-tools"><p class="atlas-hint fine">${esc(cc.hint)}</p>${cc.keys ? `<p class="atlas-hint fine is-keys">${esc(cc.keys)}</p>` : ""}<p class="atlas-btns"><button type="button" class="cta" id="cityHome">${esc(cc.home)}</button>${cc.lookUp && tearUp(dwarkaId()) ? `<button type="button" class="cta city-tear" data-city="${esc(dwarkaId())}">${esc(cc.lookUp)}</button>` : ""}${hasGlobe ? `<button type="button" class="cta" id="cityGlobe">${esc(cc.toGlobe)}</button>` : ""}</p>${!hasGlobe ? `<p class="atlas-hint fine">${esc(cc.globeSealed)}</p>` : ""}</div>
        ${o.chars.length && o.paths.length ? `<div><h2 class="u-k tl-group">${esc(cc.charactersTitle)}</h2><ul class="city-chars" aria-label="${esc(cc.charactersTitle)}">${o.chars.map((c, i) => `<li><button type="button" class="city-char" data-id="${esc(c.id)}" aria-pressed="true"><i class="city-sw" data-i="${i}" aria-hidden="true"></i><span>${esc(c.name)}</span></button></li>`).join("")}</ul></div>` : ""}
        ${chapters.length ? `<div><h2 class="u-k tl-group">${esc(cc.chapterTitle)}</h2><div class="city-chips" role="group" aria-label="${esc(cc.chapterTitle)}"><button type="button" class="city-chip" data-ch="0" aria-pressed="true">${esc(cc.all)}</button>${chapters.map((n) => `<button type="button" class="city-chip" data-ch="${n}" aria-pressed="false">${esc(tearsFill(cc.chapterChip, { chapter: WORDS[n] }))}</button>`).join("")}</div></div>` : ""}
        <div><h2 class="u-k tl-group">${esc(cc.placesTitle)}</h2>${o.places.length ? `<ul class="tl-list city-places" aria-label="${esc(cc.placesTitle)}">${o.places.map((p) => `<li><button type="button" class="tl-item" data-place="${esc(p.id)}" aria-pressed="false"><i class="tl-glyph is-place${p.cls ? " " + esc(p.cls) : ""}" aria-hidden="true"></i><span class="tl-name">${esc(p.name)}</span><span class="tl-meta">${esc(cityMeta(p))}</span></button><p class="tl-text">${esc(p.text)}</p></li>`).join("")}</ul>` : `<p class="atlas-hint fine">${esc(cc.nothingYet)}</p>`}</div>
        ${o.paths.length ? `<div class="city-lines"><h2 class="u-k tl-group">${esc(cc.trailsTitle)}</h2><ul class="tl-list city-journeys">${o.paths.map((p) => `<li><p class="tl-text"><strong>${esc((K.characters.find((c) => c.id === p.character) || {}).name || "")}</strong> ${esc(p.line)}</p></li>`).join("")}</ul></div>` : ""}
        ${o.events && o.events.list.length ? `<div class="city-lines city-ev-lines"><h2 class="u-k tl-group">${esc(cc.eventsTitle || "")}</h2>${o.events.list.map((ev) => `<p class="u-k">${esc(tearsFill(cc.chapterChip, { chapter: WORDS[ev.ch] }))}</p><ul class="tl-list">${(ev.captions || []).map((c) => `<li><p class="tl-text">${esc(c.text)}</p></li>`).join("")}</ul>`).join("")}</div>` : ""}</div>`;
    // the other cities: no places or journeys (the story pins none there), a way home, a way back to the globe, and the names on their maps
    const geoSide = tearFs.filter((f) => cityBlock(cityIdOf(f))).map((f) => {
      const id = cityIdOf(f), B = cityBlock(id), words = cityWords(id), labs = (B.config.labels || []).filter((l) => (words.labels || {})[l.id]);
      return `<div class="side-city side-geo" data-city="${esc(id)}"${hideIf(id)}>
        <div class="atlas-tools"><p class="atlas-hint fine">${esc(T.hint || cc.hint)}</p>${cc.keys ? `<p class="atlas-hint fine is-keys">${esc(cc.keys)}</p>` : ""}<p class="atlas-btns"><button type="button" class="cta city-home" data-city="${esc(id)}">${esc(cc.home)}</button>${cc.lookUp && tearUp(id) ? `<button type="button" class="cta city-tear" data-city="${esc(id)}">${esc(cc.lookUp)}</button>` : ""}<button type="button" class="cta city-globe" data-city="${esc(id)}">${esc(cc.toGlobe)}</button></p>${f.tear && f.tear.draft && T.draftNote ? `<p class="atlas-hint fine">${esc(T.draftNote)}</p>` : ""}</div>
        ${labs.length ? `<div><h2 class="u-k tl-group">${esc(T.onMapTitle || "")}</h2><ul class="tl-list city-geo" aria-label="${esc(T.onMapTitle || "")}">${labs.map((l) => `<li><button type="button" class="tl-item" data-geo="${esc(l.id)}" data-city="${esc(id)}" aria-pressed="false"><i class="tl-glyph is-place" aria-hidden="true"></i><span class="tl-name">${esc(words.labels[l.id])}</span><span class="tl-meta">${esc((T.kinds || {})[l.kind] || "")}</span></button></li>`).join("")}</ul></div>` : ""}</div>`;
    }).join("");
    return `<section class="atlas" data-mode="${hasGlobe ? "globe" : "city"}" data-globe="${hasGlobe ? 1 : 0}" data-city="${esc(startId || dwarkaId())}">
      <header class="atlas-head"><p class="kicker"><span>${esc(tearsFill(A.copy.kicker, { chapter: WORDS[r] }))}</span></p><h1 class="page-title">The Seven Tears</h1><p class="page-lede">${esc(lede)}</p></header>
      <div class="atlas-stage" id="atlasStage"><div class="atlas-view" id="atlasView" data-lenis-prevent><div class="atlas-layer" id="globeHost"></div><div class="atlas-layer city-layer" id="cityHost"></div><p class="atlas-wait">${esc(hasGlobe ? A.copy.wait : cc.wait)}</p><p class="city-tip" id="cityTip" hidden></p></div>
        <div class="city-bar" id="cityBar" hidden><button type="button" class="cta" id="cityPlay">${esc(cc.play)}</button><input type="range" id="cityScrub" min="0" max="1000" value="1000" aria-label="${esc(cc.scrub)}"><p class="city-cap" id="cityCap" aria-live="polite"></p></div>
        <div class="atlas-card" id="atlasCard" aria-live="polite" hidden></div></div>
      <p class="atlas-note" id="atlasNote" role="status"></p>
      <div class="atlas-side">${globeSide}${citySide}${geoSide}</div>
    </section>${foot()}`;
  }
  let pageLeave = null;   // what the open page must undo when it is left (the renderers, tiles and listeners)
  function leavePage() { const f = pageLeave; pageLeave = null; if (f) { try { f(); } catch (e) {} } }
  function webgl2() { try { const gl = document.createElement("canvas").getContext("webgl2"); if (!gl) return false; if (gpuName === null) { const d = gl.getExtension("WEBGL_debug_renderer_info"); gpuName = d ? String(gl.getParameter(d.UNMASKED_RENDERER_WEBGL)) : ""; } const x = gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); return true; } catch (e) { return false; } }   // the GPU's name is kept for deviceClass
  function mountTears() {
    const host = $("#atlasView"); if (!host) return;   // the sealed page has no map
    // the atlas follows only the reader's own reduced motion (or ?still=1). The wheel's governor sets dv-still too when a city's loading keeps the thread busy; that freezes the
    // page's decoration, and must not turn the flights into jump cuts or take Play away until a reload (the city has its own governor, which lowers its quality instead)
    const reduced = () => reduceMQ.matches || (root.classList.contains("dv-still") && !root.classList.contains("dv-gov-still"));
    const A = C.atlas, K = C.city, cc = A.copy.city, page = $(".atlas"), card = $("#atlasCard"), stage = $("#atlasStage"), note = $("#atlasNote");
    const gHost = $("#globeHost"), cHost = $("#cityHost"), bar = $("#cityBar"), tip = $("#cityTip"), scrub = $("#cityScrub"), playBtn = $("#cityPlay"), cap = $("#cityCap");
    const feats = tearsOpen(), byId = new Map(feats.map((f) => [f.id, f])), gItems = [...view.querySelectorAll(".side-globe .tl-item")];
    const o = cityOpen(), pById = new Map(o.places.map((p) => [p.id, p])), cItems = [...view.querySelectorAll(".side-city:not(.side-geo) .tl-item")], geoItems = [...view.querySelectorAll(".side-geo .tl-item")];
    const hasGlobe = page.dataset.globe === "1", pathById = new Map(o.paths.map((p) => [p.id, p]));
    let globe = null, city = null, dead = false, busy = false, colors = [], globeLoad = 0, cityLoad = 0, cur = page.dataset.city || dwarkaId(), diveTo = dwarkaId();
    const TS = window.DVTears = { dive: null, device: null };      // for the tests and for looking: the device class both maps were given, and the last dive or climb (its start, when the second picture was ready, when the first was taken down)
    // the wheel behind the page turns any click that is not on a control into a visit to a chapter (a click on a map would leave the page): clicks on the map stop here
    host.addEventListener("click", (e) => e.stopPropagation());
    const nameOf = (id) => ((K.characters.find((c) => c.id === id) || {}).name) || "";
    const plain = (why) => {   // no map: the same lists, each place with its text, and a short note
      if (globe) { globe.dispose(); globe = null; } if (city) { city.dispose(); city = null; }
      page.classList.add("is-plain"); note.textContent = (cc.notes[why] || cc.notes.failed); card.hidden = true; bar.hidden = true;
      [...gItems, ...cItems, ...geoItems].forEach((b) => b.setAttribute("aria-pressed", "false"));
    };
    const bringIntoView = () => {   // a phone: the map is above the lists, so choosing from a list scrolls up to it
      if (getComputedStyle(stage).position === "sticky") return;
      const b = stage.getBoundingClientRect(); if (b.top >= 60 && b.bottom <= window.innerHeight) return;
      const y = window.scrollY + b.top - 70;
      if (lenis) lenis.scrollTo(y, { immediate: reduced() }); else window.scrollTo({ top: y, behavior: reduced() ? "auto" : "smooth" });
    };
    const mode = () => page.dataset.mode;
    const setMode = (m) => { page.dataset.mode = m; if (m !== "city") { bar.hidden = true; } };
    // the address follows the city (so a link to /tears/#<id> goes straight in); on the globe it is cleared
    const setHash = (id) => { try { history.replaceState(history.state, "", location.pathname + location.search + (id ? "#" + id : "")); } catch (e) {} };
    const setActiveCity = (id) => { cur = id; page.dataset.city = id; view.querySelectorAll(".side-city").forEach((el) => { el.hidden = el.dataset.city !== id; }); };
    const diveBtn = (f) => {
      if (!hasGlobe) return "";
      if (f.kind === "city") return `<p><button type="button" class="cta" id="cardDive">${esc(cityIdOf(f) === dwarkaId() ? cc.toCity : tearsFill(tearsWords().toCity || cc.toCity, { name: f.name }))}</button></p>`;
      return f.id === "concentration-asia" ? `<p><button type="button" class="cta" id="cardDive">${esc(cc.toCity)}</button></p>` : "";
    };
    // ----- the globe (from Chapter Two) -----
    function selectGlobe(id, fromGlobe) {
      const f = byId.get(id); if (!f || page.classList.contains("is-plain") || busy) return;
      gItems.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === id)));
      diveTo = f.kind === "city" ? cityIdOf(f) : dwarkaId();
      card.innerHTML = `<p class="u-k">${esc(tearsMeta(f))}</p><h2>${esc(f.name)}</h2><p>${esc(f.text)}</p>${diveBtn(f)}`; card.hidden = false;
      const d = $("#cardDive"); if (d) { d.addEventListener("click", () => dive(diveTo)); prepareCity(diveTo); }
      if (globe) globe.select(id);
      if (!fromGlobe) bringIntoView();
    }
    // a card that offers the way down: the city's file and modules are asked for now, and its arrays made in a worker, so the dive finds it ready (29 October). Only the latest choice is kept.
    let cityPrep = null;
    function prepareCity(cid) {
      if (!cid || reduced() || saveData() || !hasGlobe) return;
      if (globe && globe.prepareBlur) globe.prepareBlur();
      if (cityPrep && cityPrep.id === cid) return;
      if (cityPrep) cityPrep.cancel();
      const B = cityBlock(cid), M = C.city && C.city.module;
      if (!B || !M || typeof Worker !== "function" || !window.WebGL2RenderingContext) return;
      primeCity(cid);
      const rec = cityPrep = { id: cid, handle: null, gone: false, cancel() { this.gone = true; if (this.handle) this.handle.cancel(); } };
      import(M).then((m) => {
        if (rec.gone || dead || typeof m.prepare !== "function") return;
        cityMod = m; rec.handle = m.prepare(B.file, takeCityFile(cid), { hfCell: (B.config || {}).hfCell });
        // and the city's renderer is made once the globe has come to rest under the card (making a WebGL context waits for the GPU: a stall nobody sees while nothing moves)
        const rest = () => { if (rec.gone || dead || !globe) return; if (globe.busy && globe.busy()) { setTimeout(rest, 250); return; } if (m.prewarm) m.prewarm(); };
        setTimeout(rest, 300);
      }).catch(() => {});
    }
    let cityMod = null;
    const takePrepared = (cid) => { const r = cityPrep; cityPrep = null; if (r && r.id === cid && r.handle) return r.handle; if (r) r.cancel(); return undefined; };
    gItems.forEach((b) => b.addEventListener("click", () => selectGlobe(b.dataset.id, false)));
    const gHome = $("#atlasHome"); if (gHome) gHome.addEventListener("click", () => { if (busy) return; gItems.forEach((b) => b.setAttribute("aria-pressed", "false")); card.hidden = true; if (cityPrep) { cityPrep.cancel(); cityPrep = null; } if (cityMod && cityMod.dropSpare) cityMod.dropSpare(); if (globe) globe.home(); });
    let atlasMod = null;          // the globe's module: it also carries the plans of the moves
    async function openGlobe(startAt, early, alsoLoad) {
      if (!hasGlobe) return null;
      const id = ++globeLoad;
      if (!A.token) { plain("failed"); return null; }
      if (!city && !webgl2()) { plain("nowebgl"); return null; }       // so does a running city
      return import(A.module).then((m) => new Promise((res) => {
        atlasMod = m;
        if (dead || id !== globeLoad) return res(null);
        let ready = false;
        const c = m.mount(gHost, { features: feats, token: A.token, copy: A.copy, reduced, startAt, alsoLoad, device: (TS.device = deviceClass()), onSelect: (fid) => selectGlobe(fid, true),
          onFirst: () => { if (early) res(c); }, onReady: () => { ready = true; gHost.classList.add("is-ready"); if (c) c.isReady = true; res(c); }, onFail: (why) => { if (!dead) plain(why); res(null); } });
        globe = c;
      })).catch(() => { if (!dead) plain("failed"); return null; });
    }
    // ----- the city (from Chapter One) -----
    function cityCard(html) { card.innerHTML = html; card.hidden = false; }
    function selectPlace(id, fromCity) {
      const p = pById.get(id); if (!p || page.classList.contains("is-plain")) return;
      cItems.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.place === id)));
      cityCard(`<p class="u-k">${esc(tearsFill(cc.placeMeta, { chapter: WORDS[p.ch] }))}</p><h2>${esc(p.name)}</h2><p>${esc(p.text)}</p>`);
      if (city) city.select(id);
      if (!fromCity) bringIntoView();
    }
    cItems.forEach((b) => b.addEventListener("click", () => selectPlace(b.dataset.place, false)));
    // a name on another city's map: the camera flies to it and the card names it
    function selectGeo(cid, gid) {
      const B = cityBlock(cid), lb = B && (B.config.labels || []).find((l) => l.id === gid); if (!lb || page.classList.contains("is-plain")) return;
      geoItems.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.geo === gid && b.dataset.city === cid)));
      const T = tearsWords(), text = (cityWords(cid).labels || {})[gid] || gid;
      cityCard(`<p class="u-k">${esc((T.kinds || {})[lb.kind] || "")}</p><h2>${esc(text)}</h2>`);
      if (city) city.flyTo({ x: lb.x, n: lb.n, dist: lb.dist || 2400, tilt: 56 });
      bringIntoView();
    }
    geoItems.forEach((b) => b.addEventListener("click", () => selectGeo(b.dataset.city, b.dataset.geo)));
    const charOn = new Map(o.chars.map((c) => [c.id, true]));
    view.querySelectorAll(".city-char").forEach((b) => {
      b.addEventListener("click", () => { const on = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", String(on)); charOn.set(b.dataset.id, on); if (city) city.setCharacters(charOn); });
      b.addEventListener("pointerenter", () => { if (city) city.hoverCharacter(b.dataset.id); });
      b.addEventListener("pointerleave", () => { if (city) city.hoverCharacter(""); });
      b.addEventListener("focus", () => { if (city) city.hoverCharacter(b.dataset.id); });
      b.addEventListener("blur", () => { if (city) city.hoverCharacter(""); });
    });
    const paintColors = () => { view.querySelectorAll(".city-sw").forEach((s) => { s.style.setProperty("--c", colors[+s.dataset.i] || "var(--accent)"); }); };
    let chapter = 0;
    const chips = [...view.querySelectorAll(".city-chip")];
    function setChapter(n, fromCity) {
      chapter = n; chips.forEach((c) => c.setAttribute("aria-pressed", String(+c.dataset.ch === n)));
      bar.hidden = !n || !city; if (city) city.setChapter(n);
      if (n) { card.hidden = true; scrub.value = "1000"; playBtn.textContent = cc.play; cap.textContent = ""; }
      if (!fromCity && n) bringIntoView();
    }
    chips.forEach((c) => c.addEventListener("click", () => setChapter(+c.dataset.ch, false)));
    const cityHomeBtn = $("#cityHome"); if (cityHomeBtn) cityHomeBtn.addEventListener("click", () => { cItems.forEach((b) => b.setAttribute("aria-pressed", "false")); card.hidden = true; if (chapter) setChapter(0); if (city) city.home(); });
    view.querySelectorAll(".city-home").forEach((b) => b.addEventListener("click", () => { geoItems.forEach((g) => g.setAttribute("aria-pressed", "false")); card.hidden = true; if (city) city.home(); }));
    view.querySelectorAll(".city-tear").forEach((b) => b.addEventListener("click", () => { cItems.forEach((x) => x.setAttribute("aria-pressed", "false")); geoItems.forEach((g) => g.setAttribute("aria-pressed", "false")); card.hidden = true; if (chapter) setChapter(0); if (city && city.lookUp) city.lookUp(); }));
    playBtn.addEventListener("click", () => { if (!city) return; const st = city.replay(); if (st.playing) city.pause(); else city.play(); });
    scrub.addEventListener("input", () => { if (city) { const v = +scrub.value / 1000; city.pause(); city.setT(v); } });
    const onReplay = (s) => {
      if (+scrub.value !== Math.round(s.t * 1000)) scrub.value = String(Math.round(s.t * 1000));
      playBtn.textContent = s.playing ? cc.pause : cc.play; if (reduced()) playBtn.hidden = true;
      const ps = o.paths.filter((p) => p.ch === s.chapter), orders = [...new Set(ps.map((p) => p.order))].sort((a, b) => a - b);
      const act = city ? city.activeLines(s.t) : [];
      cap.textContent = act.length ? act.join(" ") : "";
    };
    function pickTrail(p) {
      const q = pathById.get(p.id) || p;
      cityCard(`<p class="u-k">${esc(tearsFill(cc.trailMeta, { name: nameOf(q.character), chapter: WORDS[q.ch] }))}</p><h2>${esc(q.line)}</h2>`);
      if (city) city.focusPath(q.id);
    }
    let tipX = 0, tipY = 0;
    host.addEventListener("pointermove", (e) => { const r = host.getBoundingClientRect(); tipX = e.clientX - r.left; tipY = e.clientY - r.top; if (!tip.hidden) { tip.style.transform = `translate3d(${tipX + 14}px, ${tipY + 16}px, 0)`; } });
    const onHover = (cid, p) => {
      view.querySelectorAll(".city-char").forEach((b) => b.classList.toggle("is-hot", !!cid && b.dataset.id === cid));
      if (p) { tip.textContent = `${nameOf(p.character)}: ${p.line}`; tip.hidden = false; tip.style.transform = `translate3d(${tipX + 14}px, ${tipY + 16}px, 0)`; } else tip.hidden = true;
    };
    async function openCity(fromGlobe, hold, id, more) {
      const cid = id || cur, B = cityBlock(cid), M = C.city && C.city.module, loadId = ++cityLoad;
      if (!B || !M) { plain("failed"); return null; }
      if (!globe && !webgl2()) { plain("nowebgl"); return null; }      // a running globe already shows WebGL 2 works (the check makes a context of its own: 0.1 s at the start of a dive)
      const dw = cid === dwarkaId(), words = cityWords(cid), t = B.config && B.config.tear;
      // Dwarka carries the story's places and journeys; another city only its geography. The tear (a ring and a column of light) is drawn once the reader has reached the chapter it opens in.
      // Dwarka's event layer (C.city.events and its module) goes only to Dwarka, cut to the reader's chapter; another city never carries it
      const data = { ...B, ...(dw ? { places: o.places, paths: o.paths, characters: o.chars, events: o.events, layers: o.events ? B.layers || [] : [] } : { events: null, layers: [] }), tear: t && DVR.reached() >= (t.ch || 99) ? { ...t } : null };
      const labs = (B.config.labels || []).filter((l) => (words.labels || {})[l.id]).map((l) => ({ text: words.labels[l.id], x: l.x, n: l.n, kind: l.kind }));
      return import(M).then((m) => new Promise((res) => {
        if (dead || loadId !== cityLoad) return res(null);
        const c = m.mount(cHost, { data, labels: labs, copy: { ...cc, cityLabel: words.cityLabel || cc.cityLabel }, reduced, sound: () => sound.bus(), from: fromGlobe ? "globe" : "", hold, intro: !fromGlobe, file: takeCityFile(cid),
          prepared: takePrepared(cid), device: (TS.device = deviceClass()), dive: (more && more.dive) || null, reached: DVR.reached(), onSelect: (pid) => selectPlace(pid, true), onPickTrail: pickTrail, onHover, onReplay,
          onColors: (cs) => { colors = cs; paintColors(); }, onReady: () => { cHost.classList.add("is-ready"); preloadGlobe(); res(c); }, onFail: (why) => { if (!dead) plain(why); res(null); } });
        city = c; if (dw) c.setCharacters(charOn);
      })).catch(() => { if (!dead) plain("failed"); return null; });
    }
    // ----- from the globe down into a city, and back (29 October: one continuous move, see divePlan) -----
    // the city's layer fades over the globe (or the city's away from it) at the plan's meeting point, or at once if the second picture came late; the one left behind is taken down after the fade
    const viewBox = () => { const r = host.getBoundingClientRect(); return { w: Math.max(1, r.width), h: Math.max(1, r.height) }; };
    async function crossAt(plan, showCity, after) {
      const now = performance.now(), F = plan.fadeMs(now);
      plan.release(now);
      const start = Math.max(now, plan.handoff() - F / 2);
      plan.cityFrom = start - 120;                     // the city draws again a few frames before it is seen
      if (after) await wait(start - now - 160); if (dead) return false;
      if (after) after();
      await wait(start - performance.now()); if (dead) return false;
      cHost.style.transition = `opacity ${F}ms linear`;
      cHost.classList.toggle("is-on", showCity);
      await wait(F + 100);
      if (dead) return false;
      cHost.style.transition = "";
      return true;
    }
    async function dive(cid) {
      cid = cid || diveTo || dwarkaId();
      const B = cityBlock(cid);
      if (busy || !B || !globe || page.classList.contains("is-plain")) return; busy = true;
      card.hidden = true; gItems.forEach((b) => b.setAttribute("aria-pressed", "false"));
      setActiveCity(cid);
      if (reduced() || !globe.pose || !atlasMod || !atlasMod.divePlan) {            // reduced motion: nothing moves; the city is made behind the globe and takes its place in one cut, at its home view
        const c = await openCity(false, false, cid);
        if (dead || !c) { busy = false; return; }
        cHost.style.transition = "none"; cHost.classList.add("is-on"); setMode("city"); setHash(cid);
        if (globe) { globe.dispose(); globe = null; } gHost.replaceChildren(); gHost.classList.remove("is-ready");
        requestAnimationFrame(() => { cHost.style.transition = ""; }); busy = false; return;
      }
      // the camera starts down at once, on the plan's path; the city is made (mostly made already, since its card was opened) and joins the move at its fastest moment
      const plan = atlasMod.divePlan(globe.pose(), B, viewBox());
      page.classList.add("is-diving"); TS.dive = { cid, at: Math.round(plan.t0), kind: "dive" };
      globe.follow(plan);
      const c = await openCity(true, false, cid, { dive: plan });
      if (dead) return;
      if (!c) { if (globe) globe.stop(); page.classList.remove("is-diving"); busy = false; return; }   // the note says why (plain)
      TS.dive.readyAt = Math.round(performance.now());
      const ok = await crossAt(plan, true, () => { setMode("city"); setHash(cid); });
      if (!ok) return;
      page.classList.remove("is-diving");
      TS.dive.handedAt = Math.round(performance.now());
      const g0 = globe; globe = null; if (g0 && g0.sleep) g0.sleep();
      afterMove(plan, () => { if (g0) g0.dispose(); if (!globe) { gHost.replaceChildren(); gHost.classList.remove("is-ready"); } TS.dive.goneAt = Math.round(performance.now()); });
      busy = false;
    }
    // what is left behind a move (the map faded away from) sleeps until the move has arrived, and is taken down then, when the page is idle (or 1.5 s after the plan's end at the latest)
    function afterMove(plan, fn) {
      let done = false; const go = () => { if (done) return; done = true; const i = sleepers.indexOf(go); if (i >= 0) sleepers.splice(i, 1); fn(); };
      sleepers.push(go);
      const idle = () => { if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 600 }); else setTimeout(go, 50); };
      const prev = plan.onArrive; plan.onArrive = () => { if (prev) prev(); idle(); };
      setTimeout(go, Math.max(0, plan.endsAt() - performance.now()) + 1500);
    }
    let atlasLoaded = false;
    const sleepers = [];          // the maps put to sleep behind a move, until they are taken down
    const preloadGlobe = () => { if (atlasLoaded || !hasGlobe || !A.module) return; atlasLoaded = true; const go = () => { if (!dead) import(A.module).then((m) => { atlasMod = atlasMod || m; }).catch(() => {}); }; if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 4000 }); else setTimeout(go, 1500); };
    async function toGlobe() {
      if (busy || !globe && !hasGlobe || !city) return; busy = true;
      card.hidden = true; if (chapter) setChapter(0);
      const here = cityBlock(cur);
      if (!atlasMod && !reduced() && A.module) atlasMod = await import(A.module).catch(() => null);      // usually fetched already, while the city rested
      if (dead) return;
      if (reduced() || !city.view || !city.follow || !here || !atlasMod || !atlasMod.climbPlan) {      // reduced motion (or a module without plans): the globe opens at the city's entry and replaces the city in one cut
        const g = await openGlobe((here && here.config && here.config.globe) || (K.config && K.config.globe) || { lon: 77.043, lat: 28.592, range: 24000, tilt: 8 });
        if (dead || !g) { busy = false; return; }
        cHost.classList.remove("is-on"); setMode("globe"); setHash(""); g.home();
        if (city) { city.dispose(); city = null; } cHost.replaceChildren(); cHost.classList.remove("is-ready");
        busy = false; return;
      }
      // the city climbs at once; the globe opens at the plan's meeting point (its tiles load there meanwhile) and takes the move over as the city fades away from it
      const plan = atlasMod.climbPlan(city.view(), here, viewBox());
      plan.cityFrom = 0; city.follow(plan);
      page.classList.add("is-diving"); TS.dive = { cid: cur, at: Math.round(plan.t0), kind: "climb" };
      const g = await openGlobe(plan.meeting(), true, [plan.end()]);          // as soon as its first tiles are drawn (then at most 0.7 s more for the finer ones); the end's coarse tiles are fetched beside them
      if (dead) return;
      if (!g) { page.classList.remove("is-diving"); busy = false; return; }
      for (let i = 0; i < 7 && !g.isReady && !dead; i++) await wait(100);
      TS.dive.readyAt = Math.round(performance.now());
      const ok = await crossAt(plan, false, () => { g.follow(plan); setMode("globe"); setHash(""); });
      if (!ok) return;
      page.classList.remove("is-diving");
      TS.dive.handedAt = Math.round(performance.now());
      const c0 = city; city = null; if (c0 && c0.sleep) c0.sleep();
      afterMove(plan, () => { if (c0) c0.dispose(); if (!city) { cHost.replaceChildren(); cHost.classList.remove("is-ready"); } TS.dive.goneAt = Math.round(performance.now()); });
      busy = false;
    }
    const gb = $("#cityGlobe"); if (gb) gb.addEventListener("click", toGlobe);
    view.querySelectorAll(".city-globe").forEach((b) => b.addEventListener("click", toGlobe));
    const onProgress = () => rerender();   // progress arrived from another device (a sign-in): the page is made again for the new chapter
    window.addEventListener("dvr:progress", onProgress);
    pageLeave = () => { dead = true; for (const f of sleepers.splice(0)) { try { f(); } catch (e) {} } window.removeEventListener("dvr:progress", onProgress); if (cityPrep) { cityPrep.cancel(); cityPrep = null; } if (cityMod && cityMod.dropSpare) cityMod.dropSpare(); if (globe) { globe.dispose(); globe = null; } if (city) { city.dispose(); city = null; } };
    // the maps are fetched now, not before
    const start = hashCity(feats) || (mode() === "city" ? dwarkaId() : "");
    if (start) { setActiveCity(start); setMode("city"); cHost.classList.add("is-on"); openCity(false, false, start); }
    else openGlobe();
  }

  function about() {
    return `<section class="page-head"><h1 class="page-title">Divyarann</h1></section>
      <section class="about"><h2>The book</h2><p>DIVYARANN is a trilogy of Indian mythological fantasy set in modern Delhi. Book One, <em>Vinash</em>, is published here as a free web edition, one chapter at a time, while it is being written.</p>
      <h2>The author</h2><p>Written by <a href="/author/">${esc(C.author)}</a>. Write to hello@divyarann.com.</p>
      ${C.music ? `<h2>Music</h2><p>Music composed by ${esc(C.author)}. Its instrument samples come from the MusyngKite soundfont, under the <a href="https://creativecommons.org/licenses/by-sa/3.0/" rel="noopener">CC BY-SA 3.0</a> licence.</p>` : ""}
      <h2>Privacy</h2><p>Your reading progress, bookmarks and settings (text size, colours, sound) are kept in your browser's local storage on this device. ${C.analytics ? "Visits are counted with GoatCounter (goatcounter.com), which keeps only totals, such as how many people opened each page and where they came from: it uses no cookies, stores no IP addresses and holds nothing that could identify you. The site sets no advertising or tracking cookies." : "Nothing about your reading is sent anywhere, and the site sets no advertising or tracking cookies and runs no analytics."}</p>
      ${C.accounts ? `<h2>Your account</h2><p>Signing in is optional: as a guest you read on this device alone. If you sign in, your account (your name and email address from Google, or the email address you sign up with) and a copy of your reading progress, bookmarks and text size and colours are kept with Google Firebase, in its Mumbai data centre, so they follow you to any device you sign in on. Signing in also adds your address to the chapter emails at Kit, which you confirm from your inbox. You can sign out, or delete your account and its saved progress, from the menu at any time.</p>` : ""}
      <p>If you join the email list, your address is held by Kit (kit.com), the mail service that sends each new chapter. Every email has a one-click unsubscribe.</p>
      <p>The site is hosted on GitHub Pages. Its fonts come from Google Fonts and some of its code from the cdnjs and jsDelivr networks${C.accounts ? ", and the sign-in code from Google (gstatic.com), loaded only when you sign in" : ""}, which, like any web host, see your IP address when your browser fetches them.</p></section>${foot()}`;
  }

  // a static wheel for devices without WebGL
  function fallbackWheel() {
    const pet = "M0,-342 C 26,-318 30,-292 0,-262 C -30,-292 -26,-318 0,-342 Z", r = DVR.reached();
    let s = `<svg class="fallback-wheel" viewBox="-380 -380 760 760" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" style="color:var(--bone-2)"><circle r="360" opacity=".4"/><circle r="342"/><circle r="252"/><circle r="116"/>`;
    for (let i = 0; i < 18; i++) s += `<g transform="rotate(${i * 20})"><path d="${pet}"/><circle cy="-230" r="5" fill="${i < r ? "var(--accent)" : "none"}" stroke="${i < r ? "var(--accent)" : "currentColor"}"/></g>`;
    return s + `</svg>`;
  }

  // ---------- the map of Dwarka ----------
  function drawMap() {
    const host = $("#map"); if (!host) return;
    const r = Math.min(DVR.reached(), C.released), R = rng(12);
    let s = `<div class="map-pan"><svg viewBox="0 0 1000 620" role="img" aria-label="A drawn map of Dwarka with the places you have reached">`;
    for (let row = 0; row < 6; row++) for (let col = 0; col < 9; col++) { const x = 70 + col * 100 + (row % 2 ? 18 : 0), y = 34 + row * 96; if (x > 900 || R() < 0.08) continue; s += `<rect class="blk" x="${x}" y="${y}" width="${78 + R() * 8}" height="${70 + R() * 6}" rx="4"/>`; }
    s += `<path class="rail" d="M 612,18 C 586,120 520,196 486,268 C 452,340 468,420 520,486 C 560,536 610,572 648,604"/>`;
    C.places.filter((p) => p.x != null).forEach((p, i) => {
      const open = p.ch <= r;
      s += `<g class="pin${open ? "" : " sealed"}" data-i="${i}" tabindex="0" role="button" aria-label="${open ? esc(p.name) : "A sealed place"}"><circle class="hit" cx="${p.x}" cy="${p.y}" r="30"/><circle cx="${p.x}" cy="${p.y}" r="${open ? 5 : 4.5}"/>${open ? `<text x="${p.x + (p.side === "end" ? -12 : 12)}" y="${p.y + 4}" text-anchor="${p.side === "end" ? "end" : "start"}">${esc(p.name)}</text>` : ""}</g>`;
    });
    host.innerHTML = s + `</svg></div><div class="map-note" id="mapNote">${r ? "Tap a place to remember what happened there." : "Nothing on the map yet. Read Chapter One and the first places appear."}</div>`;
    const pinned = C.places.filter((p) => p.x != null);
    host.querySelectorAll(".pin").forEach((g) => { const show = () => { const p = pinned[+g.dataset.i]; $("#mapNote").innerHTML = p.ch <= r ? `<b style="color:var(--bone)">${esc(p.name)}.</b> ${esc(p.text)}` : `Sealed until Chapter ${WORDS[p.ch]}.`; sound.tick(); };
      g.addEventListener("click", show); g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(); } }); });
  }

  // ---------- sound: the music (Akash, a calm loop in Raag Bhupali composed by the author) and four small cues (all opt-in) ----------
  // The loop is fetched and decoded only when a reader turns the sound on, then repeats with no seam (an AudioBufferSourceNode with loop on; an <audio loop>
  // element leaves a short gap in some browsers). It plays a little under its file's level, drops to a quiet bed inside a chapter, and the audio context is
  // suspended while the sound is off or the tab is hidden, so it costs nothing then. It replaced the synthesised tanpura drone on 2026-10-28.
  const sound = (() => {
    const LEVEL = { ambient: 0.7, reading: 0.28 };
    let ac = null, master = null, music = null, track = null, loading = null, on = false, mode = "ambient", sleepT = 0;
    function ensure() {
      if (ac) return true; const Ctor = window.AudioContext || window.webkitAudioContext; if (!Ctor) return false;
      ac = new Ctor(); master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
      music = ac.createGain(); music.gain.value = 0; music.connect(master);
      return true;
    }
    function sources() { const M = C.music || {}; let ogg = false; try { ogg = !!M.ogg && new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== ""; } catch (e) {} return (ogg ? [M.ogg, M.mp3] : [M.mp3]).filter(Boolean); }
    function decode(url) {   // Safari's older decodeAudioData only calls back, the newer one also returns a promise
      return fetch(url).then((r) => { if (!r.ok) throw new Error("music " + r.status); return r.arrayBuffer(); })
        .then((b) => new Promise((res, rej) => { const q = ac.decodeAudioData(b, res, rej); if (q && q.then) q.then(res, rej); }));
    }
    function level(sec) { if (!music) return; const t = ac.currentTime; music.gain.cancelScheduledValues(t); music.gain.setValueAtTime(music.gain.value, t); music.gain.linearRampToValueAtTime(track ? LEVEL[mode] : 0, t + sec); }
    function start() {   // the first time the sound comes on; later on and off only move the master gain and suspend or resume the context
      if (track || loading) return; const urls = sources(); if (!urls.length) return;
      loading = urls.reduce((p, u) => p.catch(() => decode(u)), Promise.reject(new Error("none")))
        .then((buf) => { track = ac.createBufferSource(); track.buffer = buf; track.loop = true; if (C.music.seconds) track.loopEnd = Math.min(buf.duration, C.music.seconds); track.connect(music); track.start(); level(3); })
        .catch(() => { loading = null; });   // offline or undecodable: the cues still work, and the next time the sound is turned on it tries again
    }
    document.addEventListener("visibilitychange", () => { if (!ac || !on) return; if (document.hidden) ac.suspend(); else ac.resume(); });
    // 7 November 2026 (audit app-5): a phone's pointerdown is no user activation, so a context made by the hold stays suspended; the lifting finger resumes it
    ["touchend", "pointerup", "click", "keydown"].forEach((t) => document.addEventListener(t, () => { if (ac && on && ac.state === "suspended" && !document.hidden) ac.resume(); }, { passive: true, capture: true }));
    function blip(f, dur, v, type) { if (!on || !ac) return; const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = type || "sine"; o.frequency.setValueAtTime(f, t); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05); }
    function whoosh(up) { if (!on || !ac) return; const t = ac.currentTime, len = 0.9, b = ac.createBuffer(1, ac.sampleRate * len, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; f.type = "bandpass"; f.Q.value = 2.5; f.frequency.setValueAtTime(up ? 300 : 2200, t); f.frequency.exponentialRampToValueAtTime(up ? 2200 : 300, t + len);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + len * 0.45); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(f); f.connect(g); g.connect(master); s.start(t); }
    return {
      set(v) { if (v && !ensure()) return; on = v;
        if (ac) { const t = ac.currentTime; clearTimeout(sleepT); if (v) { if (ac.state === "suspended") ac.resume(); start(); }
          master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(v ? 0.9 : 0, t + 0.8);
          if (!v) sleepT = setTimeout(() => { if (!on && ac.state === "running") ac.suspend(); }, 1000); }
        const b = $("#sndBtn"); if (b) b.setAttribute("aria-pressed", String(v)); try { localStorage.setItem("divyarann-sound", v ? "1" : "0"); } catch (e) {} },
      get on() { return on; },
      get playing() { return !!track; },
      bus() { return on && ac && ac.state === "running" ? { ac, out: master } : null; },   // for a page's own sounds (the city's event layer): only while the reader has the sound on
      mode(m) { mode = m; level(2); },
      tick() { blip(1760, 0.07, 0.03); }, light() { blip(880, 2.2, 0.06); blip(1320, 2.6, 0.035); blip(1760, 1.8, 0.02); }, open() { whoosh(true); }, close() { whoosh(false); },
    };
  })();
  window.DVSound = sound;   // for the tests: whether the loop has started

  // ---------- the tear between pages ----------
  const tearT = $("#tearT"), halves = tearT.querySelectorAll(".half"), seam = $("#tearT path");
  function shapeTear() {
    // each wall is 60% of the screen (the left one from 0, the right one from 40%) and is cut along the seam in its own box, so the two always meet; the seam
    // stays within 41 to 59%. At 50.5% wide, a seam swinging past 50.5% (or before 49.5%) left a gap through which the page showed
    const pts = jagged([50, -2], [50, 102], 5, 0.12, rng((Math.random() * 1e6) | 0)).map(([x, y]) => [Math.min(59, Math.max(41, x)), y]);
    const line = pts.map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`);
    halves[0].style.clipPath = `polygon(0% 0%, ${pts.map(([x, y]) => `${(x / 60 * 100).toFixed(2)}% ${y.toFixed(2)}%`).join(", ")}, 0% 100%)`;
    halves[1].style.clipPath = `polygon(100% 0%, ${pts.map(([x, y]) => `${((x - 40) / 60 * 100).toFixed(2)}% ${y.toFixed(2)}%`).join(", ")}, 100% 100%)`;
    seam.setAttribute("d", "M" + pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" L"));
    void line;
  }
  function closeTear() {
    return new Promise((res) => {
      if (!gs || reduced()) { gs ? gs.to(view, { autoAlpha: 0, duration: 0.2, onComplete: res }) : res(); return; }
      shapeTear(); sound.close();
      gs.timeline({ onComplete: res })
        .to(halves[0], { xPercent: 0, x: 0, duration: 0.6, ease: "power3.inOut" }, 0).to(halves[1], { xPercent: 0, x: 0, duration: 0.6, ease: "power3.inOut" }, 0)
        .fromTo(tearT.querySelector("svg"), { opacity: 0 }, { opacity: 1, duration: 0.25 }, 0.4);
    });
  }
  function openTear() {
    if (!gs || reduced()) { if (gs) gs.fromTo(view, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25 }); return; }
    sound.open();
    gs.timeline().to(tearT.querySelector("svg"), { opacity: 0, duration: 0.5, delay: 0.1 }, 0)
      .to(halves[0], { xPercent: -101, duration: 1.0, ease: "expo.out" }, 0.08).to(halves[1], { xPercent: 101, duration: 1.0, ease: "expo.out" }, 0.08);
  }
  // x: 0 as well: GSAP read the stylesheet's translateX(-101%) as x and added xPercent to it, so the first page change slid each half in from twice its width away,
  // and the half came into sight only in the last third of the close (it looked cut short)
  if (gs) { gs.set(halves[0], { x: 0, xPercent: -101 }); gs.set(halves[1], { x: 0, xPercent: 101 }); }

  // ---------- smooth scroll, and the frame (PERF 2) ----------
  // Lenis runs first in every frame, while style is still clean, and the page's scroll-linked work follows in one hook that reads first and writes after. Before,
  // GSAP rendered its tweens (writes), then Lenis's scrollTo and ScrollTrigger read scroll (a forced style recalc each), then three scroll listeners read and wrote
  // again. No Lenis at all on a weak device: native scrolling costs the main thread nothing.
  let lenis = null, curY = 0;
  const frameHooks = new Set();   // functions (y), run once per frame after the scroll position changed
  let scrollDirty = true, frameRaf = 0;
  function frame() { if (!scrollDirty) return; scrollDirty = false; curY = lenis ? lenis.scroll : window.scrollY; frameHooks.forEach((f) => f(curY)); }
  window.DVScroll = () => curY;   // the scroll position as of this frame, for the wheel: reading scrollY after writes forces a style recalc
  window.addEventListener("scroll", () => { scrollDirty = true; if (!gs && !frameRaf) frameRaf = requestAnimationFrame(() => { frameRaf = 0; frame(); }); else if (window.DVScrollWake) window.DVScrollWake(); }, { passive: true });
  // ScrollTrigger keeps a requestAnimationFrame loop of its own running for ever (its "rAF bug fix", for Safari's momentum scrolling): a frame at every vsync
  // whatever the page does, which also makes every running animation cost a main-thread frame per vsync. It now runs while the page is in use (any input, any
  // scrolling, including momentum) and is parked while the page rests. The callback is recognised by name; if a newer ScrollTrigger renames it, nothing changes.
  const rawRAF = window.requestAnimationFrame.bind(window); let bugFix = null, bugParked = false;
  window.requestAnimationFrame = (cb) => { if (cb && cb.name === "_rafBugFix") { bugFix = cb; if (rest.on) { bugParked = true; return 0; } } return rawRAF(cb); };
  rest.onWake = () => { if (bugParked && bugFix) { bugParked = false; rawRAF(bugFix); } };
  if (gs && ST) {
    gs.registerPlugin(ST); ST.config({ ignoreMobileResize: true }); gs.ticker.lagSmoothing(0); gs.ticker.fps(PAGE_FPS);
    if (window.Lenis && !reduceMQ.matches) { lenis = new window.Lenis({ lerp: 0.1, anchors: false }); lenis.on("scroll", ST.update); window.DVLenis = lenis; }
    // 7 November 2026 (launch audit app-1, wheel-1): Lenis and the scroll hooks used to run on the GSAP ticker, which is held at 60 fps and stepped down to 30 or 15 by the
    // wheel's governor, so on a 144 Hz panel or a busy integrated GPU the scroll moved every 33 to 67 ms. They now have their own loop at the display's own rate, which runs
    // only while there is scrolling to do (any wheel, touch, key or scroll event wakes it; it stops after half a second with nothing to move), so the resting page still costs nothing.
    let sRaf = 0, sIdle = 0;
    const sLoop = (t) => {
      sRaf = 0;
      if (lenis) lenis.raf(t);
      const moving = !!lenis && (lenis.isScrolling || Math.abs(lenis.velocity || 0) > 0.01);
      const dirty = scrollDirty; frame();
      sIdle = moving || dirty ? 0 : sIdle + 1;
      if (sIdle < 30) sRaf = rawRAF(sLoop);
    };
    const sWake = () => { sIdle = 0; if (!sRaf) sRaf = rawRAF(sLoop); };
    window.DVScrollWake = sWake;
    ["wheel", "touchstart", "touchmove", "keydown", "pointerdown", "scroll"].forEach((ev) => window.addEventListener(ev, sWake, { passive: true, capture: true }));
    if (lenis) {
      const st = lenis.scrollTo.bind(lenis); lenis.scrollTo = (...a) => { sWake(); return st(...a); };
      if (lenis.resize) { const rs = lenis.resize.bind(lenis); lenis.resize = (...a) => { sWake(); return rs(...a); }; }
    }
    sWake();
  }
  // the ticker sleeps while the page rests and nothing is animating (PERF 3); it wakes on any input, and GSAP wakes it by itself when a tween is made
  function trySleep() {
    if (!gs || !rest.on || document.hidden || window.DVAsleep) return;
    if (lenis && (lenis.isScrolling || Math.abs(lenis.velocity || 0) > 0.01)) return setTimeout(trySleep, 600);
    if (window.DVGL && window.DVGL.busy && window.DVGL.busy()) return setTimeout(trySleep, 600);
    if (gs.globalTimeline.getChildren(false, true, true).some((a) => !a.paused() && a.progress() < 1)) return setTimeout(trySleep, 600);
    window.DVAsleep = true; sleepFrame = gs.ticker.frame; gs.ticker.sleep();
  }
  window.DVWake = () => { if (!window.DVAsleep) return; window.DVAsleep = false; gs.ticker.wake(); setTimeout(trySleep, 1500); };   // for the wheel, which can need a frame while the page rests

  // ---------- routing ----------
  const ROUTES = [
    [/^(home)?$/, () => ["home", home()]], [/^chapters$/, () => ["contents", contents()]], [/^ch-(\d+)$/, (m) => (chap(+m[1]) ? ["reader", reader(+m[1]), +m[1]] : ["notfound", +m[1] > C.released && +m[1] <= 26 ? unreleased(+m[1]) : notFound()])],
    [/^codex$/, () => ["codex", codex()]], [/^story$/, () => ["story", story()]],
    [/^tears$/, () => ["tears", tearsPage()]],
    [/^powers$/, () => ["powers", powers()]],
    [/^about$/, () => ["about", about()]],
    [/^author$/, () => ["author", author()]],
    [/^disclaimer$/, () => ["disclaimer", disclaimer()]],
    [/^guide$/, () => ["guide", guide()]],
    [/^subscribed$/, () => ["subscribed", mailPage("", "Check your email", "A confirmation link is on its way to your inbox. Open it and each new chapter will reach you by email. If it has not arrived in a few minutes, look in Promotions or Spam.", `<a class="cta" href="/read/">Back to the chapters</a>`)]],
    [/^confirmed$/, () => ["confirmed", mailPage("", "Welcome to Divyarann", "Each new chapter will arrive in your inbox on the day it is released.", `<a class="cta" href="/read/1/">Start at Chapter One</a><a class="cta ghost" href="/read/">All chapters</a>`)]],
    [/^notfound$/, () => ["notfound", notFound()]],
  ];
  function mailPage(kick, title, line, ctas) { return `<section class="page-head sealed-page">${kick ? `<p class="kicker"><span>${kick}</span></p>` : ""}<h1 class="page-title">${title}</h1><p class="page-lede">${line}</p><div class="cta-row">${ctas}</div></section>${foot()}`; }
  function unreleased(n) { return `<section class="page-head sealed-page"><p class="kicker"><span>Chapter ${WORDS[n] || n}</span></p><h1 class="page-title">Not out yet</h1><p class="page-lede">${esc(nextLine() || "This chapter has not been released.")}${cd()}</p><div class="cta-row"><a class="cta" href="/read/">All chapters</a></div></section>${foot()}`; }
  function notFound() { return `<section class="page-head sealed-page"><h1 class="page-title">This page is not in the book</h1><p class="page-lede">The link may be old, or the page may not have opened yet.</p><div class="cta-row"><a class="cta" href="/">Back to the threshold</a><a class="cta ghost" href="/read/">All chapters</a></div></section>${foot()}`; }
  const TITLES = { subscribed: "Check your email · Divyarann", confirmed: "Welcome · Divyarann", notfound: "Not found · Divyarann", home: "Divyarann · Book One: Vinash", contents: "Chapters · Divyarann", codex: "Codex · Divyarann", story: "The Story · Divyarann", tears: "The Seven Tears · Divyarann", powers: "Powers · Divyarann", about: "About · Divyarann", author: "About the author · Divyarann", disclaimer: "Disclaimer · Divyarann", guide: "How to read here · Divyarann" };
  let current = null, navId = 0, ctx = null, landing = false;
  // the page places itself (the bookmark, or the top); ScrollTrigger keeps its own copy of this setting, so it is told too
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  if (ST && ST.clearScrollMemory) ST.clearScrollMemory("manual");
  function routeKey() {
    const p = location.pathname.replace(/\/index\.html$/, "/").replace(/([^/])$/, "$1/"), h = (location.hash || "").replace(/^#\/?/, "");
    if (p === "/" && /^(story|tears|powers|codex|about|author|disclaimer|guide|chapters|ch-\d+)$/.test(h)) return h;
    let m;
    if (p === "/") return "home";
    if (p === "/read/") return "chapters";
    if ((m = p.match(/^\/read\/(\d+)\/$/))) return "ch-" + m[1];
    if ((m = p.match(/^\/(codex|story|tears|powers|about|author|disclaimer|guide|subscribed|confirmed)\/$/))) return m[1];
    return "notfound";
  }
  const PATHS = { home: "/", chapters: "/read/", codex: "/codex/", story: "/story/", tears: "/tears/", powers: "/powers/", about: "/about/", author: "/author/", disclaimer: "/disclaimer/", guide: "/guide/" };
  function resolve() { const h = routeKey(); for (const [re, fn] of ROUTES) { const m = h.match(re); if (m) return fn(m); } return ["notfound", notFound()]; }
  async function go(first) {
    // from the menu, the tear closes over the open menu and the menu goes behind it at once: closing it first showed the old page between the two
    const id = ++navId, fromMenu = !first && root.classList.contains("menu-open");
    if (!fromMenu) closeMenu();
    const [name, html, n] = resolve();
    if (!first) unlock.hide();
    if (!first) { window.DVGL && window.DVGL.leave(name); await closeTear(); if (id !== navId) return; }
    if (fromMenu) closeMenu(true);
    leavePage();
    if (ctx) ctx.revert();
    thread.clear(); { const p = $("#pop"); if (p) p.classList.remove("show"); }
    view.innerHTML = html; view.dataset.page = name;
    root.classList.toggle("on-reader", name === "reader");
    root.classList.toggle("on-tears", name === "tears");   // the atlas page's bar is solid once scrolled (css)
    document.querySelectorAll(".menu a[data-route]").forEach((a) => { const on = a.dataset.route === name || (name === "reader" && a.dataset.route === "contents"); a.classList.toggle("is-on", on); if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    if (lenis) lenis.scrollTo(0, { immediate: true, force: true }); else window.scrollTo(0, 0);
    current = { name, n };
    document.title = name === "reader" ? `Chapter ${WORDS[n]}: ${chap(n) ? chap(n).title : ""} · Divyarann` : TITLES[name] || TITLES.home;
    landing = true; mount(name, n); landing = false;
    window.dispatchEvent(new CustomEvent("dvr:route", { detail: name }));
    visits(location.pathname);
    if (window.DVGL) window.DVGL.enter(name, { n, first });
    sound.mode(name === "reader" ? "reading" : "ambient");
    if (!first) { openTear(); const h1 = view.querySelector("h1"); if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); } }
    if (gs) gs.fromTo(view, { autoAlpha: 1 }, { autoAlpha: 1, duration: 0.01 });
  }
  // visits: one count per page shown, through GoatCounter when the build adds it (website/config.json "analytics"). The path goes without its query.
  // Only the first count says where the visitor came from: ?utm_source= (or ?ref=) on arrival, else the referring site; count.js would otherwise give
  // every later page the referrer the visitor arrived with. ?nocount=1 stops counting this browser (the author's own; count.js's skipgc too), ?nocount=0 undoes it
  const visits = (() => {
    const arrival = new URLSearchParams(location.search);
    let off = false; try {
      const q = arrival.get("nocount"); if (q === "1" || q === "0") { localStorage.setItem("divyarann-nocount", q); if (q === "1") localStorage.setItem("skipgc", "t"); else localStorage.removeItem("skipgc"); }
      off = localStorage.getItem("divyarann-nocount") === "1";
    } catch (e) {}
    const outside = (r) => { try { return r && new URL(r).host !== location.host ? r : ""; } catch (e) { return ""; } };
    let first = true, last = null, wait = 0, unseen = null;
    const send = (path) => {
      const gc = window.goatcounter; if (!gc || typeof gc.count !== "function") return false;
      gc.count({ path, title: document.title, referrer: first ? arrival.get("utm_source") || arrival.get("ref") || outside(document.referrer) : "" });
      first = false; return true;
    };
    const start = (path) => { if (send(path)) return; let n = 0; wait = setInterval(() => { if (send(path) || ++n > 40) clearInterval(wait); }, 250); };   // the script loads after the page: up to ten seconds
    // a page opened in a background tab, or prerendered (from a search result), counts when it is first seen, as count.js does by itself
    const seen = () => document.visibilityState === "visible" && !document.prerendering;
    const shown = () => { if (unseen && seen()) { const p = unseen; unseen = null; start(p); } };
    document.addEventListener("visibilitychange", shown); document.addEventListener("prerenderingchange", shown);
    const page = (path) => {
      if (off || path === last || !document.querySelector("script[data-goatcounter]")) return;
      last = path; clearInterval(wait);
      if (seen()) { unseen = null; start(path); } else unseen = path;
    };
    // funnel events (week one of the reader-growth plan, 12 November 2026): named steps such as door-shown, ch1-start, ch1-done or signup-submit-ch1,
    // each counted once per browser session, so the dashboard shows where readers stop. GoatCounter's names may not start with "/"
    const done = new Set();
    page.event = (name) => {
      if (off || done.has(name) || !document.querySelector("script[data-goatcounter]")) return;
      done.add(name);
      try { const k = "dv-ev-" + name; if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch (e) {}
      const fire = () => { const gc = window.goatcounter; if (!gc || typeof gc.count !== "function") return false; gc.count({ path: name, title: name, event: true }); return true; };
      if (fire()) return; let k = 0; const w = setInterval(() => { if (fire() || ++k > 40) clearInterval(w); }, 250);
    };
    return page;
  })();
  const track = visits.event;
  { const ua = navigator.userAgent; if (/Instagram/i.test(ua)) track("inapp-instagram"); else if (/FBAN|FBAV|FB_IAB/.test(ua)) track("inapp-facebook"); }
  // moving between pages without reloading: internal links push the path, the back button pops it
  // pages that are not the app's (the bow's page, /void-bow/, with its own three.js scene) load as pages of their own
  const OUTSIDE = /^\/(powers\/)?void-bow\//;
  function nav(path) { if (OUTSIDE.test(path)) { location.assign(path); return; } if (path === location.pathname + location.search) return; history.pushState(null, "", path); go(false); }
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest("a[href]"); if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target) return;
    const url = new URL(a.href, location.href); if (url.origin !== location.origin || /\.(xml|png|jpg|webp|txt|json)$/.test(url.pathname) || OUTSIDE.test(url.pathname)) return;
    e.preventDefault();
    { const m = /^\/read\/(\d+)\/?$/.exec(url.pathname); if (m && current && current.name !== "reader") track(`begin-ch${m[1]}-from-${current.name}`); }
    nav(url.pathname);
  });
  window.addEventListener("popstate", () => go(false));
  window.addEventListener("hashchange", () => {   // an old #story-style link followed on an open page
    const k = routeKey(); if (location.pathname !== "/" || k === "home") return;
    history.replaceState(null, "", k.startsWith("ch-") ? "/read/" + k.slice(3) + "/" : PATHS[k] || "/"); go(false);
  });
  const legacy = routeKey(); if (location.hash && location.pathname === "/" && legacy !== "home") history.replaceState(null, "", legacy.startsWith("ch-") ? "/read/" + legacy.slice(3) + "/" : PATHS[legacy] || "/");
  window.DVRoute = { current: () => current };
  window.DVNav = nav;

  // ---------- the thread: the tear runs from the wheel's hub down the home page and the chapters hang on it. It is lit as
  //            far as the reader has read; a pulse runs down the lit part, brightening each chapter it passes, and lands on
  //            the one where they stopped. In the battle it runs red and the pulse is a drop of blood that leaves on a heartbeat ----------
  const thread = (() => {
    const NS = "http://www.w3.org/2000/svg";
    const E = (n, a, p) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
    let on = false, pts = [], cum = [], litLen = 0, nodes = [], target = null, spark = null, tail = null, tailG = null, hubDot = null, clipRect = null, box = null;
    const BX = 150, BY = 190;   // where the spark sits inside its moving layer
    let phase = "wait", u = 0, wait = 1.2, dur = 3, drawn = true, flash = 0, torn = null, drewFor = null, tornTop = 0, acc = 0;   // tornTop: the thread's top in the document, measured at build (PERF 5)
    const easeIO = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
    function crack(pins, R) {   // a hairline that wanders a few pixels either side of the straight line between pins, with small side cracks
      const out = [pins[0]], br = [];
      for (let i = 1; i < pins.length; i++) {
        const [ax, ay] = pins[i - 1], [bx, by] = pins[i]; let y = ay, side = R() < 0.5 ? -1 : 1;
        for (;;) {
          y += 14 + R() * 26; if (y >= by - 10) break;
          const v = (y - ay) / Math.max(1, by - ay), p = [ax + (bx - ax) * v + side * (1.5 + R() * 4.5), y]; out.push(p);
          if (R() < 0.1) { const l = 6 + R() * 14, a = (35 + R() * 40) * Math.PI / 180; br.push([p[0], p[1], side * Math.sin(a) * l, Math.cos(a) * l]); }
          side = -side;
        }
        out.push([bx, by]);
      }
      return { pts: out, br };
    }
    function lenAtY(y) { for (let i = 1; i < pts.length; i++) if (pts[i][1] >= y) { const v = (y - pts[i - 1][1]) / Math.max(0.01, pts[i][1] - pts[i - 1][1]); return cum[i - 1] + (cum[i] - cum[i - 1]) * Math.min(1, Math.max(0, v)); } return cum[cum.length - 1]; }
    function at(s) { let lo = 0, hi = cum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; } const v = (s - cum[lo]) / Math.max(0.01, cum[hi] - cum[lo]); return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * v, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * v]; }
    function clear() { on = false; torn = null; }
    function build() {
      on = false; torn = $("#torn"); const svg = $("#thread"), sv2 = $("#threadPulse"); if (!torn || !svg || !sv2) return;
      const T = torn.getBoundingClientRect(), W = torn.clientWidth, H = Math.ceil(torn.scrollHeight); if (!H || !W) return;
      tornTop = T.top + window.pageYOffset; curY = window.pageYOffset;
      const mobile = window.innerWidth < 900;
      nodes = [...torn.querySelectorAll(".ix-row")].map((row) => { const n = row.querySelector(".ix-node"), b = n.getBoundingClientRect(); return { el: n, x: b.left + b.width / 2 - T.left, y: b.top + b.height / 2 - T.top, read: row.classList.contains("is-read") }; });
      if (!nodes.length) return;
      const wheel = torn.querySelector(".hero-wheel"), wb = wheel ? wheel.getBoundingClientRect() : null, prem = torn.querySelector(".premise");
      const x0 = mobile ? nodes[0].x : Math.round(W / 2);
      const startY = !mobile && wb && wb.height ? wb.top - T.top + wb.height / 2 + wb.height * 0.17 : (prem ? prem.getBoundingClientRect().top - T.top + 24 : 0);
      const c = crack([[x0, startY]].concat(nodes.map((n) => [n.x, n.y])), rng(11)), last = nodes[nodes.length - 1];
      c.pts.push([last.x + 1.5, last.y + 34], [last.x - 1, last.y + 86]);
      pts = c.pts; cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const readN = nodes.filter((n) => n.read); target = readN.length ? readN[readN.length - 1] : null;
      const litY = target ? target.y : nodes[0].y - 74; litLen = lenAtY(litY);
      nodes.forEach((n) => { n.s = lenAtY(n.y); });
      // the thread itself: drawn once; it never changes while the pulse runs
      svg.setAttribute("width", W); svg.setAttribute("height", H); svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.replaceChildren();
      const defs = E("defs", {}, svg), mask = E("mask", { id: "thHush", maskUnits: "userSpaceOnUse", x: 0, y: 0, width: W, height: H }, defs);
      E("rect", { x: 0, y: 0, width: W, height: H, fill: "#fff" }, mask);
      const fin = E("linearGradient", { id: "thIn", gradientUnits: "userSpaceOnUse", x1: 0, y1: startY, x2: 0, y2: startY + 110 }, defs);
      E("stop", { offset: 0, "stop-color": "#000" }, fin); E("stop", { offset: 1, "stop-color": "#fff" }, fin);
      E("rect", { x: 0, y: startY - 2, width: W, height: 112, fill: "url(#thIn)" }, mask);
      torn.querySelectorAll("[data-hush]").forEach((n, i) => {   // the thread dims behind words so the text stays clean: only where it runs behind them,
        const b = n.getBoundingClientRect(); if (!b.height) return;   // since beside a column of text (the premise on a computer) it kept losing its light
        const rg = document.createRange(); rg.selectNodeContents(n); const lr = [...rg.getClientRects()].filter((q) => q.width && q.height);   // the lines' own extent, not the box's
        const t0 = b.top - T.top - 34, t1 = b.bottom - T.top + 34, k = 34 / Math.max(80, t1 - t0);
        const l = (lr.length ? Math.min(...lr.map((q) => q.left)) : b.left) - T.left - 28, r = (lr.length ? Math.max(...lr.map((q) => q.right)) : b.right) - T.left + 28;
        if (!pts.some(([x, y]) => y >= t0 && y <= t1 && x >= l && x <= r)) return;
        const g = E("linearGradient", { id: "thH" + i, gradientUnits: "userSpaceOnUse", x1: 0, y1: t0, x2: 0, y2: t1 }, defs);
        [[0, "#fff"], [k, "#262626"], [1 - k, "#262626"], [1, "#fff"]].forEach(([o, col]) => E("stop", { offset: o, "stop-color": col }, g));
        E("rect", { x: 0, y: t0, width: W, height: t1 - t0, fill: `url(#thH${i})` }, mask);
      });
      const fout = E("linearGradient", { id: "thOut", gradientUnits: "userSpaceOnUse", x1: 0, y1: last.y + 20, x2: 0, y2: last.y + 86 }, defs);
      E("stop", { offset: 0, "stop-color": "#fff" }, fout); E("stop", { offset: 1, "stop-color": "#000" }, fout);
      E("rect", { x: 0, y: last.y + 20, width: W, height: H - last.y, fill: "url(#thOut)" }, mask);
      const clip = E("clipPath", { id: "thLit", clipPathUnits: "userSpaceOnUse" }, defs);
      const idxTop = nodes[0].y - 120, firstTime = drewFor !== location.pathname && !reduced() && litY > idxTop;
      clipRect = E("rect", { x: 0, y: 0, width: W, height: firstTime ? idxTop : litY }, clip);
      const d = "M" + pts.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" L");
      const g = E("g", { mask: "url(#thHush)" }, svg);
      E("path", { d, class: "th-base" }, g);
      const lit = E("g", { "clip-path": "url(#thLit)" }, g);
      E("path", { d, class: "th-glow" }, lit); E("path", { d, class: "th-glow2" }, lit);
      if (c.br.length) E("path", { d: c.br.map((b) => `M${b[0].toFixed(1)},${b[1].toFixed(1)} l${b[2].toFixed(1)},${b[3].toFixed(1)}`).join(" "), class: "th-branch" }, lit);
      E("path", { d, class: "th-core" }, lit);
      // the pulse: a small layer moved by transform, so nothing else on the page is redrawn while it runs (only its short tail is)
      box = sv2; sv2.setAttribute("width", 300); sv2.setAttribute("height", 300); sv2.setAttribute("viewBox", "0 0 300 300"); sv2.replaceChildren(); sv2.style.opacity = 0;
      const d2 = E("defs", {}, sv2), rg = E("radialGradient", { id: "thGlow" }, d2);
      [[0, 0.95], [0.3, 0.45], [1, 0]].forEach(([o, a]) => E("stop", { offset: o, style: `stop-color: var(--accent); stop-opacity: ${a}` }, rg));
      tailG = E("linearGradient", { id: "thTail", gradientUnits: "userSpaceOnUse", x1: 0, y1: 0, x2: 0, y2: 1 }, d2);
      E("stop", { offset: 0, style: "stop-color: var(--accent); stop-opacity: 0" }, tailG); E("stop", { offset: 1, style: "stop-color: var(--bone); stop-opacity: 0.95" }, tailG);
      hubDot = torn.querySelector(".th-hub") || torn.insertBefore(Object.assign(document.createElement("span"), { className: "th-hub" }), sv2);
      hubDot.style.left = (pts[0][0] - 34).toFixed(1) + "px"; hubDot.style.top = (pts[0][1] - 34).toFixed(1) + "px"; hubDot.style.opacity = 0; flash = 0;
      tail = E("polyline", { class: "th-tail", stroke: "url(#thTail)", points: "" }, sv2);
      spark = E("g", { class: "th-spark", transform: `translate(${BX},${BY})` }, sv2);
      E("circle", { r: 22, fill: "url(#thGlow)" }, spark); E("circle", { r: 2.6, class: "th-dot" }, spark); E("path", { d: "M0,-6.5 C2.2,-2.5 3.6,0 3.6,2.2 A3.6,3.6 0 0 1 -3.6,2.2 C-3.6,0 -2.2,-2.5 0,-6.5 Z", class: "th-drop" }, spark);
      on = true; phase = "wait"; wait = 0.9; u = 0;
      // the first time the reader reaches the chapters, the lit thread draws itself down to where they stopped
      drawn = !firstTime;
      if (firstTime) {
        const list = torn.querySelector(".ix"), io = new IntersectionObserver((es) => { if (!es.some((e) => e.isIntersecting || e.boundingClientRect.top < 0)) return; io.disconnect();   // reached, or already scrolled past
          const o = { h: idxTop }; drewFor = location.pathname;
          if (gs) gs.to(o, { h: litY, duration: 1.8, ease: "power2.inOut", onUpdate: () => clipRect && clipRect.setAttribute("height", o.h.toFixed(1)), onComplete: () => { drawn = true; } });
          else { clipRect.setAttribute("height", litY); drawn = true; } }, { rootMargin: "0px 0px -25% 0px" });
        if (list) io.observe(list);
      }
    }
    function tick(dt) {
      if (!on || !drawn || reduced() || document.hidden || !torn || !torn.isConnected) return;
      if (rest.on) { if (phase === "run") { phase = "wait"; wait = 0.8; box.style.opacity = 0; } return; }   // PERF 5: the page is resting: the pulse waits
      acc += dt; if (acc < 0.032) return; dt = acc; acc = 0;   // PERF 5: a slow glow does not need more than 30 frames a second
      const rak = root.getAttribute("data-rakta") === "on";
      if (flash > 0) { flash *= Math.pow(0.02, dt); if (flash < 0.004) flash = 0; hubDot.style.opacity = flash.toFixed(3); }
      if (phase === "wait") {
        wait -= dt; if (wait > 0) return;
        if (rak && ((performance.now() / 1000) % 1.15) / 1.15 > 0.1) return;   // in the battle the drop leaves on a beat
        phase = "run"; u = 0; dur = Math.min(4.4, Math.max(1.7, litLen / 330)); flash = 1; nodes.forEach((n) => { n.hit = false; });
      }
      u = Math.min(1, u + dt / dur); const s = litLen * easeIO(u), p = at(s);
      const vy = tornTop - curY + p[1];   // PERF 5: from the measured top and the frame's scroll position; it used to read layout on every frame
      nodes.forEach((n) => { if (!n.hit && n.read && n !== target && n.s <= s) { n.hit = true; n.el.classList.remove("ping"); requestAnimationFrame(() => n.el.classList.add("ping")); } });
      if (vy > -200 && vy < window.innerHeight + 200) {
        const a = Math.min(1, u * 8) * (u > 0.95 ? (1 - u) / 0.05 : 1), tl = Math.min(130, s), ox = p[0] - BX, oy = p[1] - BY;
        box.style.transform = `translate3d(${ox.toFixed(1)}px, ${oy.toFixed(1)}px, 0)`; box.style.opacity = a.toFixed(3);
        const q = []; for (let i = 0; i <= 8; i++) q.push(at(s - tl + tl * i / 8));
        tail.setAttribute("points", q.map((v) => (v[0] - ox).toFixed(1) + "," + (v[1] - oy).toFixed(1)).join(" "));
        tailG.setAttribute("x1", (q[0][0] - ox).toFixed(1)); tailG.setAttribute("y1", (q[0][1] - oy).toFixed(1)); tailG.setAttribute("x2", BX); tailG.setAttribute("y2", BY);
      } else box.style.opacity = 0;
      if (u >= 1) {
        phase = "wait"; wait = rak ? 1.6 : 2.6; box.style.opacity = 0;
        const land = target || nodes[0]; land.el.classList.remove("land"); requestAnimationFrame(() => land.el.classList.add("land"));
      }
    }
    let rt = 0; window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { if (torn && torn.isConnected) build(); }, 220); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (torn && torn.isConnected) build(); });
    if (gs) gs.ticker.add((t, dms) => tick(Math.min(dms, 50) / 1000));
    return { build, clear };
  })();

  // ---------- what each page does once mounted ----------
  function mount(name, n) {
    if (gs) ctx = gs.context(() => {
      // reveals: section heads and rows rise in as they arrive
      let k = 0;
      view.querySelectorAll(".ix-row").forEach((row) => {
        if (plain()) return;
        const st = { trigger: row, start: "top 94%", once: true };
        gs.from(row.querySelector(".ix-l"), { x: window.innerWidth < 900 ? 0 : -34, y: window.innerWidth < 900 ? 18 : 0, autoAlpha: 0, duration: 1.0, ease: "power3.out", scrollTrigger: st });
        gs.from(row.querySelector(".ix-r"), { x: window.innerWidth < 900 ? 0 : 34, y: window.innerWidth < 900 ? 18 : 0, autoAlpha: 0, duration: 1.0, ease: "power3.out", delay: 0.06, scrollTrigger: st });
        gs.from(row.querySelector(".ix-node"), { scale: 0.85, autoAlpha: 0, duration: 0.8, ease: "power3.out", scrollTrigger: st });
      });
      const revEls = [...view.querySelectorAll(".sec-head h2, .page-title, .page-lede, .toc-row, .four-card, .card, .book, .sums li")], revRects = revEls.map((el) => el.getBoundingClientRect());   // M10
      revEls.forEach((el, i) => {
        if (plain()) return; const r = revRects[i]; if (r.bottom <= 0) return;
        if (r.top < window.innerHeight) gs.from(el, { y: 40, autoAlpha: 0, duration: 1.0, ease: "power3.out", delay: 0.15 + 0.07 * Math.min(k++, 5) });
        else gs.from(el, { y: 40, autoAlpha: 0, duration: 1.0, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 96%", once: true } });
      });
      // the premise arrives one line at a time
      view.querySelectorAll("[data-lines]").forEach((p) => {
        if (plain()) return;
        const words = p.textContent.split(" "); p.innerHTML = words.map((w) => `<span class="wd" style="display:inline-block">${esc(w)}</span>`).join(" ");
        gs.from(p.querySelectorAll(".wd"), { y: "0.6em", autoAlpha: 0, duration: 0.9, ease: "power3.out", stagger: 0.025, scrollTrigger: { trigger: p, start: "top 80%", once: true } });
      });
      view.querySelectorAll("[data-beat]").forEach((b, i) => { if (!plain() && i) gs.from(b, { autoAlpha: 0.3, y: 24, duration: 1, ease: "power2.out", scrollTrigger: { trigger: b, start: "top 70%", end: "top 30%", scrub: 0.6 } }); });
      // the wheel moves with the home page's sections
      if (name === "home" && ST) view.querySelectorAll("[data-scene]").forEach((sec) => ST.create({ trigger: sec, start: "top 55%", end: "bottom 45%", onToggle: (self) => { if (self.isActive && window.DVGL) window.DVGL.sub(sec.dataset.scene); } }));
    }, view);
    // chapter rows light their point on the wheel
    view.querySelectorAll(".ix-row[data-n], .toc-row[data-n]").forEach((row) => {
      row.addEventListener("pointerenter", (e) => { if (e.pointerType !== "mouse") return; window.dispatchEvent(new CustomEvent("dvr:hoverch", { detail: +row.dataset.n })); sound.tick(); });
      row.addEventListener("pointerleave", () => window.dispatchEvent(new CustomEvent("dvr:hoverch", { detail: 0 })));
    });
    view.querySelectorAll(".follow-form").forEach((f) => {
      const where = f.dataset.where || "page";
      f.addEventListener("submit", () => { const b = f.querySelector("button"); if (b) b.textContent = "Sending"; track("signup-submit-" + where); try { localStorage.setItem("divyarann-subscribed", String(Date.now())); } catch (e) {} });
      if ("IntersectionObserver" in window) { const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); track("signup-seen-" + where); } }); io.observe(f); }
    });
    if (name === "reader") mountReader(n);
    if (name === "home") { requestAnimationFrame(() => thread.build()); setTimeout(() => thread.build(), 1500); }
    if (name === "tears") mountTears();
    if (name === "codex") { drawMap(); { const row = view.querySelector(".dial-b"), on = row && row.querySelector("[aria-pressed=true]"); if (row && on && row.scrollWidth > row.clientWidth) row.scrollLeft = Math.max(0, on.offsetLeft - row.clientWidth / 2 + on.offsetWidth / 2); } view.querySelectorAll(".dial button").forEach((b) => b.addEventListener("click", () => { DVR.setReached(+b.dataset.set); sound.light(); rerender(); })); }
    armSafety(); watchAmbient();
  }
  // PERF 4: the page's endless decorative loops (the scroll cue, the next chapter's ring) only run while their element is on screen
  const ambientIO = "IntersectionObserver" in window ? new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("is-off", !e.isIntersecting))) : null;
  function watchAmbient() { if (!ambientIO) return; ambientIO.disconnect(); view.querySelectorAll(".scroll-cue, .is-next .ix-node").forEach((e) => ambientIO.observe(e)); }
  // the bar steps aside while reading downward and returns the moment the reader scrolls back up (PERF 2: a frame hook, not its own scroll listener)
  let lastY = 0;
  frameHooks.add((y) => { root.classList.toggle("bar-solid", y > 40); if (Math.abs(y - lastY) > 6) { root.classList.toggle("bar-away", y > lastY && y > 280); lastY = y; if (root.classList.contains("bar-away")) closeTools(); } });
  // a safety net: nothing stays invisible if an observer never fires (no scroll on a short page, a paused tab). It is only needed just after a page is made (PERF 4)
  let safetyT = 0;
  function armSafety() {
    clearInterval(safetyT); let k = 0;
    safetyT = setInterval(() => { if (!gs || ++k > 6) { clearInterval(safetyT); return; } view.querySelectorAll(".page-title, .page-lede, .sec-head h2").forEach((el) => { const r = el.getBoundingClientRect(); if (r.top < window.innerHeight && r.bottom > 0 && +getComputedStyle(el).opacity < 0.05) gs.to(el, { autoAlpha: 1, y: 0, duration: 0.6 }); }); }, 1500);
  }
  function rerender() { const y = window.scrollY; const [name, html, n] = resolve(); leavePage(); if (ctx) ctx.revert(); view.innerHTML = html; quiet = true; try { mount(name, n); } finally { quiet = false; } if (lenis) lenis.scrollTo(y, { immediate: true, force: true }); else window.scrollTo(0, y); if (ST) ST.refresh(); }

  // ---------- reading ----------
  const tearline = $("#tearline");
  // the reading line: a hairline crack that wanders a few units either side of the middle of its 16-unit column (a jagged
  // line's first bend could swing far outside the column, which cut the line off in the middle)
  const tlPts = (() => { const R = rng(5), out = [[8, 0]]; let y = 0, side = 1; while (y < 1000) { y = Math.min(1000, y + 12 + R() * 22); out.push([8 + side * (0.8 + R() * 3.2) * (R() < 0.12 ? 1.5 : 1), y]); side = -side; } return out; })();
  const tlD = "M" + tlPts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" L");
  tearline.querySelectorAll("path").forEach((p) => p.setAttribute("d", tlD));
  // lit by a clip in the line's own units, so it always stops exactly at the reading position; a point of light rides on it
  const tlLit = tearline.querySelector(".lit"), SVGNS = "http://www.w3.org/2000/svg";
  const tlDefs = document.createElementNS(SVGNS, "defs"), tlClip = document.createElementNS(SVGNS, "clipPath"), tlRect = document.createElementNS(SVGNS, "rect");
  tlClip.id = "tlClip"; tlClip.setAttribute("clipPathUnits", "userSpaceOnUse"); [["x", -24], ["y", -2], ["width", 64], ["height", 0]].forEach(([k, v]) => tlRect.setAttribute(k, v));
  tlClip.appendChild(tlRect); tlDefs.appendChild(tlClip); tearline.insertBefore(tlDefs, tearline.firstChild); tlLit.setAttribute("clip-path", "url(#tlClip)");
  const tlTip = document.createElement("span"); tlTip.className = "tearline-tip"; tlTip.setAttribute("aria-hidden", "true"); document.body.appendChild(tlTip);
  const tlX = (y) => { for (let i = 1; i < tlPts.length; i++) if (tlPts[i][1] >= y) { const v = (y - tlPts[i - 1][1]) / Math.max(0.01, tlPts[i][1] - tlPts[i - 1][1]); return tlPts[i - 1][0] + (tlPts[i][0] - tlPts[i - 1][0]) * v; } return 8; };
  const tlNotch = document.createElement("button"); tlNotch.type = "button"; tlNotch.className = "tearline-mark"; tlNotch.title = "Back to your bookmark"; tlNotch.setAttribute("aria-label", "Back to your bookmark"); document.body.appendChild(tlNotch);
  // the reading line is also a scroll bar: with a mouse, a click anywhere on it glides to that point of the chapter and a drag follows the pointer; its point of
  // light can be dragged with a finger too (on a touch screen the rest of the line leaves the edge of the screen to scroll the page)
  const tlHit = document.createElement("div"); tlHit.className = "tearline-hit"; tlHit.setAttribute("aria-hidden", "true"); document.body.insertBefore(tlHit, tlTip);
  let tlDrag = null;
  const tlAt = (cy) => Math.min(1, Math.max(0, (cy - tlG.y) / Math.max(1, tlG.h)));
  function tlDown(e) {
    if (!readerSeek || (e.pointerType === "mouse" && e.button !== 0) || (e.currentTarget === tlHit && e.pointerType !== "mouse")) return;
    e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
    tlDrag = { id: e.pointerId, y0: e.clientY, moved: false }; root.classList.add("tl-drag");
    if (e.currentTarget === tlHit) readerSeek(tlAt(e.clientY), false);
  }
  function tlMove(e) {
    if (!tlDrag || e.pointerId !== tlDrag.id || (!tlDrag.moved && Math.abs(e.clientY - tlDrag.y0) < 3)) return;
    tlDrag.moved = true; readerSeek(tlAt(e.clientY), true);
  }
  function tlUp(e) { if (tlDrag && e.pointerId === tlDrag.id) { tlDrag = null; root.classList.remove("tl-drag"); } }
  const tlHover = (on) => (e) => { if (!on && (e.relatedTarget === tlHit || e.relatedTarget === tlTip)) return; root.classList.toggle("tl-hover", on); };
  [tlHit, tlTip].forEach((el) => {
    el.addEventListener("pointerdown", tlDown); el.addEventListener("pointermove", tlMove); ["pointerup", "pointercancel", "lostpointercapture"].forEach((t) => el.addEventListener(t, tlUp));
    el.addEventListener("pointerenter", tlHover(true)); el.addEventListener("pointerleave", tlHover(false));
  });
  // PERF 6: the line's box and the prose's position are measured when the page is laid out (mount, resize, fonts, text size, a bookmark change), not on every
  // scroll event; the per-frame work is arithmetic and a few writes. It used to write the clip, then read the line's rect and the mark's (forced layouts).
  let tlG = { x: 0, y: 0, w: 16, h: 0 };
  function tlMeasure() { const b = tearline.getBoundingClientRect(); tlG = { x: b.left, y: b.top, w: b.width, h: b.height }; }
  function tlSet(p, pm) {
    tlRect.setAttribute("height", (p * 1000 + 2).toFixed(1));
    const px = (q) => tlG.x + tlG.w / 2 + (tlX(q * 1000) - 8) * (tlG.w / 16);
    tlTip.style.transform = `translate(${px(p).toFixed(1)}px, ${(tlG.y + p * tlG.h).toFixed(1)}px)`;
    tlTip.classList.toggle("show", p > 0.002 && p < 0.998);
    const on = pm >= 0; tlNotch.classList.toggle("show", on);
    if (on) tlNotch.style.transform = `translate(${px(pm).toFixed(1)}px, ${(tlG.y + pm * tlG.h).toFixed(1)}px)`;
  }
  window.addEventListener("resize", () => { if (typeof readerScroll === "function") readerScroll(); });
  let readerScroll = null, readerSeek = null, readerHook = null, popY = 0;
  window.addEventListener("scroll", () => { const p = $("#pop"); if (p && p.classList.contains("show") && Math.abs(window.scrollY - popY) > 40) p.classList.remove("show"); }, { passive: true });

  // ---------- the bookmark: one word in each chapter. Held for a moment on a phone, or double-clicked on a computer, it lights
  //            (violet in Akash, a reddish gold in Grahan); the chapter reopens at it, and the same gesture puts it out ----------
  const bookmark = (() => {
    const WORD = /[\p{L}\p{M}\p{N}]+(?:[’'-][\p{L}\p{M}\p{N}]+)*/gu, HOLD = 1000, WAIT = 150, coarse = window.matchMedia("(hover: none) and (pointer: coarse)");
    let prose = null, n = 0, mark = null, kind = "mouse", press = null, swallow = false, hinted = false;
    try { hinted = !!localStorage.getItem("divyarann-bmhint"); } catch (e) {}
    const glow = document.createElement("span"); glow.className = "bm-charge"; glow.setAttribute("aria-hidden", "true"); document.body.appendChild(glow);
    const live = () => !!prose && prose.isConnected;
    const texts = (el) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), out = []; while (w.nextNode()) out.push(w.currentNode); return out; };
    const blockOf = (node) => { let el = node && (node.nodeType === 1 ? node : node.parentNode); while (el && el.parentNode !== prose) el = el.parentNode; return el; };
    const span = (h) => { const r = document.createRange(); r.setStart(h[0], h[1]); r.setEnd(h[0], h[2]); return r; };
    // the word under a point: every word of the paragraph there is measured, and the nearest within reach of the finger wins
    function hitAt(x, y, reach) {
      if (!live()) return null;
      const el = document.elementFromPoint(x, y), block = el && el !== prose && prose.contains(el) ? blockOf(el) : null;
      if (!block || block.classList.contains("scene-break")) return null;
      const r = document.createRange(); let best = null, bd = reach + 0.01;
      for (const t of texts(block)) {
        r.selectNodeContents(t); const tb = r.getBoundingClientRect(); if (y < tb.top - reach || y > tb.bottom + reach) continue;
        WORD.lastIndex = 0; let m;
        while ((m = WORD.exec(t.data))) {
          r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length);
          for (const q of r.getClientRects()) { const d = Math.hypot(Math.max(q.left - x, 0, x - q.right), Math.max(q.top - y, 0, y - q.bottom)); if (d < bd) { bd = d; best = [t, m.index, m.index + m[0].length]; } }
        }
      }
      return best;
    }
    const offsetIn = (block, t, a) => { let k = 0; for (const u of texts(block)) { if (u === t) return k + a; k += u.data.length; } return -1; };
    function locate(b) {
      const bl = prose.children;
      if (bl[b.p]) { let k = 0; for (const t of texts(bl[b.p])) { if (b.o < k + t.data.length) { const a = b.o - k; if (t.data.substr(a, b.w.length) === b.w) return [t, a, a + b.w.length]; break; } k += t.data.length; } }
      // the chapter was revised since: the same word nearest its old place, in its paragraph or the ones round it
      for (const d of [0, 1, -1, 2, -2, 3, -3]) {
        const block = bl[b.p + d]; if (!block) continue; let best = null, k = 0;
        for (const t of texts(block)) { WORD.lastIndex = 0; let m; while ((m = WORD.exec(t.data))) if (m[0] === b.w) { const dist = Math.abs(k + m.index - b.o); if (!best || dist < best[3]) best = [t, m.index, m.index + m[0].length, dist]; } k += t.data.length; }
        if (best) return best.slice(0, 3);
      }
      return null;
    }
    function light(h, cls) { const m = document.createElement("mark"); m.className = "bm" + (cls ? " " + cls : ""); span(h).surroundContents(m); return m; }
    function douse(m) { m.classList.remove("bm-in", "bm-flare"); m.classList.add("bm-out"); setTimeout(() => { const p = m.parentNode; if (!p) return; while (m.firstChild) p.insertBefore(m.firstChild, m); m.remove(); p.normalize(); }, reduced() ? 0 : 700); }
    function flare() { if (!mark) return; mark.classList.remove("bm-in", "bm-flare"); void mark.offsetWidth; mark.classList.add("bm-flare"); }
    function toggle(h) {
      if (mark && mark.contains(h[0])) { douse(mark); mark = null; delete BM[n]; BMG[n] = Date.now(); bmSave(); toast("Bookmark removed"); }
      else {
        const block = blockOf(h[0]), b = { p: [...prose.children].indexOf(block), o: offsetIn(block, h[0], h[1]), w: h[0].data.slice(h[1], h[2]), t: Date.now() };
        if (mark) douse(mark);
        mark = light(h, "bm-in"); BM[n] = b; delete BMG[n]; bmSave(); toast("Bookmarked · the chapter reopens here");
      }
      sound.tick(); if (readerScroll) readerScroll();
    }
    // where the word sits, so the page can be placed with it a little above the middle of the screen
    const yFor = (el) => { const r = el.getBoundingClientRect(); return Math.max(0, window.scrollY + r.top + r.height / 2 - window.innerHeight * 0.45); };
    // phones: hold a word; a light gathers on it for a second, and a move or a scroll lets it go
    function charge(h, off) {
      const b = span(h).getBoundingClientRect(), px = 12, py = 8;
      Object.assign(glow.style, { left: (b.left - px) + "px", top: (b.top - py) + "px", width: (b.width + px * 2) + "px", height: (b.height + py * 2) + "px" });
      glow.classList.toggle("off", off); glow.classList.remove("go"); void glow.offsetWidth; glow.classList.add("go");
    }
    function cancel() { if (!press) return; clearTimeout(press.t0); clearTimeout(press.t1); press = null; glow.classList.remove("go"); }
    // the hold follows touch events, not pointer events: a browser that starts its own long-press handling cancels the
    // pointer but keeps sending touches. Samsung phones also report their screens as touchpads, so "(hover: none)" never
    // matches there: a finger on the page is what turns off text selection in the chapter (.dv-touch)
    document.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") { kind = "mouse"; swallow = false; cancel(); } }, { passive: true });
    document.addEventListener("touchstart", (e) => {
      kind = "touch"; swallow = false; cancel(); root.classList.add("dv-touch");
      const tc = e.touches[0];
      if (e.touches.length !== 1 || !live() || !prose.contains(e.target)) return;
      const h = hitAt(tc.clientX, tc.clientY, 10); if (!h) return;
      const p = press = { x: tc.clientX, y: tc.clientY, at: performance.now() };
      p.t0 = setTimeout(() => charge(h, !!(mark && mark.contains(h[0]))), WAIT);
      p.t1 = setTimeout(() => commit(p), HOLD);
    }, { passive: true });
    function commit(p) {
      if (press !== p) return; cancel();
      const h2 = hitAt(p.x, p.y, 10); if (!h2) return;
      swallow = true; try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(12); } catch (err) {}
      toggle(h2);
    }
    document.addEventListener("touchmove", (e) => { const tc = e.touches[0]; if (press && (e.touches.length > 1 || !tc || Math.hypot(tc.clientX - press.x, tc.clientY - press.y) > 14)) cancel(); }, { passive: true });
    document.addEventListener("touchend", cancel, { passive: true });
    // a browser that claims a still long press for itself cancels the touch: past half the hold, that counts as the hold
    document.addEventListener("touchcancel", () => { if (press && performance.now() - press.at >= 450) commit(press); else cancel(); }, { passive: true });
    window.addEventListener("scroll", cancel, { passive: true });
    // the tap that ends a hold is not also a tap on the word (a glossary note); a long press opens no menu and selects nothing
    document.addEventListener("click", (e) => { if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); } }, true);
    document.addEventListener("contextmenu", (e) => { if (kind !== "mouse" && live() && prose.contains(e.target)) e.preventDefault(); });
    document.addEventListener("selectstart", (e) => { if (kind === "touch" && live() && prose.contains(e.target.nodeType === 1 ? e.target : e.target.parentNode)) e.preventDefault(); });
    // computers: a double-click, without the browser selecting the word first
    document.addEventListener("mousedown", (e) => { if (e.detail > 1 && live() && prose.contains(e.target)) e.preventDefault(); });
    document.addEventListener("dblclick", (e) => {
      if (kind !== "mouse" || !live() || !prose.contains(e.target)) return;
      const h = hitAt(e.clientX, e.clientY, 2); if (!h) return;
      e.preventDefault(); const s = window.getSelection && window.getSelection(); if (s) s.removeAllRanges();
      const pop = $("#pop"); if (pop) pop.classList.remove("show");
      toggle(h);
    });
    tlNotch.addEventListener("click", () => {
      if (!mark || !mark.isConnected) return; const y = yFor(mark);
      if (lenis) lenis.scrollTo(y, { duration: 1.3 }); else window.scrollTo({ top: y, behavior: reduced() ? "auto" : "smooth" });
      setTimeout(flare, reduced() ? 0 : 1100);
    });
    function mount(el, chN, land) {
      cancel(); prose = el; n = chN; mark = null;
      const b = BM[n], h = b ? locate(b) : null;
      if (h) mark = light(h);
      if (!b || !land) return;
      const target = mark || prose.children[b.p]; if (!target) return;
      // reopening the chapter: straight to the bookmark once the type has settled, then the word lights as the page appears
      const jump = () => {
        if (!target.isConnected) return; const y = yFor(target);
        if (lenis) lenis.scrollTo(y, { immediate: true, force: true }); else window.scrollTo(0, y);
        if (readerScroll) readerScroll();
        const greet = () => { if (!target.isConnected) return; flare(); toast("Back at your bookmark"); };
        if (root.classList.contains("is-intro")) { const mo = new MutationObserver(() => { if (!root.classList.contains("is-intro")) { mo.disconnect(); setTimeout(greet, 450); } }); mo.observe(root, { attributes: true, attributeFilter: ["class"] }); }
        else setTimeout(greet, 700);
      };
      // after a laid-out frame, or a moment later in a tab opened behind the current one (which draws no frames)
      let once = false; const run = () => { if (!once) { once = true; jump(); } };
      (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(() => { requestAnimationFrame(() => requestAnimationFrame(run)); setTimeout(run, 160); });
    }
    // where the bookmark lies along the chapter, 0 to 1 (or -1), for the mark on the reading line
    const at = (r) => { if (!mark || !mark.isConnected || !r.height) return -1; const m = mark.getBoundingClientRect(); return Math.min(1, Math.max(0, (m.top + m.height / 2 - r.top) / r.height)); };
    // told once, when they first start reading a chapter
    function hint() { if (hinted) return; hinted = true; try { localStorage.setItem("divyarann-bmhint", "1"); } catch (e) {} setTimeout(() => { if (!Object.keys(BM).length) toast(coarse.matches || root.classList.contains("dv-touch") ? "Hold a word to leave a bookmark" : "Double-click a word to leave a bookmark", 4200); }, 600); }
    return { mount, at, hint };
  })();

  function mountReader(n) {
    const prose = $("#prose"), end = $("#chEnd");
    bookmark.mount(prose, n, landing);
    let pg = { top: 0, h: 1, pm: -1 };
    const onScroll = (y) => { if (!prose || !prose.isConnected) return; if (y == null) y = window.pageYOffset; const p = Math.min(1, Math.max(0, (window.innerHeight * 0.6 - (pg.top - y)) / pg.h)); tlSet(p, pg.pm); if (p > 0.04) bookmark.hint(); if (p > 0.08) track(`ch${n}-start`); if (p >= 0.5) track(`ch${n}-half`); };
    const measure = () => { if (!prose || !prose.isConnected) return; tlMeasure(); const r = prose.getBoundingClientRect(); pg = { top: r.top + window.pageYOffset, h: Math.max(1, r.height), pm: bookmark.at(r) }; onScroll(); };
    if (readerHook) frameHooks.delete(readerHook); readerHook = onScroll; frameHooks.add(onScroll);
    readerScroll = measure; measure();
    // the reading line as a scroll bar: the scroll position that puts the reading point at p of the chapter (onScroll the other way round)
    readerSeek = (p, now) => {
      if (!prose.isConnected || !root.classList.contains("on-reader")) return;
      const y = Math.max(0, Math.min(document.documentElement.scrollHeight - window.innerHeight, pg.top + p * pg.h - window.innerHeight * 0.6));
      if (lenis) lenis.scrollTo(y, now ? { immediate: true, force: true } : { duration: 0.9, force: true }); else window.scrollTo({ top: y, behavior: now || reduced() ? "auto" : "smooth" });
    };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
    if (window.ResizeObserver) { const ro = new ResizeObserver(() => { if (prose.isConnected) measure(); else ro.disconnect(); }); ro.observe(prose); }
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { io.disconnect(); track(`ch${n}-done`); if (DVR.markRead(n)) ritual(n); } }), { rootMargin: "0px 0px -30% 0px" });
    io.observe(end);
    // word help
    const pop = $("#pop"), gl = Object.fromEntries(C.glossary.map((g) => [g.id, g]));
    prose.addEventListener("click", (e) => { const w = e.target.closest(".w"); if (!w) { pop.classList.remove("show"); return; } const g = gl[w.dataset.g]; if (!g) return; const r = w.getBoundingClientRect();
      pop.innerHTML = `<b>${esc(g.term)}</b>${esc(g.def)}`; pop.style.left = Math.min(window.innerWidth - 316, Math.max(12, r.left)) + "px"; pop.style.top = (r.bottom + 10) + "px"; pop.classList.add("show"); popY = window.scrollY; sound.tick(); });
  }
  // finishing a chapter (the first time): the docked shield flares, and a note beside it says what opened in the codex, with the way there (2026-10-21, the
  // user's idea). Without anything new in the codex the old line says a point is lit
  const unlock = (() => {
    const glow = document.createElement("span"); glow.className = "dock-glow"; glow.setAttribute("aria-hidden", "true");
    const note = document.createElement("a"); note.className = "unlock-note"; note.href = "/codex/";   // hidden (not just see-through) until it is shown: an empty link with no name
    document.body.append(glow, note);
    let t = 0;
    const hide = () => { clearTimeout(t); note.classList.remove("show"); };
    note.addEventListener("click", hide);
    const dock = () => {   // where the shield sits: the wheel knows; the reading dock's own numbers if it cannot say
      try { if (window.DVGL && window.DVGL.__pr) { const S = window.DVGL._dbg().S; if (S.r > 0) return { x: S.cx, y: S.cy, r: S.r }; } } catch (e) {}
      const ph = window.innerWidth < 700; return { x: window.innerWidth - (ph ? 40 : 64), y: window.innerHeight - (ph ? 40 : 64), r: ph ? 24 : 38 };
    };
    const count = (k, one, many) => k ? `${k} ${k === 1 ? one : many}` : "";
    function show(n) {
      const entries = C.codex.filter((e) => e.ch === n).length, facts = C.cards.reduce((a, k) => a + k.facts.filter((f) => f.ch === n).length, 0), places = C.places.filter((q) => q.ch === n).length;
      if (!entries && !facts && !places) return false;
      const d = dock(), size = 8 * d.r, more = [count(facts, "fact", "facts"), count(places, "place", "places")].filter(Boolean).join(", ");
      Object.assign(glow.style, { left: (d.x - size / 2).toFixed(0) + "px", top: (d.y - size / 2).toFixed(0) + "px", width: size.toFixed(0) + "px", height: size.toFixed(0) + "px" });
      glow.classList.remove("go"); void glow.offsetWidth; glow.classList.add("go");
      note.innerHTML = `<span class="u-k">Chapter ${WORDS[n]} · unlocked</span><b>${entries ? count(entries, "codex entry", "codex entries") : more}</b>${entries && more ? `<span class="un-more">and ${more}</span>` : ""}<span class="un-go">Open the codex →</span>`;
      note.style.right = Math.max(12, window.innerWidth - (d.x - d.r * 1.5 - 14)).toFixed(0) + "px";
      note.style.top = Math.max(12, Math.min(window.innerHeight - note.offsetHeight - 12, d.y - note.offsetHeight / 2)).toFixed(0) + "px";
      const tip = $("#toast"); if (tip) tip.classList.remove("show");   // a passing tip (the bookmark hint) gives way
      clearTimeout(t); requestAnimationFrame(() => note.classList.add("show")); t = setTimeout(hide, 8000);
      return true;
    }
    return { show, hide };
  })();
  function ritual(n) { sound.light(); if (!unlock.show(n)) toast(`Chapter ${WORDS[n]} · a point is lit`); if (window.DVGL) window.DVGL.light(n); }
  const rsBase = matchMedia("(max-width: 860px)").matches ? 18 : 20; let rs = rsBase; try { rs = +localStorage.getItem("divyarann-size") || rsBase; } catch (e) {} root.style.setProperty("--rs", rs + "px");
  // the text size and the colours are a reader's own: when they were last chosen goes with them, so the newest choice wins on every device (fromAccount: brought by it)
  const prefsTouched = () => { try { localStorage.setItem("divyarann-prefs-t", Date.now()); } catch (e) {} changed(); };
  const setRs = (v, fromAccount) => { rs = Math.max(16, Math.min(26, v)); root.style.setProperty("--rs", rs + "px"); try { localStorage.setItem("divyarann-size", rs); } catch (e) {} if (!fromAccount) prefsTouched(); if (ST) ST.refresh(); if (readerScroll) readerScroll(); sizeEnds(); };
  const aMinus = $("#aMinus"), aPlus = $("#aPlus");
  const sizeEnds = () => { aMinus.disabled = rs <= 16; aPlus.disabled = rs >= 26; };   // 16 to 26 px: at either end the button is dimmed and does nothing
  aMinus.addEventListener("click", () => setRs(rs - 1)); aPlus.addEventListener("click", () => setRs(rs + 1)); sizeEnds();

  // ---------- small things ----------
  function toast(m, ms) { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), ms || 2600); }
  window.DVToast = toast;
  const menuBtn = $("#menuBtn"), menuLbl = menuBtn.querySelector(".mb-t"), appEl = $("#app");
  // closing the menu tells the wheel too (it stayed in the menu's pose on the next page, and after Escape). now: at once, with no wipe (behind the closed tear)
  function closeMenu(now) {
    const was = root.classList.contains("menu-open");
    if (now && was) { root.classList.add("menu-snap"); requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("menu-snap"))); }
    root.classList.remove("menu-open"); menuBtn.setAttribute("aria-expanded", "false"); menuLbl.textContent = "Menu"; $("#menu").setAttribute("aria-hidden", "true"); $("#menu").inert = true; appEl.inert = false; if (lenis) lenis.start();
    if (was && window.DVGL) window.DVGL.menu(false);
  }
  menuBtn.addEventListener("click", (e) => {
    const open = !root.classList.contains("menu-open"); closeTools();
    root.classList.toggle("menu-open", open); menuBtn.setAttribute("aria-expanded", String(open)); menuLbl.textContent = open ? "Close" : "Menu"; $("#menu").setAttribute("aria-hidden", String(!open)); $("#menu").inert = !open; appEl.inert = open;
    sound.tick(); if (lenis) open ? lenis.stop() : lenis.start(); if (window.DVGL) window.DVGL.menu(open);
    if (open && e.detail === 0) { const a = $(".menu a.is-on") || $(".menu a"); if (a) requestAnimationFrame(() => a.focus({ preventScroll: true })); }   // opened from the keyboard: focus goes into the list
  });
  // the display sheet (phones): the text size, the colours and the sound behind one Aa button
  const toolsBtn = $("#toolsBtn");
  function closeTools() { if (!root.classList.contains("tools-open")) return; root.classList.remove("tools-open"); toolsBtn.setAttribute("aria-expanded", "false"); }
  toolsBtn.addEventListener("click", () => { const open = !root.classList.contains("tools-open"); root.classList.toggle("tools-open", open); toolsBtn.setAttribute("aria-expanded", String(open)); sound.tick(); });
  document.addEventListener("pointerdown", (e) => { if (root.classList.contains("tools-open") && !(e.target.closest && e.target.closest("#barTools, #toolsBtn"))) closeTools(); }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (root.classList.contains("menu-open")) { closeMenu(); menuBtn.focus({ preventScroll: true }); }
    else if (root.classList.contains("tools-open")) { closeTools(); toolsBtn.focus({ preventScroll: true }); }
  });
  $("#skip").addEventListener("click", (e) => { e.preventDefault(); if (root.classList.contains("is-intro") && $("#holdSkip")) $("#holdSkip").click(); else view.focus(); });   // the in-page link would otherwise be taken for a page change
  // 7 November 2026 (launch audit app-2, app-3): the choice is compared with the pending one, not the attribute that is written 350 ms later (a quick second click was lost or
  // doubled the eclipse), the wheel starts fetching the other colours at the click, or as the pointer reaches the button (it used to start 350 ms later and often swapped after
  // the eclipse had passed), and the colours change at once when no eclipse is drawn (reduced motion, a still page, no wheel)
  let palTarget = null, palTimer = 0;
  function setPalette(p, fromAccount) {
    const cur = palTarget || root.getAttribute("data-palette") || "akash";
    if (cur === p) return;
    palTarget = p; clearTimeout(palTimer);
    if (window.DVGL && window.DVGL.prefetchPalette) window.DVGL.prefetchPalette(p);
    const shown = !!(window.DVGL && window.DVGL.eclipse && window.DVGL.eclipse());
    // the colours change in one step behind the wheel's eclipse: with the page's colour transitions left on, about seventy elements each animated
    // their own colours frame by frame (a slow phone dropped frames for two seconds, 2026-10-26)
    const apply = () => { palTimer = 0; root.classList.add("pal-switching"); if (palTarget === "grahan") root.setAttribute("data-palette", "grahan"); else root.removeAttribute("data-palette"); palTarget = null; requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("pal-switching"))); };
    if (shown) palTimer = setTimeout(apply, 350); else apply();
    document.querySelectorAll(".pal button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.p === p))); try { localStorage.setItem("divyarann-palette", p); } catch (e) {}
    if (!fromAccount) { prefsTouched(); sound.tick(); }
  }
  document.querySelectorAll(".pal button").forEach((b) => {
    b.addEventListener("click", () => setPalette(b.dataset.p));
    const pre = () => { if (window.DVGL && window.DVGL.prefetchPalette) window.DVGL.prefetchPalette(b.dataset.p); };
    b.addEventListener("pointerenter", pre, { passive: true }); b.addEventListener("focus", pre);
  });
  if (root.getAttribute("data-palette") === "grahan") document.querySelectorAll(".pal button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.p === "grahan")));
  $("#sndBtn").addEventListener("click", () => sound.set(!sound.on));

  // ---------- phones (off since 8 November 2026, see below): the book fills the screen. A browser grants full screen only from a tap, so the first tap asks for
  //            it, and so does every tap after the reader leaves it. iPhones give pages no full screen: added to the Home
  //            Screen, the site opens as an app without the browser's bars (the manifest), and they are told so once ----------
  (() => {
    const phone = navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 600;
    const app = (window.matchMedia && window.matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches) || navigator.standalone === true;
    if (!phone || app) return;
    const req = root.requestFullscreen || root.webkitRequestFullscreen, on = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    // 8 November 2026, the author testing on a OnePlus Nord CE2: the site forced full screen too often. Pages no longer ask for it; only iPhones keep the one hint (?fs=1 brings the old request back for testing)
    if (!/[?&]fs=1/.test(location.search) && req) return;
    if (req && (document.fullscreenEnabled || document.webkitFullscreenEnabled)) {
      let asking = false;
      const ask = (e) => {
        if (e && e.target && e.target.closest && e.target.closest("#acct, .acct, .acct-ask, a[target], a[href^='http']")) return;   // P3
        if (asking || on() || (navigator.userActivation && !navigator.userActivation.isActive)) return;
        asking = true;
        try { const p = req.call(root, { navigationUI: "hide" }); if (p && p.then) p.then(() => { asking = false; }, () => { asking = false; }); else asking = false; } catch (e) { asking = false; }
      };
      document.addEventListener("touchend", ask, { passive: true }); document.addEventListener("click", ask, { passive: true });
      return;
    }
    if (!/iP(hone|od)/.test(navigator.userAgent)) return;
    let told = false; try { told = !!localStorage.getItem("divyarann-fshint"); } catch (e) {}
    if (told) return;
    const tell = () => { try { localStorage.setItem("divyarann-fshint", "1"); } catch (e) {} setTimeout(() => toast("Full screen: Share, then Add to Home Screen", 5200), 3500); };
    if (!root.classList.contains("is-intro")) tell();
    else { const mo = new MutationObserver(() => { if (!root.classList.contains("is-intro")) { mo.disconnect(); tell(); } }); mo.observe(root, { attributes: true, attributeFilter: ["class"] }); }
  })();

  // ---------- the threshold: the first visit is an opening act, a return is a glance ----------
  const intro = $("#intro"), hold = $("#hold"), holdBtn = $("#holdBtn"), fg = holdBtn.querySelector(".fg");
  const iPts = jagged([20, 0], [20, 1000], 6, 0.1, rng(3)), iPath = intro.querySelector(".intro-line path");
  iPath.setAttribute("d", "M" + iPts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" L"));
  // the bolt's stroke does not scale with its box, so its dashes are measured on the screen: its length is the path's length on screen, not getTotalLength()
  // (in the drawing's own units, about 1006), which left the lower part of the bolt undrawn on any screen taller than that. Once drawn it is shown whole
  const iSvg = intro.querySelector(".intro-line");
  const iScreenLen = () => { const b = iSvg.getBoundingClientRect(), sx = b.width / 80, sy = b.height / 1000; let L = 0; for (let i = 1; i < iPts.length; i++) L += Math.hypot((iPts[i][0] - iPts[i - 1][0]) * sx, (iPts[i][1] - iPts[i - 1][1]) * sy); return Math.ceil(L) + 2; };
  const iWhole = () => { iPath.style.strokeDasharray = "none"; iPath.style.strokeDashoffset = "0"; };
  const iLen = iScreenLen();
  iPath.style.strokeDasharray = iLen; iPath.style.strokeDashoffset = iLen;
  let entered = false;
  function enter(withSound) {
    if (entered) return; entered = true;
    try { localStorage.setItem("divyarann-seen", "1"); } catch (e) {}
    if (withSound) sound.set(true);
    if (!root.classList.contains("returning") && !root.classList.contains("dv-direct") && !window.DV_FAILSAFE) track(withSound ? "door-enter-sound" : "door-enter-silent");
    if (window.DVGL) window.DVGL.open();
    const done = () => { root.classList.remove("is-intro"); root.classList.add("entered"); intro.remove(); if (ST) ST.refresh(); };
    if (gs && !reduced()) gs.timeline({ onComplete: done }).to(hold, { autoAlpha: 0, duration: 0.4 }, 0).to(intro.querySelectorAll(".intro-count, .intro-word"), { autoAlpha: 0, duration: 0.6 }, 0).to(iPath, { opacity: 0, duration: 0.8 }, 0.2).add(() => { root.classList.remove("is-intro"); root.classList.add("entered"); }, 0.35);
    else done();
  }
  function runIntro() {
    const returning = root.classList.contains("returning"), n = DVR.reached();
    if (window.DV_FAILSAFE) { if (window.DVGL) window.DVGL.intro(true); enter(false); return; }   // 7 November 2026 (audit shell-1): the head's failsafe already hid the threshold (app.js was late): go straight in
    // a tagged link (?ref= or ?utm_source=) or a chapter's own address goes straight in: the threshold stays for people who type the home address
    // (week one of the reader-growth plan, 12 November 2026; the head script set dv-direct and never showed the threshold)
    if (root.classList.contains("dv-direct")) { track("door-direct"); if (window.DVGL) window.DVGL.intro(true); enter(false); return; }
    track(returning ? "door-return" : "door-shown");
    $("#introLabel").textContent = "of 18 lit";
    if (window.DVGL) window.DVGL.intro(returning);
    if (!gs || reduced()) { iWhole(); $("#introNum").textContent = pad(n); if (returning) setTimeout(() => enter(false), 300); else hold.classList.add("ready"); return; }
    // the count keeps its element: a reader who enters before it has finished removes the threshold, and looking the element up again then threw on every frame
    // until the count ended, which stopped every later ticker listener (the wheel's wipe stood still for a third of a second)
    const num = { v: 0 }, numEl = $("#introNum");
    const tl = gs.timeline();
    tl.to(iPath, { strokeDashoffset: 0, duration: returning ? 0.7 : 1.6, ease: "power2.inOut", onComplete: iWhole }, returning ? 0 : 0.3)
      .to(num, { v: n, duration: returning ? 0.6 : 1.8, ease: "power2.out", onUpdate: () => { numEl.textContent = pad(Math.round(num.v)); } }, returning ? 0.1 : 0.8);
    if (returning) tl.add(() => enter(false), 1.3);
    else tl.add(() => hold.classList.add("ready"), 3.2);
  }
  let holdT = null;
  const startHold = (e) => { e.preventDefault(); if (!gs) { enter(true); return; } holdT = gs.to(fg, { strokeDashoffset: 0, duration: 0.9, ease: "none", onComplete: () => enter(true) }); };
  const stopHold = () => { if (holdT && !entered) { holdT.kill(); gs.to(fg, { strokeDashoffset: 264, duration: 0.2, ease: "power2.out" }); } };
  holdBtn.addEventListener("pointerdown", startHold); ["pointerup", "pointerleave", "pointercancel"].forEach((t) => holdBtn.addEventListener(t, stopHold));
  holdBtn.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") enter(true); });
  $("#holdSkip").addEventListener("click", () => enter(false));

  // ---------- reader accounts (2026-10-25, the user's request): signing in keeps a reader's chapters, bookmarks, text size and colours in their account
  //            (Firebase, project divyarann-site, the free plan), so they follow them to any device; a guest reads on this device alone, as before.
  //            Google's code loads only when someone signs in, or has signed in on this device before. A verified address is asked onto the chapter
  //            emails once per account (Kit sends its own confirmation). Without config.json "accounts" none of this shows ----------
  const acct = (() => {
    const A = C.accounts, CHOICE = "divyarann-acct";
    const ls = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} } };
    const menuRow = $("#menuAcct");
    if (!A) { if (menuRow) menuRow.remove(); return { nudge: () => "", open() {}, state: () => ({ on: false }) }; }
    const choice = () => ls.get(CHOICE);   // "user" (signed in on this device), "guest" (chose to read here alone), or nothing yet
    // in-app browsers (Instagram's, Facebook's) are refused by Google's sign-in window: there, email and password, or the real browser
    const inApp = /FBAN|FBAV|FB_IAB|Instagram|Line\/|; wv\)|Snapchat|musical_ly|TikTok/i.test(navigator.userAgent);
    let fb = null, loading = null, user = null, rec = null, busy = false, again = false, pushT = 0, applying = false, lastSync = 0, state = "";

    // ---- what follows a reader between devices, as one small record ----
    const sorted = (o) => (o && typeof o === "object" && !Array.isArray(o)) ? Object.keys(o).sort().reduce((a, k) => (a[k] = sorted(o[k]), a), {}) : o;
    const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
    function here() {
      const read = {}, bookmarks = {};
      for (const k in P.read) read[k] = +P.read[k] || 1;
      for (const k in BMG) bookmarks[k] = { gone: true, t: +BMG[k] || 0 };
      for (const k in BM) bookmarks[k] = BM[k];
      return { v: 1, read, reset: +P.reset || 0, bookmarks, prefs: { size: rs, palette: root.getAttribute("data-palette") || "akash", t: +ls.get("divyarann-prefs-t") || 0 } };
    }
    // a: this device, b: the account. The later "read up to" set by hand wins, then every chapter finished after it on either side; each chapter's newest
    // bookmark (or its removal) wins; the newest choice of text size and colours wins
    function merge(a, b) {
      const [base, other] = (+b.reset || 0) > (+a.reset || 0) ? [b, a] : [a, b], reset = +base.reset || 0;
      const read = Object.assign({}, base.read || {});
      for (const k in other.read || {}) { const t = +other.read[k] || 1; if (!reset || t > reset) read[k] = read[k] ? Math.min(+read[k], t) : t; }
      const bookmarks = {};
      for (const k of new Set([...Object.keys(a.bookmarks || {}), ...Object.keys(b.bookmarks || {})])) {
        const x = (a.bookmarks || {})[k], y = (b.bookmarks || {})[k];
        bookmarks[k] = !x ? y : !y ? x : (+y.t || 0) > (+x.t || 0) ? y : x;
      }
      const prefs = ((b.prefs || {}).t || 0) > ((a.prefs || {}).t || 0) ? b.prefs : (a.prefs || b.prefs);
      const out = { v: 1, read, reset, bookmarks, prefs };
      if (a.kit || b.kit) out.kit = a.kit || b.kit;
      return out;
    }
    // the merged record becomes this device's: true if anything a reader can see changed
    function apply(r) {
      const before = JSON.stringify([P.read, BM, rs, root.getAttribute("data-palette") || "akash"]);
      applying = true;
      P.read = {}; for (const k in r.read || {}) P.read[k] = r.read[k]; P.reset = r.reset || 0; P.demo = 0;
      for (const k in BM) delete BM[k]; for (const k in BMG) delete BMG[k];
      for (const k in r.bookmarks || {}) { const b = r.bookmarks[k]; if (!b) continue; if (b.gone) BMG[k] = b.t; else BM[k] = b; }
      save(); bmSave();
      const pr = r.prefs || {};
      if (pr.t) ls.set("divyarann-prefs-t", String(pr.t));
      if (pr.size && pr.size !== rs) setRs(+pr.size, true);
      if (pr.palette && pr.palette !== (root.getAttribute("data-palette") || "akash")) setPalette(pr.palette, true);
      applying = false;
      return before !== JSON.stringify([P.read, BM, rs, pr.palette || root.getAttribute("data-palette") || "akash"]);
    }
    // the page shows what came from the account (a chapter keeps its place: only the count and the wheel follow there)
    function refresh() { updateCount(); fire(); if (current && current.name !== "reader") rerender(); }

    // ---- Firebase, loaded on demand ----
    function load() {
      if (loading) return loading;
      const base = `https://www.gstatic.com/firebasejs/${A.sdk}/`;
      loading = Promise.all(["firebase-app", "firebase-auth", "firebase-firestore-lite"].map((m) => import(base + m + ".js"))).then(([app, auth, fs]) => {
        const a = app.initializeApp(A.firebase), au = auth.getAuth(a); au.languageCode = "en";
        fb = { auth, fs, au, db: fs.getFirestore(a) };
        auth.onAuthStateChanged(au, signedIn);
        return fb;
      }).catch((e) => { loading = null; throw e; });
      return loading;
    }
    const docRef = () => fb.fs.doc(fb.db, "readers", user.uid);
    const write = (r) => fb.fs.setDoc(docRef(), Object.assign({}, r, { updated: fb.fs.serverTimestamp() }));
    // read the account, merge it with this device, keep the result in both places. Out of reach (offline, or the free plan's day used up): this device
    // keeps everything and the next change, or the next return to the tab, tries again
    async function sync() {
      if (!user || !fb) return;
      if (busy) { again = true; return; }
      busy = true; clearTimeout(pushT);
      try {
        const snap = await fb.fs.getDoc(docRef()), remote = snap.exists() ? snap.data() : {};
        delete remote.updated;
        const m = merge(here(), remote), moved = apply(m);
        if (!snap.exists() || !same(remote, m)) await write(m);
        rec = m; lastSync = Date.now(); state = "saved";
        if (moved) refresh();
        await askKit();
      } catch (e) { state = "unreachable"; }
      busy = false; paint();
      if (again) { again = false; soon(800); }
    }
    function soon(ms) { if (!user) return; clearTimeout(pushT); pushT = setTimeout(sync, ms == null ? 2500 : ms); }
    synced = () => { if (!applying && user) soon(); };
    document.addEventListener("visibilitychange", () => {
      if (!user) return;
      if (document.visibilityState === "hidden" && pushT) sync();   // leaving with a change not yet saved
      else if (document.visibilityState === "visible" && Date.now() - lastSync > 60000) sync();   // back from reading elsewhere
    });
    // the chapter emails: once per account, for an address its owner has shown is theirs (Google's are; an email sign-up's after its link is opened)
    async function askKit() {
      if (!user || !user.email || !user.emailVerified || !C.newsletter || !rec || rec.kit) return;
      try {
        const body = new URLSearchParams(); body.set(C.newsletter.field, user.email);
        await fetch(C.newsletter.action, { method: "POST", mode: "no-cors", body });
        rec = Object.assign({}, rec, { kit: Date.now() }); await write(rec);
      } catch (e) {}
    }
    function signedIn(u) {
      const was = !!user; user = u || null;
      if (user) { ls.set(CHOICE, "user"); ask.hide(); sync(); }
      else { rec = null; state = ""; if (choice() === "user") ls.set(CHOICE, "guest"); if (was) refresh(); }
      paint();
    }

    // ---- the account window ----
    const G = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
    const win = document.createElement("div");
    win.className = "acct"; win.id = "acct"; win.hidden = true; win.setAttribute("data-lenis-prevent", "");   // it scrolls while Lenis is stopped (audit shell-2)
    win.setAttribute("role", "dialog"); win.setAttribute("aria-modal", "true"); win.setAttribute("aria-labelledby", "acctT");
    win.innerHTML = `<div class="acct-in">
      <button type="button" class="acct-x" data-close aria-label="Close">×</button>
      <div class="acct-out">
        <h2 id="acctT">Sign in to save your progress on multiple devices</h2>
        <p class="acct-lead">Your chapters, bookmarks and settings follow you to any phone or computer you sign in on.</p>
        <button type="button" class="acct-g" id="acG">${G}<span>Continue with Google</span></button>
        <p class="acct-note" id="acInApp" hidden>Google sign-in does not open inside this app. Sign in with email below, or open divyarann.com in your browser.</p>
        <p class="acct-or"><span>or with email</span></p>
        <form class="acct-form" id="acForm" novalidate>
          <label for="acEmail">Email</label><input id="acEmail" type="email" autocomplete="email" inputmode="email" spellcheck="false" autocapitalize="none" enterkeyhint="next">
          <label for="acPass">Password</label><input id="acPass" type="password" autocomplete="current-password" enterkeyhint="go">
          <div class="acct-row"><button type="submit" class="cta" id="acIn">Sign in</button><button type="button" class="cta ghost" id="acNew">Create account</button></div>
          <button type="button" class="acct-link" id="acForgot">Forgot your password?</button>
        </form>
        <p class="acct-msg" id="acMsg" role="status" aria-live="polite"></p>
        <p class="acct-fine">Signing in also brings you one email when each new chapter is released: Kit, the mail service, asks you to confirm first, and every email has a one-click unsubscribe. <a href="/about/">Privacy</a></p>
        <p class="acct-guest-row"><button type="button" class="acct-guest" data-guest>Continue as a guest</button><span>and read on this device only</span></p>
      </div>
      <div class="acct-on" hidden>
        <h2>Signed in</h2>
        <p class="acct-who" id="acWho"></p>
        <p class="acct-state" id="acState"></p>
        <p class="acct-note" id="acVerify" hidden>Open the link we emailed you to confirm your address, and the chapter emails will follow. <button type="button" class="acct-link" id="acResend">Send it again</button></p>
        <div class="acct-row"><button type="button" class="cta ghost" id="acOut">Sign out</button></div>
        <button type="button" class="acct-link acct-del" id="acDel">Delete my account</button>
        <div class="acct-confirm" id="acConfirm" hidden><p>This deletes your account and the progress saved in it. What is on this device stays.</p>
          <div class="acct-row"><button type="button" class="cta" id="acDelYes">Delete it</button><button type="button" class="cta ghost" id="acDelNo">Keep it</button></div></div>
        <p class="acct-msg" id="acMsg2" role="status" aria-live="polite"></p>
      </div></div>`;
    document.body.appendChild(win);
    const q = (s) => win.querySelector(s);
    const say = (m) => { (user ? q("#acMsg2") : q("#acMsg")).textContent = m || ""; };
    const WHY = {
      "auth/invalid-credential": "That email and password do not match. Check both, or use Forgot your password.",
      "auth/wrong-password": "That email and password do not match. Check both, or use Forgot your password.",
      "auth/user-not-found": "That email and password do not match. Check both, or use Forgot your password.",
      "auth/invalid-email": "That email address does not look right.",
      "auth/missing-password": "Enter your password.",
      "auth/email-already-in-use": "There is already an account with that email. Sign in instead, or continue with Google if you made it that way.",
      "auth/weak-password": "Use a longer password: at least 8 characters.",
      "auth/too-many-requests": "Too many tries for now. Wait a few minutes, then try again.",
      "auth/network-request-failed": "No connection. Check your internet and try again.",
      "auth/popup-blocked": "Your browser blocked the Google window. Allow pop-ups for divyarann.com, or sign in with email.",
      "auth/account-exists-with-different-credential": "That email already has an account. Sign in the way you made it.",
      "auth/requires-recent-login": "For your safety, sign out and sign in again, then delete your account.",
      "auth/quota-exceeded": "Sign-in is busy today. Please try again tomorrow; your progress stays on this device.",
      "auth/operation-not-allowed": "That way of signing in is not available yet.",
    };
    const why = (e) => WHY[e && e.code] || "Something went wrong. Please try again.";
    let opener = null, hideT = 0;
    function open() {
      clearTimeout(hideT);   // a window reopened while it was still closing (sign in, then straight to Sign out) was hidden by the closing's own timer
      opener = document.activeElement; closeMenu(); ask.hide();
      paint(); say(""); win.hidden = false; root.classList.add("acct-open"); if (lenis) lenis.stop();
      requestAnimationFrame(() => { void win.offsetWidth; win.classList.add("show"); const f = user ? q("#acOut") : (inApp ? q("#acEmail") : q("#acG")); if (f) f.focus(); });
      if (!user) load().catch(() => {});   // the code is ready by the time they choose
    }
    function close() {
      if (win.hidden) return;
      win.classList.remove("show"); root.classList.remove("acct-open"); if (lenis) lenis.start();
      clearTimeout(hideT); hideT = setTimeout(() => { win.hidden = true; q("#acConfirm").hidden = true; }, reduced() ? 0 : 300);
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    }
    function guest() { ls.set(CHOICE, "guest"); close(); ask.hide(); paint(); }
    win.addEventListener("click", (e) => { if (e.target === win || e.target.closest("[data-close]")) close(); else if (e.target.closest("[data-guest]")) guest(); });
    win.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.stopPropagation(); close(); return; }
      if (e.key !== "Tab") return;   // the window keeps the keyboard while it is open
      const fs = [...win.querySelectorAll("button, input, a[href]")].filter((el) => el.offsetParent !== null && !el.disabled);
      if (!fs.length) return; const first = fs[0], last = fs[fs.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    const welcome = () => { close(); toast("Signed in · your progress is saved to your account", 3600); };
    q("#acG").addEventListener("click", async () => {
      if (inApp) { say(q("#acInApp").textContent); return; }
      say("Opening Google…");
      try {
        await load(); const p = new fb.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" });
        await fb.auth.signInWithPopup(fb.au, p); welcome();
      } catch (e) { say(e && (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") ? "" : why(e)); }
    });
    async function byEmail(create) {
      const em = q("#acEmail").value.trim(), pw = q("#acPass").value;
      if (!em) { say("Enter your email address."); q("#acEmail").focus(); return; }
      if (!pw) { say(create ? "Choose a password: at least 8 characters." : "Enter your password."); q("#acPass").focus(); return; }
      if (create && pw.length < 8) { say("Use a longer password: at least 8 characters."); q("#acPass").focus(); return; }
      say(create ? "Making your account…" : "Signing in…");
      try {
        await load();
        if (create) {
          const cr = await fb.auth.createUserWithEmailAndPassword(fb.au, em, pw);
          try { await fb.auth.sendEmailVerification(cr.user, { url: location.origin + "/" }); } catch (e) {}
          close(); toast(`Account made · open the link sent to ${em} to confirm it`, 6000);
        } else { await fb.auth.signInWithEmailAndPassword(fb.au, em, pw); welcome(); }
      } catch (e) { say(why(e)); }
    }
    q("#acForm").addEventListener("submit", (e) => { e.preventDefault(); byEmail(false); });
    q("#acNew").addEventListener("click", () => { q("#acPass").autocomplete = "new-password"; byEmail(true); });
    q("#acForgot").addEventListener("click", async () => {
      const em = q("#acEmail").value.trim();
      if (!em) { say("Type your email address above, then choose Forgot your password again."); q("#acEmail").focus(); return; }
      try { await load(); await fb.auth.sendPasswordResetEmail(fb.au, em, { url: location.origin + "/" }); say(`If there is an account for ${em}, a link to choose a new password is on its way.`); }
      catch (e) { say(why(e)); }
    });
    q("#acResend").addEventListener("click", async () => { try { await fb.auth.sendEmailVerification(user, { url: location.origin + "/" }); say("Sent. Look in your inbox, and in Promotions or Spam."); } catch (e) { say(why(e)); } });
    q("#acOut").addEventListener("click", async () => {
      try { if (pushT) await sync(); await fb.auth.signOut(fb.au); ls.set(CHOICE, "guest"); close(); toast("Signed out · your progress stays on this device too", 3600); }
      catch (e) { say(why(e)); }
    });
    q("#acDel").addEventListener("click", () => { q("#acConfirm").hidden = false; q("#acDelNo").focus(); });
    q("#acDelNo").addEventListener("click", () => { q("#acConfirm").hidden = true; q("#acDel").focus(); });
    q("#acDelYes").addEventListener("click", async () => {
      try { say("Deleting…"); await fb.fs.deleteDoc(docRef()); await fb.auth.deleteUser(user); ls.set(CHOICE, "guest"); close(); toast("Your account is deleted · your progress stays on this device", 4200); }
      catch (e) { say(why(e)); }
    });
    // on the next return, a reader who made their account by email may have opened the link since
    window.addEventListener("focus", () => { if (user && !user.emailVerified && user.providerData.some((p) => p.providerId === "password")) user.reload().then(() => { if (user && user.emailVerified) { paint(); askKit(); } }).catch(() => {}); });

    // ---- the small choice at the threshold: once, skippable, never in the way ----
    const ask = (() => {
      const el = document.createElement("aside");
      el.className = "acct-ask"; el.id = "acctAsk"; el.hidden = true; el.setAttribute("aria-label", "Save your progress");
      el.innerHTML = `<p class="acct-ask-t">Sign in to save your progress on multiple devices</p>
        <div class="acct-row"><button type="button" class="cta" id="askIn">Sign in</button><button type="button" class="acct-guest" data-guest>Continue as a guest</button></div>
        <button type="button" class="acct-x" data-guest aria-label="Not now, continue as a guest">×</button>`;
      document.body.appendChild(el);
      let t = 0;
      el.addEventListener("click", (e) => { if (e.target.closest("#askIn")) open(); else if (e.target.closest("[data-guest]")) guest(); });
      // not before the reader has finished Chapter One (reader-growth plan, week one): a first visit is for the story, not an account
      const due = () => !user && !choice() && current && current.name === "home" && !root.classList.contains("is-intro") && win.hidden && DVR.reached() >= 1;
      function maybe() {
        if (!due()) { clearTimeout(t); t = 0; return; }
        if (t || !el.hidden) return;
        t = setTimeout(() => { t = 0; if (!due()) return; el.hidden = false; requestAnimationFrame(() => { void el.offsetWidth; el.classList.add("show"); }); }, 1600);
      }
      function hide() { clearTimeout(t); t = 0; if (el.hidden) return; el.classList.remove("show"); setTimeout(() => { if (!el.classList.contains("show")) el.hidden = true; }, reduced() ? 0 : 400); }
      // it waits for the threshold to be passed (a first visit's opening act, or a return's glance)
      if (root.classList.contains("is-intro")) { const mo = new MutationObserver(() => { if (!root.classList.contains("is-intro")) { mo.disconnect(); maybe(); } }); mo.observe(root, { attributes: true, attributeFilter: ["class"] }); }
      return { maybe, hide };
    })();

    // ---- everything that shows who is signed in ----
    function paint() {
      const on = !!user, verified = on && (user.emailVerified || !user.providerData.some((p) => p.providerId === "password"));
      q(".acct-out").hidden = on; q(".acct-on").hidden = !on;
      q("#acInApp").hidden = !inApp; q("#acG").classList.toggle("is-off", inApp);
      if (on) {
        q("#acWho").textContent = user.displayName ? `${user.displayName} · ${user.email || ""}` : user.email || "";
        q("#acState").textContent = state === "unreachable" ? "Your account could not be reached just now. Everything is kept on this device, and it will be saved when the connection returns." : "Your chapters, bookmarks and settings are saved to your account.";
        q("#acVerify").hidden = verified;
      }
      if (menuRow) { const b = menuRow.querySelector("button"); b.textContent = on ? "Your account" : "Sign in"; menuRow.querySelector(".menu-acct-who").textContent = on ? (user.email || "") : "Save your progress on every device"; }
      view.querySelectorAll(".acct-nudge").forEach((n) => { n.hidden = on || choice() === "user"; });
    }
    if (menuRow) { menuRow.hidden = false; menuRow.querySelector("button").addEventListener("click", open); }
    document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest("[data-acct]")) { e.preventDefault(); open(); } });
    window.addEventListener("dvr:route", () => { ask.hide(); ask.maybe(); paint(); });
    // signed in here before: the session comes back on its own, once the page has opened and is quiet (Google's code is about 400 KB, and parsing it
    // during the threshold and the wheel's opening froze a slow phone for most of a second, 2026-10-26)
    if (choice() === "user") {
      const later = () => load().catch(() => {});
      const quiet = () => ("requestIdleCallback" in window ? requestIdleCallback(later, { timeout: 4000 }) : setTimeout(later, 1500));
      if (document.readyState === "complete") setTimeout(quiet, 1200); else window.addEventListener("load", () => setTimeout(quiet, 1200), { once: true });
    }
    return {
      // the end of a chapter, for a guest
      nudge: () => `<div class="acct-nudge"${choice() === "user" || user ? " hidden" : ""}><p>Reading on more than one device? <button type="button" class="acct-link" data-acct>Sign in</button> and your place, bookmarks and lit points follow you.</p></div>`,
      open,
      state: () => ({ on: true, user: !!user, choice: choice(), loaded: !!fb, sync: state, inApp }),
    };
  })();
  window.DVAcct = acct;

  if (/[?&]perf=1/.test(location.search)) {
    const pv = document.createElement("pre"); pv.className = "perf-hud"; document.body.appendChild(pv);
    setInterval(() => { const P = window.DVPerf; if (!P) return;
      pv.textContent = `${P.fps} fps   ${P.hz || "?"} Hz   ${P.late}% late${P.calm ? "   resting" : ""}\nlevel ${P.lv} of 3   resolution ${Math.round(P.q * 100)}%   ${P.w}x${P.h}\n${(P.gpu || "unknown GPU").replace(/^ANGLE \(|\(0x[0-9A-F]+\)| Direct3D.*$/gi, "")}`; }, 500);
  }
  // ---------- start ----------
  updateCount();
  go(true);
  runIntro();
  setTimeout(() => { if (!window.__sceneReady) root.classList.add("no-webgl"); }, 5000);   // the sky would not open: the page is complete without it
})();
