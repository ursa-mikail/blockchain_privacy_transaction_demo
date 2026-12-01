# GhostPath

An interactive demo that separates **the private trajectory** (the path money really takes) from **the public graph** (what a chain analyst sees), and shows how four primitives break linkability:

**Stealth addresses · Mixer contracts · Linkable ring signatures · Key images**

Stack: React (Vite) · Go · PostgreSQL · Docker. The Go backend runs *real* P-256 elliptic-curve math (stealth ECDH, LSAG ring signatures, key images), not a mock.

## Run it

Needs Docker. One word each, no `docker` typing:

| Command | What it does |
|---|---|
| `./up` | build and start everything, then open http://localhost:8080 |
| `./down` | stop (keeps data) |
| `./clean` | stop and delete containers, volumes and images |

Windows: `up`, `down`, `clean` (the `.cmd` files). First build takes a minute or two.

## How to use the demo (2 minutes)

1. Press the glowing button to send each of 5 hops. The coach panel explains what just happened.
2. After **every** hop, flip **Trajectory ↔ Observer**. Same money, two realities.
3. In the **Break-it lab**, switch primitives off one at a time. The observer view turns red where linkability returns.
4. After hop 3, press **Try to cheat** to replay a spend, once with key images on and once with them off.

## The story in one picture

```mermaid
flowchart LR
  A((Alice)) -->|stealth address| S1[S1] -->|deposit| M1{{Mixer 1}} -->|ring signature + key image| S2[S2]
  S2 -->|deposit| M2{{Mixer 2}} -->|ring signature + key image| S3[S3] -.->|only Bob holds the key| B((Bob))
```

The **trajectory view** draws exactly this. The **observer view** removes Bob, removes the true pairings inside each mixer, and leaves a mesh of equally likely candidates:

```mermaid
flowchart LR
  A[Alice's address] --> S1[unknown address]
  S1 --> M1{{Mixer 1}}
  D1[other depositors x4] --> M1
  M1 --> S2[?]
  M1 --> O1[other recipients x4]
  M1 -. "any deposit could pair with any withdrawal: 1 in 5" .- M1
```

## The four primitives

### 1. Stealth address: a disposable inbox
Bob has a long-term key pair `Q = dG`. For each payment Alice picks a random `e`, publishes `R = eG`, and both sides compute the same secret:

```
Alice: c = H(e·Q)         Bob: c = H(d·R)      (e·dG = d·eG)
one-time address:  Q' = Q + c·G
Bob's private key: d' = d + c
```

```mermaid
sequenceDiagram
  participant A as Alice (sender)
  participant C as Chain
  participant B as Bob (receiver)
  B->>A: Q = dG (public)
  A->>A: pick e, R = eG, c = H(eQ), Q' = Q + cG
  A->>C: pay Q' (publish R)
  B->>C: scan: c = H(dR), Q' = Q + cG matches
  B->>B: spend key d' = d + c
```
**Breaks:** the link between a payment and the receiver's identity. Many payments, many unrelated addresses.
**Does not hide:** the amount, or that *someone* got paid.

### 2. Mixer contract: the pool
A smart contract collects deposits, each tagged with a one-time public key. Once enough have arrived (here 5), those keys become a **ring**. Withdrawals are authorised by a signature over the ring.
**Breaks:** the link between deposit and withdrawal.
**Needs:** a signature that proves membership without naming the member.

### 3. Ring signature: the crowd blend
Bob signs with his private key plus the other four public keys. A verifier is convinced one of the five signed, and learns nothing more.

```mermaid
flowchart LR
  P1((P1)) --- P2((P2)) --- P3((P3)) --- P4((P4)) --- P5((P5)) --- P1
  X[signer is one of five, 1 in 5 for everyone] -.- P3
```
Implemented as LSAG (Liu-Wei-Wong): each ring slot has a challenge `c_i` and response `s_i`; the real signer closes the loop with `s_π = u − c_π·x`.
**Breaks:** which deposit is being withdrawn.
**Alone it cannot stop:** the same key signing twice (double-spend).

### 4. Key image: the anonymous receipt
LSAG adds `I = x·Hp(P)`, a tag derived from the private key. It is the same every time that key signs, yet reveals nothing about *which* ring member it came from.

| Concept | Visible to everyone | Proves |
|---|---|---|
| Ring | all 5 keys | one of these signed |
| Key image `I` | the tag | this key has (or has not) spent before |
| Signer | hidden | nothing |

The contract stores every `I` (Postgres table `key_images`). A repeat tag is rejected: **double-spend protection without identity**.

## Why hop at all?

1. **Break direct links.** A→B is one public edge. Each hop through a stealth address or mixer removes one.
2. **Grow the anonymity set.** Every mixer multiplies doubt: two hops of 1-in-5 is 1 in 25.
3. **Compartmentalise risk.** One compromised mixer or labelled address does not expose the whole route.
4. **Defeat graph heuristics** such as address reuse (common ownership) and direct-hop chains. Try both in the lab.
5. **Stay trustless.** Key images let the pool stop theft without a trusted coordinator.

## Exploring the demo

- **Guided story vs Crowd, fast.** Story walks one coin through 5 hops with real signatures. Crowd simulates 8 users at once with Pause / 1× / 3× / Fast, to show why pool size is the privacy.
- **Who does what, and why.** Every hop lists each actor's action and motivation, then a "Why it works" box with the algebra.
- **Click any node** to open the Inspector: its on-chain data struct, and its off-chain secrets (blacked out in Observer view). Clicking a mixer highlights its ring members.
- **How Bob's address changes** lists Q, then each one-time `Q′ = Q + c·G`, showing they look unrelated on-chain.
- **Trajectory extras:** the off-chain "Bob shares Q" channel and the dotted lines showing Bob can derive every one-time key.

## What each lab toggle demonstrates

| Toggle (off) | What the observer gains |
|---|---|
| Stealth addresses | all payments cluster to one reused Bob address |
| Mixer contracts | the coin is a visible straight line |
| Ring signatures | the withdrawal names its deposit: pairing exposed |
| Key images | cheat replay succeeds: the pool pays twice |

## Architecture

```mermaid
flowchart LR
  Browser[React UI] -->|/api| Nginx --> API[Go API]
  API --> PG[(PostgreSQL: sessions, key_images)]
```

| Endpoint | Purpose |
|---|---|
| `POST /api/sessions` | create a run (Bob's keys generated server-side) |
| `POST /api/sessions/{id}/advance` | perform the next hop with real crypto, return nodes, edges, receipt |
| `POST /api/sessions/{id}/replay` | `{enforce:bool}` forge a second spend; key images on or off |

Files: `backend/crypto.go` (stealth, LSAG), `backend/main.go` (scenario, mixer state, API), `frontend/src/App.jsx` (stage, coach, lab).

## Honest limits

Educational demo, **not** production privacy software.
- Curve is P-256 (Monero uses Ed25519). `Hp(P) = H(P)·G` is a shortcut: real systems need a hash-to-curve with unknown discrete log.
- No amounts, no timing delays, no relayer or gas privacy. Real analysts also use amount and timing correlation.
- Private keys live server-side so the demo can sign for you.
- The ring is 5 keys; real anonymity depends on large, active pools.

## Refs
- [Stealth addresses in blockchain](https://medium.com/asecuritysite-when-bob-met-alice/so-how-do-we-anonymise-our-transactions-stealth-addresses-in-blockchain-d9d44cd214bd)
- [Linkable ring signatures, stealth addresses and mixer contracts](https://medium.com/asecuritysite-when-bob-met-alice/linkable-ring-signatures-stealth-addresses-and-mixer-contracts-cff7057a457)
