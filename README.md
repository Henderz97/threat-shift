# Threat Shift

**[Play Threat Shift](https://henderz97.github.io/threat-shift/)** · AI security game · 19 scenarios · 16 controls

A document gives an AI assistant instructions to send data outside your network. Which defense would you choose? Take the analyst’s seat and match each incoming threat to a control before time runs out.

Each successful match pauses the clock for a short explanation. The scoring reflects the assumptions of each scenario. Real deployments need multiple layers of defense.

Run locally with `python -m http.server 8000` and visit http://localhost:8000. No build or account required.

## How it works

- **Select a threat**, then play a **control** that stops it.
- A threat can have multiple valid controls and one **best** answer — the most specific, highest-leverage defense. Best counter = combo bonus + double score.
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
| Backdoored Model | Model Provenance | Tests can miss it; control the supply |
| RAG Store Poisoning | DSPM + Pre-Filter | Vet sources before they're indexed |
| Permission Laundering | DSPM + Pre-Filter | Retrieve in the caller's security context |
| MCP Tool Poisoning | Pin & Diff Tools | Semantic layer — pin so descriptions can't mutate |
| Tool Rug-Pull | Pin & Diff Tools | Runtime re-validation defeats the swap |
| SSRF via Tool | Egress Default-Deny | Block metadata endpoint from execution env |
| Token Passthrough | Audience Binding | RFC 8707 — token valid only at its resource |
| Non-Human Identity Sprawl | Workload Identity (mTLS) | Short-lived attested identity |
| Denial of Wallet | Tool Revocation | Cut agency; cost is a security metric |
| Cross-Tenant Cache Leak | Tenant Isolation | Partition caches per tenant |
| Membership Inference | Differential Privacy | A formal output-leakage bound |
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
