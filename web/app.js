import { SCENARIOS } from "./scenarios.js";
import { API_BASE } from "./config.js";

const ROUND = 10;
const LAUNCH = Date.UTC(2026, 11, 1); // Daily #1 = 2026-12-01
const $ = (id) => document.getElementById(id);

const CHANNELS = {
  sms: { icon: "💬", label: "Text message" },
  email: { icon: "✉️", label: "Email" },
  dm: { icon: "📱", label: "Direct message / pop-up" },
  call: { icon: "📞", label: "Phone call" },
};

// ---------- storage (per-viewer convenience only) ----------
const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem("scamsense:" + key); return v ? JSON.parse(v) : fallback; }
    catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem("scamsense:" + key, JSON.stringify(value)); } catch { /* private mode */ }
  },
};

// ---------- helpers ----------
function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function highlight(text, flags) {
  let html = escapeHtml(text);
  for (const f of flags || []) {
    const q = escapeHtml(f.quote || "");
    if (q.length < 2) continue;
    const i = html.indexOf(q);
    if (i >= 0) html = html.slice(0, i) + "<mark>" + q + "</mark>" + html.slice(i + q.length);
  }
  return html;
}

function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function dailyNumber(d = new Date()) {
  return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - LAUNCH) / 86400000) + 1;
}

// Small seeded PRNG (mulberry32) so everyone gets the same Daily 10.
function rng(seedStr) {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) { h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffle(arr, rand = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function dailyDeck() {
  const rand = rng("scamsense-" + todayKey());
  const scams = shuffle(SCENARIOS.filter((s) => s.isScam), rand);
  const legit = shuffle(SCENARIOS.filter((s) => !s.isScam), rand);
  const nLegit = 3 + Math.floor(rand() * 2); // 3 or 4 legit, so "always say scam" doesn't win
  return shuffle([...legit.slice(0, nLegit), ...scams.slice(0, ROUND - nLegit)], rand);
}

// ---------- API ----------
let aiAvailable = false;
async function api(path, body) {
  const res = await fetch(API_BASE + path, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON */ }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
}
async function pingHealth(timeoutMs) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(API_BASE + "/api/health", { signal: ctrl.signal });
    clearTimeout(timer);
    return !!(await res.json()).ok;
  } catch { return false; }
}

function setAIStatus(state) {
  // state: "on" | "waking" | "off"
  aiAvailable = state === "on";
  document.querySelectorAll(".ai-only").forEach((el) => {
    el.hidden = state === "off";
    if (el.tagName === "BUTTON") el.disabled = state === "waking";
  });
  const sub = document.querySelector('[data-mode="ai"] .mode-sub');
  if (sub) sub.textContent = state === "waking"
    ? "AI is waking up… this can take up to a minute."
    : "Fresh scenarios written by AI. They never repeat.";
}

async function detectAI() {
  if (await pingHealth(3000)) return setAIStatus("on");
  // Same-origin with no server (e.g. GitHub Pages without a backend): stay offline.
  if (!API_BASE) return setAIStatus("off");
  // A hosted free-tier server may be asleep: show "waking up" and keep trying for ~90s.
  setAIStatus("waking");
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    if (await pingHealth(15000)) return setAIStatus("on");
    await new Promise((r) => setTimeout(r, 3000));
  }
  setAIStatus("off");
}

// ---------- navigation ----------
const VIEWS = ["home", "game", "results", "checker", "about"];
function show(view) {
  for (const v of VIEWS) $("view-" + v).hidden = v !== view;
  document.querySelectorAll(".tabs button").forEach((b) => {
    if (b.dataset.nav === view || (view === "game" && b.dataset.nav === "home")) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  if (view === "home") renderHome();
  window.scrollTo({ top: 0 });
}
document.addEventListener("click", (e) => {
  const nav = e.target.closest("[data-nav]");
  if (nav) show(nav.dataset.nav);
  const mode = e.target.closest("[data-mode]");
  if (mode) startGame(mode.dataset.mode);
});

// ---------- home ----------
function renderHome() {
  const s = store.get("stats", { played: 0, correct: 0, answered: 0, best: 0, streak: 0, lastDaily: null });
  const done = store.get("daily-" + todayKey(), null);
  $("daily-sub").textContent = done
    ? `Today's done: ${done.score}/${ROUND}. Play again for practice, or come back tomorrow.`
    : `#${dailyNumber()} · Same 10 messages for everyone today. Share your score.`;
  const acc = s.answered ? Math.round((100 * s.correct) / s.answered) + "%" : "—";
  $("stats").innerHTML = [
    ["Rounds played", s.played],
    ["Accuracy", acc],
    ["Best round", s.played ? `${s.best}/${ROUND}` : "—"],
    ["Daily streak", s.streak ? `${s.streak} 🔥` : "—"],
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
}

// ---------- game ----------
let game = null;

function startGame(mode) {
  game = { mode, deck: [], index: 0, answers: [], prefetch: null };
  if (mode === "daily") game.deck = dailyDeck();
  else if (mode === "practice") game.deck = shuffle(SCENARIOS).slice(0, ROUND);
  else if (mode === "ai") { game.seen = []; game.prefetch = fetchAIScenario(); }
  show("game");
  nextCard();
}

function fetchAIScenario() {
  // Aim for roughly 60/40 scam/legit so the round stays honest.
  const wantScam = Math.random() < 0.6;
  return api("/api/scenario", { want_scam: wantScam, avoid: game.seen.slice(-12) })
    .then((s) => ({ ...s, id: "ai-" + Math.random().toString(36).slice(2) }))
    .catch((err) => ({ error: err.message }));
}

async function nextCard() {
  $("reveal").hidden = true;
  setChoices(false);
  $("progress-label").textContent = `Message ${game.index + 1} of ${ROUND}`;
  $("score-label").textContent = `${game.answers.filter((a) => a.correct).length} correct`;
  $("progress-fill").style.width = `${(100 * game.index) / ROUND}%`;

  let card;
  if (game.mode === "ai") {
    const cardEl = $("card");
    cardEl.className = "card loading";
    cardEl.textContent = "Claude is writing a new message…";
    setChoices(true);
    card = await game.prefetch;
    if (card.error) {
      cardEl.innerHTML = `<p class="error">Couldn't load an AI scenario: ${escapeHtml(card.error)}</p><button class="btn" data-mode="practice">Play the offline deck instead</button>`;
      return;
    }
    game.deck[game.index] = card;
    game.seen.push(card.category);
    if (game.index + 1 < ROUND) game.prefetch = fetchAIScenario();
  } else {
    card = game.deck[game.index];
  }
  renderCard(card, false);
  setChoices(false);
}

function renderCard(s, revealed) {
  const ch = CHANNELS[s.channel] || CHANNELS.sms;
  const flags = revealed ? s.flags : [];
  const el = $("card");
  el.className = "card";
  const from = `<div class="from">${highlight(s.from, flags)}</div>`;
  const subject = s.subject ? `<div class="subject">${highlight(s.subject, flags)}</div>` : "";
  let body;
  if (s.channel === "email") body = `<div class="meta">${from}${subject}</div><div>${highlight(s.body, flags)}</div>`;
  else if (s.channel === "call") body = `${from}<p class="transcript">${highlight(s.body, flags)}</p>`;
  else body = `${from}<div class="bubble">${highlight(s.body, flags)}</div>`;
  el.innerHTML = `<div class="channel"><span aria-hidden="true">${ch.icon}</span>${ch.label}</div>${body}`;
}

function setChoices(disabled) {
  document.querySelectorAll(".choice").forEach((b) => (b.disabled = disabled));
}

$("choices").addEventListener("click", (e) => {
  const btn = e.target.closest(".choice");
  if (!btn || btn.disabled || !game) return;
  answer(btn.dataset.answer === "scam");
});
document.addEventListener("keydown", (e) => {
  if ($("view-game").hidden || !game) return;
  if (!$("reveal").hidden && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); $("next-btn")?.click(); return; }
  if ($("reveal").hidden && !document.querySelector(".choice").disabled) {
    if (e.key.toLowerCase() === "s" || e.key === "ArrowLeft") answer(true);
    if (e.key.toLowerCase() === "l" || e.key === "ArrowRight") answer(false);
  }
});

function answer(saidScam) {
  const s = game.deck[game.index];
  const correct = saidScam === s.isScam;
  game.answers.push({ correct, scenario: s });
  setChoices(true);
  renderCard(s, true);

  const r = $("reveal");
  r.className = "reveal " + (correct ? "right" : "wrong");
  const truth = s.isScam ? "It's a scam." : "It's legit.";
  const heading = s.isScam ? "Red flags" : "Why it's trustworthy";
  const last = game.index + 1 >= ROUND;
  r.innerHTML = `
    <p class="verdict">${correct ? "Correct!" : "Not quite."} ${truth}</p>
    <p class="category">${escapeHtml(s.category)}</p>
    <strong>${heading}</strong>
    <ul class="flags">${(s.flags || []).map((f) => `<li><span aria-hidden="true">${s.isScam ? "🚩" : "✅"}</span><span><q>${escapeHtml(f.quote)}</q>: ${escapeHtml(f.why)}</span></li>`).join("")}</ul>
    <p class="tip">💡 ${escapeHtml(s.tip)}</p>
    <button class="btn primary" id="next-btn">${last ? "See results" : "Next message →"}</button>`;
  r.hidden = false;
  $("score-label").textContent = `${game.answers.filter((a) => a.correct).length} correct`;
  $("next-btn").addEventListener("click", () => {
    game.index++;
    if (game.index >= ROUND) finish();
    else nextCard();
  });
  r.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// ---------- results ----------
const RANKS = [
  [10, "🛡️ Scam-proof. Scammers should be scared of you."],
  [8, "🔍 Sharp eye. A couple almost got you."],
  [6, "🙂 Decent instincts, but some scams would have worked on you."],
  [0, "⚠️ Scammers would love you. Practice a few more rounds."],
];

function finish() {
  const score = game.answers.filter((a) => a.correct).length;
  const grid = game.answers.map((a) => (a.correct ? "🟩" : "🟥")).join("");
  $("progress-fill").style.width = "100%";

  const s = store.get("stats", { played: 0, correct: 0, answered: 0, best: 0, streak: 0, lastDaily: null });
  s.played++; s.correct += score; s.answered += ROUND; s.best = Math.max(s.best, score);
  if (game.mode === "daily" && !store.get("daily-" + todayKey(), null)) {
    const y = new Date(); y.setDate(y.getDate() - 1);
    s.streak = s.lastDaily === todayKey(y) ? s.streak + 1 : 1;
    s.lastDaily = todayKey();
    store.set("daily-" + todayKey(), { score, grid });
  }
  store.set("stats", s);

  const label = { daily: `Daily #${dailyNumber()}`, practice: "Practice round", ai: "Endless AI round" }[game.mode];
  $("results-mode").textContent = label;
  $("results-score").textContent = `${score} / ${ROUND}`;
  $("results-rank").textContent = RANKS.find(([min]) => score >= min)[1];
  $("results-grid").textContent = grid;
  $("share-status").textContent = "";

  const missed = game.answers.filter((a) => !a.correct).map((a) => a.scenario);
  const lessons = (missed.length ? missed : game.answers.map((a) => a.scenario).filter((x) => x.isScam).slice(0, 3))
    .map((x) => `<li><strong>${escapeHtml(x.category)}</strong>: ${escapeHtml(x.tip)}</li>`);
  $("results-lessons").innerHTML = lessons.join("");

  $("share-btn").onclick = async () => {
    const url = location.origin + location.pathname;
    const text = `🛡️ ScamSense ${label}: ${score}/${ROUND}\n${grid}\nCan you spot the scam? ${url}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); $("share-status").textContent = "Copied to clipboard. Paste it anywhere."; }
    } catch { $("share-status").textContent = text; }
  };
  show("results");
}

// ---------- checker ----------
$("checker-input").addEventListener("input", (e) => { $("checker-count").textContent = `${e.target.value.length} / 4000`; });
$("checker-btn").addEventListener("click", async () => {
  const text = $("checker-input").value.trim();
  const out = $("checker-result");
  if (text.length < 10) { out.hidden = false; out.innerHTML = `<p class="error">Paste a bit more of the message (at least 10 characters).</p>`; return; }
  const btn = $("checker-btn");
  btn.disabled = true; btn.textContent = "Checking…";
  out.hidden = false; out.innerHTML = `<p class="muted">Reading the message for red flags…</p>`;
  try {
    const r = await api("/api/check", { text });
    out.innerHTML = `
      <span class="risk ${escapeHtml(r.risk)}">${escapeHtml(r.risk)} risk</span>
      <h3>${escapeHtml(r.verdict)}</h3>
      ${r.flags?.length ? `<ul class="flags">${r.flags.map((f) => `<li><span aria-hidden="true">🚩</span><span><q>${escapeHtml(f.quote)}</q>: ${escapeHtml(f.why)}</span></li>`).join("")}</ul>` : ""}
      <h3>What to do</h3>
      <ul>${(r.advice || []).map((a) => `<li>${escapeHtml(a)}</li>`).join("")}</ul>`;
  } catch (err) {
    out.innerHTML = `<p class="error">${escapeHtml(err.message)}</p>`;
  } finally {
    btn.disabled = false; btn.textContent = "Check it";
  }
});

// ---------- boot ----------
renderHome();
detectAI();
