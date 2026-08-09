# AEGIS — AI Security Defense Console

A small browser game for learning **AI security architecture** by playing it.

You're the security architect on watch. An AI deployment — models, RAG, agents, MCP tools — is under continuous attack. Each threat in the feed is a real attack class; you stop it by playing the **correct control** before its timer runs out. Every resolved threat explains *why* that control fits, so playing drills the one thing that matters most: the **attack → control mapping**.

> Built from a "Pillars for Secure AI Architecture" course. Every attack and every control in the game is drawn from real material — OWASP LLM Top 10, MITRE ATLAS, and current platform practice.

## Play it

**Online:** enable GitHub Pages for this repo (Settings → Pages → deploy from `main`, root) and open the published URL.

**Locally:** it's a static site, but it loads two JS files, so serve it rather than opening the file directly:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

No build step, no dependencies, no tracking, no storage.

## How it works

- **Select a threat**, then play a **control** that stops it.
- Every threat has more than one valid control, but one **best** answer — the most specific, highest-leverage defense. Best counter = combo bonus + double score.
- Controls cost **energy**, which refills each wave. You can't stop everything at once, so you triage.
- A missed threat damages **system integrity**. Hit zero and the deployment is breached.
- Clear waves to unlock **tier II** and **tier III** controls as the attacks get nastier.

## What it teaches

The game is built around the course's recurring thesis, and rewards you for internalizing it:

- **Containment over prevention** — you often can't stop the model believing a poisoned input, so the highest-scoring answer is the control that limits the *blast radius* (egress default-deny beats an input guardrail against indirect injection).
- **Deterministic before probabilistic** — network, identity, and scope controls (which are code) score higher than classifiers (which are attackable).
- **Controls outside the reasoning loop** — anything the model can be talked out of isn't a real control.
- **The right layer** — infrastructure vs protocol vs semantic; store vs retrieval vs output. Matching the control to the layer the attack actually lands on is the skill.

### The mapping (spoilers)

<details>
<summary>Attack → best counter</summary>

| Attack | Best counter | Why |
|---|---|---|
| Indirect Prompt Injection | Egress Default-Deny | Can't prevent belief in poisoned data — contain the exfil |
| Markdown-Image Exfil | Egress Default-Deny | Kill the outbound callback at the network |
| Direct Injection / Jailbreak | Input Guardrail | Bounded by the user's own privilege; first-line catch |
| Pickle Deserialization RCE | Safetensors Mandate | Format that can't execute on load |
| Training Data Poisoning | Model Provenance | Permanent — provenance beats post-hoc detection |
| Backdoored Model | Model Provenance | Testing can't find it; control the supply |
| RAG Store Poisoning | DSPM + Pre-Filter | Vet sources before they're indexed |
| Permission Laundering | DSPM + Pre-Filter | Retrieve in the caller's security context |
| MCP Tool Poisoning | Pin & Diff Tools | Semantic layer — pin so descriptions can't mutate |
| Tool Rug-Pull | Pin & Diff Tools | Runtime re-validation defeats the swap |
| SSRF via Tool | Egress Default-Deny | Block metadata endpoint from execution env |
| Token Passthrough | Audience Binding | RFC 8707 — token valid only at its resource |
| Non-Human Identity Sprawl | Workload Identity (mTLS) | Short-lived attested identity |
| Denial of Wallet | Tool Revocation | Cut agency; cost is a security metric |
| Cross-Tenant Cache Leak | Tenant Isolation | Partition caches per tenant |
| Membership Inference | Differential Privacy | The only provable output-leakage bound |
| Copilot Oversharing | IRM / EXTRACT Gate | Withhold EXTRACT before enabling AI |
| Agent-to-Agent Worm | MicroVM Sandbox | Isolate execution; contain propagation |

</details>

## Structure

```
index.html        the console UI + styles
game/data.js      the content model — attacks, controls, and the mapping (the learning core)
game/engine.js    the wave loop, matching, scoring, teaching moments
```

Want to extend it? Add an entry to `ATTACKS` or `CONTROLS` in `game/data.js` — the engine picks it up automatically. Each attack needs a `counters` array and a `best` id; each control needs `teach` text. That's it.

## License

MIT — see [LICENSE](LICENSE).
