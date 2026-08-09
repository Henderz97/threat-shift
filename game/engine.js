/* ============================================================
   AEGIS engine — wave-based defense loop.
   Depends on data.js (CONTROLS, ATTACKS).
   No external libs; no storage APIs.

   Pacing tuned for LEARNING, not twitch reflexes:
   threats arrive slowly and linger, so there is time to read
   each teaching card. The clock also fully pauses while a
   teaching card is open.
   ============================================================ */
(function () {
  "use strict";

  // ---- tunables (learning-friendly pacing) ------------------------------
  const CFG = {
    maxHP: 100,
    baseEnergy: 6,
    energyPerWave: 1,      // extra energy granted as waves rise
    spawnEveryMs: 9000,    // gap between threat spawns (was 3400 — much slower)
    threatLifeMs: 30000,   // time before an unhandled threat lands (was 12000)
    threatsPerWave: 5,     // resolved+missed threats to clear a wave
    reducedMotion: window.matchMedia("(prefers-reduced-motion:reduce)").matches,
  };

  // ---- state ------------------------------------------------------------
  const S = {
    hp: CFG.maxHP, energy: CFG.baseEnergy, wave: 1, score: 0, tier: 1,
    active: [],            // live threats on screen
    selected: null,        // selected threat id
    resolvedThisWave: 0,
    stopped: 0, combos: 0, wavesCleared: 0,
    running: false, paused: false,
    spawnTimer: null, tickTimer: null, spawnedThisWave: 0,
    idc: 0,
  };

  // ---- element refs -----------------------------------------------------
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

  // ---- logging ----------------------------------------------------------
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

  // ---- HUD --------------------------------------------------------------
  function renderHUD() {
    el.hp.style.width = clamp(S.hp, 0, 100) + "%";
    el.energy.textContent = S.energy;
    el.wave.textContent = S.wave;
    el.score.textContent = S.score;
  }

  // ---- deck -------------------------------------------------------------
  const TIER_LABEL = { 1: "I", 2: "II", 3: "III" };
  function renderDeck() {
    el.deck.innerHTML = "";
    CONTROLS.forEach((c) => {
      const locked = c.tier > S.tier;
      const poor = !locked && c.cost > S.energy;
      const card = document.createElement("div");
      card.className = "card" + (locked ? " locked" : poor ? " unaffordable" : "");
      card.dataset.id = c.id;
      card.innerHTML =
        `<div class="cname">${c.name}<span class="ccost">⚡${c.cost}</span></div>` +
        `<div class="cblurb">${locked ? "Unlocks at tier " + TIER_LABEL[c.tier] : c.blurb}</div>` +
        `<span class="ctier" style="color:var(--ink-dim);font-size:10px">T${TIER_LABEL[c.tier]}</span>`;
      if (!locked) card.addEventListener("click", () => playControl(c.id, card));
      el.deck.appendChild(card);
    });
  }

  // ---- threats ----------------------------------------------------------
  function pool() {
    return ATTACKS.filter((a) => a.tier <= S.tier);
  }

  function spawnThreat() {
    if (!S.running || S.paused) return;
    if (S.spawnedThisWave >= CFG.threatsPerWave) return;
    const choices = pool();
    const a = choices[Math.floor(Math.random() * choices.length)];
    // threats linger a long time; only mild speed-up per wave, with a high floor
    const life = Math.max(18000, CFG.threatLifeMs - (S.wave - 1) * 1500);
    const t = {
      uid: ++S.idc, aid: a.id, born: performance.now(), life,
    };
    S.active.push(t);
    S.spawnedThisWave++;
    renderThreat(t, a);
    log(`⚠ inbound: <span class="warn">${a.name}</span>`, null);
  }

  function renderThreat(t, a) {
    const node = document.createElement("div");
    node.className = "threat tier" + a.tier;
    node.dataset.uid = t.uid;
    node.innerHTML =
      `<div class="tname">${a.name}<span class="tdmg">-${a.dmg}</span></div>` +
      `<div class="tvec">${a.vector}</div>` +
      `<div class="ttimer"><i></i></div>`;
    node.addEventListener("click", () => selectThreat(t.uid));
    el.threats.prepend(node);
    // animate timer bar
    const bar = node.querySelector(".ttimer > i");
    if (!CFG.reducedMotion) {
      bar.style.transition = `transform ${t.life}ms linear`;
      requestAnimationFrame(() => { bar.style.transform = "scaleX(0)"; });
    }
    t._node = node; t._bar = bar;
  }

  function selectThreat(uid) {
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

  // ---- playing a control against the selected threat --------------------
  function playControl(cid, cardNode) {
    const c = control(cid);
    if (!c || c.tier > S.tier) return;

    if (S.selected == null) {
      toast(`Select a <b>threat</b> first, then play <b>${c.name}</b>.`);
      return;
    }
    if (c.cost > S.energy) {
      toast(`Not enough energy for <b>${c.name}</b> (needs ⚡${c.cost}).`);
      return;
    }
    const t = S.active.find((x) => x.uid === S.selected);
    if (!t) { S.selected = null; return; }
    const a = attack(t.aid);

    const correct = a.counters.includes(cid);
    S.energy -= c.cost;

    if (!correct) {
      // wrong control: wasted energy + small integrity nick, and a teaching nudge
      S.hp = clamp(S.hp - 4, 0, 100);
      flashDamage();
      log(`✗ <span class="bad">${c.name}</span> doesn't stop ${a.name}. Energy spent, integrity -4.`, null);
      toast(`<b>${c.name}</b> is the wrong layer for ${a.name}. Try again.`);
      renderHUD(); renderDeck();
      if (S.hp <= 0) endGame(false);
      return;
    }

    // correct!
    const isBest = a.best === cid;
    const base = 100 + a.dmg * 3;
    const gain = isBest ? base * 2 : base;
    S.score += gain;
    S.stopped++;
    if (isBest) S.combos++;

    log(
      isBest
        ? `✓ <span class="combo">BEST COUNTER</span> — ${c.name} neutralizes ${a.name}. +${gain}`
        : `✓ <span class="ok">${c.name}</span> stops ${a.name}. +${gain}`,
      null
    );

    killThreat(t, isBest);
    S.selected = null;
    renderHUD(); renderDeck();
    showTeach(a, c, isBest);
  }

  function killThreat(t, isBest) {
    if (t._node) {
      t._node.classList.add("dying");
      setTimeout(() => t._node && t._node.remove(), 450);
    }
    S.active = S.active.filter((x) => x.uid !== t.uid);
    resolveOne();
  }

  // a threat that lands (timer expired)
  function threatLands(t) {
    const a = attack(t.aid);
    S.hp = clamp(S.hp - a.dmg, 0, 100);
    flashDamage();
    log(`✗ <span class="bad">${a.name} landed</span> — integrity -${a.dmg}`, null);
    if (t._node) { t._node.remove(); }
    S.active = S.active.filter((x) => x.uid !== t.uid);
    if (S.selected === t.uid) S.selected = null;
    renderHUD();
    resolveOne();
    if (S.hp <= 0) endGame(false);
  }

  function resolveOne() {
    S.resolvedThisWave++;
    if (S.resolvedThisWave >= CFG.threatsPerWave && S.active.length === 0) {
      nextWave();
    }
  }

  // ---- teaching overlay -------------------------------------------------
  function showTeach(a, c, isBest) {
    $("teach-title").textContent = a.name;
    $("teach-sub").textContent = isBest ? "STOPPED · BEST COUNTER" : "STOPPED";
    $("teach-vector").innerHTML = `<span style="color:var(--ink-dim)">Attack:</span> ${a.vector}`;
    $("teach-lbl").textContent = `Why ${c.name}`;
    // Show the control's own teaching plus the attack's lesson, so both sides land.
    $("teach-body").innerHTML = `${c.teach}<br><br><span style="color:var(--ink-dim)">In context:</span> ${a.lesson}`;
    openOverlay(el.teach);
    // pause the clock while reading — take all the time you need
    pauseClock(true);
  }

  $("teach-close").addEventListener("click", () => {
    closeOverlay(el.teach);
    pauseClock(false);
  });

  // ---- waves ------------------------------------------------------------
  function nextWave() {
    S.wavesCleared++;
    S.wave++;
    S.resolvedThisWave = 0;
    S.spawnedThisWave = 0;
    // level up tiers at waves 3 and 6
    const newTier = S.wave >= 6 ? 3 : S.wave >= 3 ? 2 : 1;
    if (newTier > S.tier) {
      S.tier = newTier;
      log(`▲ <span class="info">TIER ${TIER_LABEL[S.tier]} UNLOCKED</span> — new controls online, tougher threats incoming.`, null);
      toast(`Tier ${TIER_LABEL[S.tier]} unlocked — new controls available.`);
    }
    S.energy = CFG.baseEnergy + (S.wave - 1) * CFG.energyPerWave;
    // recover a little integrity for clearing a wave
    S.hp = clamp(S.hp + 6, 0, 100);
    log(`— wave ${S.wave} — energy refilled, integrity +6`, null);
    renderHUD(); renderDeck();
  }

  // ---- main clock -------------------------------------------------------
  let lastSpawn = 0;
  function tick(now) {
    if (!S.running) return;
    if (!S.paused) {
      // spawn cadence scales only slightly with wave, with a high floor
      const gap = Math.max(6000, CFG.spawnEveryMs - (S.wave - 1) * 400);
      if (now - lastSpawn > gap) { spawnThreat(); lastSpawn = now; }
      // check for landed threats
      for (const t of [...S.active]) {
        if (now - t.born >= t.life) threatLands(t);
      }
    }
    S.tickTimer = requestAnimationFrame(tick);
  }

  function pauseClock(p) {
    S.paused = p;
    // freeze timer bars visually
    S.active.forEach((t) => {
      if (!t._bar) return;
      if (p) {
        const cs = getComputedStyle(t._bar).transform;
        t._bar.style.transition = "none";
        t._bar.style.transform = cs;
      } else {
        const remain = Math.max(0, t.life - (performance.now() - t.born));
        t._bar.style.transition = `transform ${remain}ms linear`;
        requestAnimationFrame(() => (t._bar.style.transform = "scaleX(0)"));
      }
    });
  }

  // ---- damage flash -----------------------------------------------------
  function flashDamage() {
    if (CFG.reducedMotion) return;
    el.game.classList.remove("flash-dmg");
    void el.game.offsetWidth;
    el.game.classList.add("flash-dmg");
  }

  // ---- overlays ---------------------------------------------------------
  function openOverlay(node) { node.classList.add("show"); }
  function closeOverlay(node) { node.classList.remove("show"); }

  // ---- game lifecycle ---------------------------------------------------
  function startGame() {
    Object.assign(S, {
      hp: CFG.maxHP, energy: CFG.baseEnergy, wave: 1, score: 0, tier: 1,
      active: [], selected: null, resolvedThisWave: 0,
      stopped: 0, combos: 0, wavesCleared: 0,
      running: true, paused: false, spawnedThisWave: 0, idc: 0,
    });
    el.threats.innerHTML = "";
    el.log.innerHTML = "";
    closeOverlay(el.briefing); closeOverlay(el.over); closeOverlay(el.teach);
    renderHUD(); renderDeck();
    log(`> shift started. defending AI deployment. take your time.`, null);
    lastSpawn = performance.now() - CFG.spawnEveryMs - 100; // guarantee first tick spawns
    cancelAnimationFrame(S.tickTimer);
    S.tickTimer = requestAnimationFrame(tick);
  }

  function endGame(won) {
    S.running = false;
    cancelAnimationFrame(S.tickTimer);
    const grade = computeGrade();
    $("over-title").textContent = won ? "Deployment Secured" : "Deployment Breached";
    $("over-sub").textContent = won
      ? "You held the line."
      : "System integrity hit zero. Post-incident review below.";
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

  // ---- wire up buttons --------------------------------------------------
  $("start-btn").addEventListener("click", startGame);
  $("over-restart").addEventListener("click", startGame);
  $("help-btn").addEventListener("click", () => { pauseClock(true); openOverlay(el.briefing); });
  $("start-btn").addEventListener("click", () => pauseClock(false));
  $("pause-btn").addEventListener("click", () => {
    if (!S.running) return;
    pauseClock(!S.paused);
    $("pause-btn").textContent = S.paused ? "Resume" : "Pause";
    if (S.paused) toast("Paused.");
  });

  // keyboard: Esc closes teach/help
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (el.teach.classList.contains("show")) { closeOverlay(el.teach); pauseClock(false); }
      else if (el.briefing.classList.contains("show") && S.running) { closeOverlay(el.briefing); pauseClock(false); }
    }
  });

  // initial paint
  renderDeck(); renderHUD();
})();
