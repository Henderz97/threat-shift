/* ============================================================
   Threat Shift engine — wave-based defense loop.
   Depends on data.js (CONTROLS, ATTACKS).
   No external libs; no storage APIs.

   Pacing tuned for LEARNING, not twitch reflexes:
   threats arrive slowly and linger, so there is time to read
   each teaching card. The clock fully pauses while a teaching
   card or the briefing is open — and, crucially, a threat's age
   is measured in UNPAUSED time only, so reading a card never
   causes the other threats to expire.
   ============================================================ */
(function () {
  "use strict";

  const CFG = {
    maxHP: 100,
    baseEnergy: 6,
    energyPerWave: 1,
    spawnEveryMs: 9000,
    threatLifeMs: 30000,
    threatsPerWave: 5,
    reducedMotion: window.matchMedia("(prefers-reduced-motion:reduce)").matches,
  };

  const S = {
    hp: CFG.maxHP, energy: CFG.baseEnergy, wave: 1, score: 0, tier: 1,
    active: [], selected: null, resolvedThisWave: 0,
    stopped: 0, combos: 0, wavesCleared: 0,
    running: false, paused: false,
    tickTimer: null, spawnedThisWave: 0, idc: 0,
    clock: 0, lastFrame: 0, lastSpawn: 0,
  };

  const $ = (id) => document.getElementById(id);
  const el = {
    threats: $("threats"), deck: $("deck"), log: $("log"),
    hp: $("hp-bar"), energy: $("energy"), wave: $("wave"), score: $("score"),
    hint: $("hint"), toast: $("toast"), game: $("game"),
    briefing: $("briefing"), teach: $("teach"), over: $("over"),
  };

  const control = (id) => CONTROLS.find((c) => c.id === id);
  const attack = (id) => ATTACKS.find((a) => a.id === id);
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  function log(html, cls) {
    const line = document.createElement("div");
    line.className = "lline";
    line.innerHTML = cls ? `<span class="${cls}">${html}</span>` : html;
    el.log.prepend(line);
    while (el.log.children.length > 40) el.log.lastChild.remove();
  }

  function toast(html, ms = 2600) {
    el.toast.innerHTML = html;
    el.toast.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.toast.classList.remove("show"), ms);
  }

  const initialHint = el.hint.innerHTML;
  function renderHUD() {
    if (S.selected == null) el.hint.innerHTML = initialHint;
    el.hp.style.width = clamp(S.hp, 0, 100) + "%";
    el.energy.textContent = S.energy;
    el.wave.textContent = S.wave;
    el.score.textContent = S.score;
  }

  const TIER_LABEL = { 1: "I", 2: "II", 3: "III" };
  function renderDeck() {
    el.deck.innerHTML = "";
    CONTROLS.forEach((c) => {
      const locked = c.tier > S.tier;
      const poor = !locked && c.cost > S.energy;
      const card = document.createElement("button");
      card.disabled = locked;
      card.className = "card" + (locked ? " locked" : poor ? " unaffordable" : "");
      card.dataset.id = c.id;
      card.innerHTML =
        `<div class="cname">${c.name}<span class="ccost">⚡${c.cost}</span></div>` +
        `<div class="cblurb">${locked ? "Unlocks at tier " + TIER_LABEL[c.tier] : c.blurb}</div>` +
        `<span class="ctier" style="color:var(--ink-dim);font-size:10px">T${TIER_LABEL[c.tier]}</span>`;
      if (!locked) card.addEventListener("click", () => playControl(c.id));
      el.deck.appendChild(card);
    });
  }

  function pool() { return ATTACKS.filter((a) => a.tier <= S.tier); }

  function spawnThreat() {
    if (!S.running || S.paused) return;
    if (S.spawnedThisWave >= CFG.threatsPerWave) return;
    const choices = pool();
    const a = choices[Math.floor(Math.random() * choices.length)];
    const life = Math.max(18000, CFG.threatLifeMs - (S.wave - 1) * 1500);
    const t = { uid: ++S.idc, aid: a.id, bornClock: S.clock, life };
    S.active.push(t);
    S.spawnedThisWave++;
    renderThreat(t, a);
    log(`⚠ inbound: <span class="warn">${a.name}</span>`, null);
  }

  function renderThreat(t, a) {
    const node = document.createElement("button");
    node.className = "threat tier" + a.tier;
    node.dataset.uid = t.uid;
    node.innerHTML =
      `<div class="tname">${a.name}<span class="tdmg">-${a.dmg}</span></div>` +
      `<div class="tvec">${a.vector}</div>` +
      `<div class="ttimer"><i></i></div>`;
    node.addEventListener("click", () => selectThreat(t.uid));
    el.threats.prepend(node);
    t._node = node; t._bar = node.querySelector(".ttimer > i");
    startBar(t);
  }

  function remaining(t) { return t.life - (S.clock - t.bornClock); }

  function startBar(t) {
    if (!t._bar) return;
    const rem = remaining(t);
    const frac = clamp(rem / t.life, 0, 1);
    t._bar.style.transition = "none";
    t._bar.style.transform = "scaleX(" + frac + ")";
    if (CFG.reducedMotion || S.paused) return;
    requestAnimationFrame(() => {
      if (!t._bar || S.paused) return;
      t._bar.style.transition = `transform ${rem}ms linear`;
      t._bar.style.transform = "scaleX(0)";
    });
  }

  function freezeBar(t) {
    if (!t._bar) return;
    const frac = clamp(remaining(t) / t.life, 0, 1);
    t._bar.style.transition = "none";
    t._bar.style.transform = "scaleX(" + frac + ")";
  }

  function selectThreat(uid) {
    if (!S.running || S.paused) return;
    S.selected = uid;
    [...el.threats.children].forEach((n) =>
      n.classList.toggle("armed", n.dataset.uid == uid));
    const t = S.active.find((x) => x.uid === uid);
    if (!t) return;
    const a = attack(t.aid);
    el.hint.innerHTML =
      `<b>${a.name}</b> selected — now play a control that stops it. ` +
      `Hint: think about where this attack lands (network? identity? data? tool?).`;
  }

  function playControl(cid) {
    if (!S.running || S.paused) return;
    const c = control(cid);
    if (!c || c.tier > S.tier) return;
    if (S.selected == null) { toast(`Select a <b>threat</b> first, then play <b>${c.name}</b>.`); return; }
    if (c.cost > S.energy) { toast(`Not enough energy for <b>${c.name}</b> (needs ⚡${c.cost}).`); return; }
    const t = S.active.find((x) => x.uid === S.selected);
    if (!t) { S.selected = null; return; }
    const a = attack(t.aid);
    const correct = a.counters.includes(cid);
    S.energy -= c.cost;

    if (!correct) {
      S.hp = clamp(S.hp - 4, 0, 100);
      flashDamage();
      log(`✗ <span class="bad">${c.name}</span> doesn't stop ${a.name}. Energy spent, integrity -4.`, null);
      toast(`<b>${c.name}</b> is the wrong layer for ${a.name}. Try again.`);
      renderHUD(); renderDeck();
      if (S.hp <= 0) endGame(false);
      return;
    }

    const isBest = a.best === cid;
    const base = 100 + a.dmg * 3;
    const gain = isBest ? base * 2 : base;
    S.score += gain; S.stopped++;
    if (isBest) S.combos++;

    log(
      isBest
        ? `✓ <span class="combo">BEST COUNTER</span> — ${c.name} neutralizes ${a.name}. +${gain}`
        : `✓ <span class="ok">${c.name}</span> stops ${a.name}. +${gain}`,
      null
    );

    killThreat(t);
    S.selected = null;
    renderHUD(); renderDeck();
    showTeach(a, c, isBest);
  }

  function killThreat(t) {
    if (t._node) {
      t._node.classList.add("dying");
      setTimeout(() => t._node && t._node.remove(), 450);
    }
    S.active = S.active.filter((x) => x.uid !== t.uid);
    resolveOne();
  }

  function threatLands(t) {
    const a = attack(t.aid);
    S.hp = clamp(S.hp - a.dmg, 0, 100);
    flashDamage();
    log(`✗ <span class="bad">${a.name} landed</span> — integrity -${a.dmg}`, null);
    if (t._node) t._node.remove();
    S.active = S.active.filter((x) => x.uid !== t.uid);
    if (S.selected === t.uid) S.selected = null;
    renderHUD();
    if (S.hp <= 0) return endGame(false);
    resolveOne();
  }

  function resolveOne() {
    S.resolvedThisWave++;
    if (S.resolvedThisWave >= CFG.threatsPerWave && S.active.length === 0) nextWave();
  }

  function showTeach(a, c, isBest) {
    $("teach-title").textContent = a.name;
    $("teach-sub").textContent = isBest ? "STOPPED · BEST COUNTER" : "STOPPED";
    $("teach-vector").innerHTML = `<span style="color:var(--ink-dim)">Attack:</span> ${a.vector}`;
    $("teach-lbl").textContent = `Why ${c.name}`;
    $("teach-body").innerHTML = `${c.teach}<br><br><span style="color:var(--ink-dim)">In context:</span> ${a.lesson}`;
    openOverlay(el.teach);
    setPaused(true);
  }

  $("teach-close").addEventListener("click", () => { closeOverlay(el.teach); setPaused(false); });

  function nextWave() {
    S.wavesCleared++;
    S.wave++;
    S.resolvedThisWave = 0;
    S.spawnedThisWave = 0;
    const newTier = S.wave >= 6 ? 3 : S.wave >= 3 ? 2 : 1;
    if (newTier > S.tier) {
      S.tier = newTier;
      log(`▲ <span class="info">TIER ${TIER_LABEL[S.tier]} UNLOCKED</span> — new controls online, tougher threats incoming.`, null);
      toast(`Tier ${TIER_LABEL[S.tier]} unlocked — new controls available.`);
    }
    S.energy = CFG.baseEnergy + (S.wave - 1) * CFG.energyPerWave;
    S.hp = clamp(S.hp + 6, 0, 100);
    S.lastSpawn = S.clock;
    log(`— wave ${S.wave} — energy refilled, integrity +6`, null);
    renderHUD(); renderDeck();
  }

  function tick(ts) {
    if (!S.running) return;
    if (S.lastFrame === 0) S.lastFrame = ts;
    const dt = ts - S.lastFrame;
    S.lastFrame = ts;
    if (!S.paused) {
      S.clock += dt;
      const gap = Math.max(6000, CFG.spawnEveryMs - (S.wave - 1) * 400);
      if (S.clock - S.lastSpawn >= gap) { spawnThreat(); S.lastSpawn = S.clock; }
      for (const t of [...S.active]) { if (!S.running) break; if (remaining(t) <= 0) threatLands(t); else if (CFG.reducedMotion) freezeBar(t); }
    }
    if (S.running) S.tickTimer = requestAnimationFrame(tick);
  }

  function setPaused(p) {
    if (S.paused === p) return;
    S.paused = p;
    $("pause-btn").textContent = p ? "Resume" : "Pause";
    if (p) S.active.forEach(freezeBar);
    else S.active.forEach(startBar);
  }

  function flashDamage() {
    if (CFG.reducedMotion) return;
    el.game.classList.remove("flash-dmg");
    void el.game.offsetWidth;
    el.game.classList.add("flash-dmg");
  }

  function openOverlay(node) { el.game.inert = true; node.classList.add("show"); node.querySelector("button").focus({preventScroll:true}); }
  function closeOverlay(node) { node.classList.remove("show"); el.game.inert = false; }

  function startGame() {
    Object.assign(S, {
      hp: CFG.maxHP, energy: CFG.baseEnergy, wave: 1, score: 0, tier: 1,
      active: [], selected: null, resolvedThisWave: 0,
      stopped: 0, combos: 0, wavesCleared: 0,
      running: true, paused: false, spawnedThisWave: 0, idc: 0,
      clock: 0, lastFrame: 0, lastSpawn: -1e9,
    });
    el.threats.innerHTML = "";
    el.log.innerHTML = "";
    closeOverlay(el.briefing); closeOverlay(el.over); closeOverlay(el.teach);
    renderHUD(); renderDeck();
    log(`> shift started. defending AI deployment. take your time.`, null);
    cancelAnimationFrame(S.tickTimer);
    S.tickTimer = requestAnimationFrame(tick);
  }

  function endGame(won) {
    S.running = false;
    cancelAnimationFrame(S.tickTimer);
    const grade = computeGrade();
    $("over-title").textContent = won ? "Deployment Secured" : "Deployment Breached";
    $("over-sub").textContent = won ? "You held the line." : "System integrity hit zero. Post-incident review below.";
    $("over-grade").textContent = grade.letter;
    $("over-grade").style.color = grade.color;
    $("fs-stopped").textContent = S.stopped;
    $("fs-combos").textContent = S.combos;
    $("fs-waves").textContent = S.wavesCleared;
    $("fs-score").textContent = S.score;
    $("over-note").innerHTML = grade.note;
    openOverlay(el.over);
  }

  function computeGrade() {
    const ratio = S.stopped ? S.combos / S.stopped : 0;
    let letter, color, note;
    if (S.score >= 4000 && ratio > 0.6) {
      letter = "S"; color = "var(--phos)";
      note = "Elite. You reached for the highest-leverage control almost every time — egress-deny over guardrails, provenance over testing, pre-filter over post-filter. That instinct is the whole course.";
    } else if (S.score >= 2500) {
      letter = "A"; color = "var(--phos)";
      note = "Strong defense. To push toward S-rank, favor the <b>best</b> counter — the deterministic, containment-first control usually beats the probabilistic one.";
    } else if (S.score >= 1200) {
      letter = "B"; color = "var(--amber)";
      note = "Solid. Remember the recurring thesis: controls outside the model's reasoning loop, containment over prevention, deterministic before probabilistic.";
    } else {
      letter = "C"; color = "var(--amber)";
      note = "Good start. Review which control each attack wanted — the attack→control mapping is the muscle memory worth building. Run it again.";
    }
    return { letter, color, note };
  }

  let wasPaused = false;
  function dismissHelp() {
    closeOverlay(el.briefing);
    setPaused(wasPaused);
  }
  $("start-btn").addEventListener("click", () => S.running ? dismissHelp() : startGame());
  $("over-restart").addEventListener("click", startGame);
  $("help-btn").addEventListener("click", () => { wasPaused = S.paused; $("start-btn").textContent = "Back to shift"; setPaused(true); openOverlay(el.briefing); });
  $("pause-btn").addEventListener("click", () => {
    if (!S.running) return;
    setPaused(!S.paused);

    if (S.paused) toast("Paused.");
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (el.teach.classList.contains("show")) { closeOverlay(el.teach); setPaused(false); }
      else if (el.briefing.classList.contains("show") && S.running) { dismissHelp(); }
    }
  });

  renderDeck(); renderHUD();
})();
