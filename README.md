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

*Short versions here. The full derivations, with worked numbers, are in [The math, step by step](#the-math-step-by-step).*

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

## The math, step by step

Everything below is what `backend/crypto.go` does. Read it top to bottom once; each part builds on the last.

### 0. Notation and the one hard problem

| Symbol | Meaning |
|---|---|
| `G` | a public starting point on the elliptic curve (everyone knows it) |
| `x` (lowercase) | a **private key**: a big secret number |
| `P = x·G` (uppercase) | the matching **public key**: the point you get by adding `G` to itself `x` times |
| `H(...)` | a hash function that turns anything into a number |
| `Hp(P)` | a hash that turns a point into another point (here `H(P)·G`) |

Two facts do all the work:

1. **Going forward is easy, going back is infeasible.** Given `x`, computing `P = x·G` is fast. Given only `P` and `G`, finding `x` is the *discrete logarithm problem*, believed hopeless on a 256-bit curve.
2. **Multiplication commutes.** `e·(d·G) = d·(e·G) = (e·d)·G`. Two people can reach the same point from different secrets. This is Diffie-Hellman.

> **A toy you can check by hand.** To make the arithmetic visible, the examples below use a tiny group: numbers mod **101**, with `G = 1`, so the point `x·G` is just written `x`. This is *not secure* (here you could read `x` straight off `P`). It only shows that the algebra works. The Go code does the same steps on the real P-256 curve, where recovering `x` is infeasible.
> The made-up hash is `H(a,b,…) = (7·(3a + 4b + 5c) + 11) mod 101`, and `Hp(P) = H(P, 1)`.

### 1. Stealth address: why Alice and Bob agree without talking

**Setup.** Bob has `d` (secret) and publishes `Q = d·G` once.

**Alice (sender)** picks a fresh random `e` per payment and computes:

```
R  = e·G              published next to the payment
c  = H(e·Q)           secret only she can compute (needs e and Q)
Q′ = Q + c·G          the one-time address she pays
```

**Bob (receiver)** sees `R` on-chain and computes:

```
c  = H(d·R)           same c, because d·R = d·(e·G) = e·(d·G) = e·Q
Q′ = Q + c·G          recognises the address as his
d′ = d + c            his private key for it
```

**Why `d′` is the right key:** `d′·G = (d + c)·G = d·G + c·G = Q + c·G = Q′`. ∎

**Toy numbers** (`d=17, Q=17`; Alice picks `e=23`):

| Step | Alice | Bob |
|---|---|---|
| point sent | `R = 23` | reads `R = 23` |
| shared point | `e·Q = 23·17 = 88` | `d·R = 17·23 = 88` ✓ same |
| secret | `c = H(88) = 41` | `c = H(88) = 41` |
| address | `Q′ = 17 + 41 = 58` | `Q′ = 58`, key `d′ = 17 + 41 = 58` |

#### Reading the diagram from the article

The article's picture (Bob and Alice, nonce `e`, `P = eQ`, "shared secret = (ed)G", `Q′ = (Q+c)G`, new private key `d + c`) is the same idea. Here is how it maps, line by line.

**Roles are swapped.** In the diagram **Alice is the receiver** (she owns `d` and `Q = dG`) and **Bob is the sender** (he picks the nonce `e`). In this README and the demo, **Alice sends and Bob receives**. Only the names differ.

| Diagram | This README / the code | Meaning |
|---|---|---|
| receiver private key `d` | `d` | secret, never shared |
| receiver public key `Q = dG` | `Q = d·G` | shared once |
| sender nonce `e` | `e` | fresh random number per payment |
| sender sends `P` | sends `R = e·G` | the nonce, in point form |
| sender's secret `c = eQ` | `c = H(e·Q)` | sender computes with `e` |
| receiver's secret `c = dP` | `c = H(d·R)` | receiver computes with `d` |
| "shared secret = (ed)G" | `e·Q = d·R = (e·d)·G` | the point both sides reach |
| receipt address `Q′ = (Q+c)G` | `Q′ = Q + c·G` | one-time address |
| new private key `d + c` | `d′ = d + c` | receiver's key for `Q′` |

```
   RECEIVER                                   SENDER
   d (secret)                                 e (random nonce)
   Q = d·G  ───────────── Q ───────────────►
                                              R = e·G
            ◄──────────── R ────────────────
   shared point:  d·R = d·(e·G)               shared point:  e·Q = e·(d·G)
                  = (d·e)·G        ══ equal ══               = (e·d)·G
   c  = H(shared point)                        c  = H(shared point)
   d′ = d + c   (spend key)                    Q′ = Q + c·G  (pay here)
```

**Two small corrections to the diagram (and the article text).**

1. **`P` must be `e·G`, not `e·Q`.** If the sender sends `P = e·Q`, the receiver's `d·P = d·e·Q = d²e·G`, which is *not* the sender's `e·Q = e·d·G`. The two sides would disagree. Sending `e·G` fixes it, because `d·(e·G) = e·(d·G)`. Toy check (mod 101, `d=17, Q=17, e=23`):

   | | sender | receiver |
   |---|---|---|
   | as drawn (`P = e·Q = 88`) | `e·Q = 88` | `d·P = 17·88 = 82` ✗ differs |
   | fixed (`R = e·G = 23`) | `e·Q = 88` | `d·R = 17·23 = 88` ✓ same |

2. **`c` is a number, `Q′` is a point.** The diagram writes the shared secret as the point `(ed)G` and also as `c`, then writes `Q′ = (Q+c)G`. Cleaned up: hash the shared *point* into a number `c = H((ed)G)`, then `Q′ = Q + c·G`. Hashing also stops the raw shared point leaking and keeps `c` from being reused for anything else.

**Why an observer is stuck.** They see `R` and `Q′`. To get `c` they need `e·Q`, which needs `e` or `d`, and recovering either from `R` or `Q` is the discrete-log problem. Without `c` they cannot even tell that `Q′` is related to `Q`. Every new `e` gives an unrelated-looking `Q′`.

### 2. Ring signature (LSAG): proving "one of us" without saying who

**Goal.** A ring of `n` public keys `P₀…Pₙ₋₁`. Bob owns slot `π` (private key `x`). He signs message `m` so that anyone can check "someone in this ring signed" and nobody learns `π`.

**The idea in one sentence.** Build a loop of challenges where each slot's challenge is a hash of the previous slot's result. The loop can be *walked forward* by anyone, but *closing* it needs one slot where you solve for a value, and only the owner of a private key can do that.

**What each slot does.** Given incoming challenge `cᵢ` and response `sᵢ`:

```
Lᵢ = sᵢ·G     + cᵢ·Pᵢ
Rᵢ = sᵢ·Hp(Pᵢ) + cᵢ·I
c(i+1) = H(m, Lᵢ, Rᵢ)
```

(`I` is the key image, section 3. Ignore it for now: the `L` line is the core.)

**Signing (Bob, slot π):**

1. Pick a random `u`. Compute `L_π = u·G` and `R_π = u·Hp(P_π)`. Hash them to get `c(π+1)`.
2. Walk forward around the ring. For every *other* slot pick a **random** `sᵢ`, compute `Lᵢ, Rᵢ`, then the next challenge. (No private key needed: `Pᵢ` is public.)
3. You arrive back at slot π with a challenge `c_π` that is already fixed. Now **solve** for his response:

```
s_π = u − c_π·x
```

**Verifying (anyone):** start from `c₀`, walk all `n` slots computing `Lᵢ, Rᵢ`, and check you land back on `c₀`.

**Why the loop closes at Bob's slot** (this is the whole trick):

```
L_π = s_π·G + c_π·P_π
    = (u − c_π·x)·G + c_π·(x·G)
    = u·G − c_π·x·G + c_π·x·G
    = u·G          ← exactly the L_π he started with  ∎
```

The `R` line closes the same way using `Hp(P_π)` in place of `G`.

**Toy numbers.** Ring `P = [55, 40, 72]`, Bob is slot `π = 1` with `x = 40`, message `m = 9`, `u = 29`.

| Step | Slot | Calculation | Result |
|---|---|---|---|
| start | 1 | `L = u = 29`, `R = 29·Hp(40) = 29·71` | `L=29, R=39` → `c₂ = H(9,29,39) = 54` |
| walk | 2 | random `s₂=61`: `L = 61 + 54·72`, `R = 61·36 + 54·I` | `L=10, R=16` → `c₀ = H(9,10,16) = 30` |
| walk | 0 | random `s₀=83`: `L = 83 + 30·55`, `R = 83·83 + 30·I` | `L=16, R=78` → `c₁ = H(9,16,78) = 45` |
| **close** | 1 | `s₁ = u − c₁·x = 29 − 45·40 = −1771` | `s₁ = 47` (mod 101) |

Verifier starting at `c₀ = 30`: slot 0 → `c₁ = 45`; slot 1: `L = 47 + 45·40 = 29`, `R = 39` → `c₂ = 54`; slot 2 → `c₀ = 30`. **Back at 30. ✓** Valid.

(`I = 12` here; see section 3.)

**Why it hides Bob.** In the finished signature, every `sᵢ` looks like a random number. The decoys' are random by construction, and Bob's `s_π = u − c·x` is also uniformly random because `u` was random. Nothing marks which `s` was *solved for* versus *picked*.

**Why it cannot be forged.** Someone without any ring private key has no slot where they can solve for `s`: closing the loop would mean inverting the hash or solving discrete log. So a valid loop proves some ring member signed.

### 3. Key image: a tag that catches repeats but not people

Ring signatures alone have a hole: Bob could sign twice with the same key, and the two signatures look unrelated. The fix is one extra value:

```
I = x·Hp(P)      the key image, published with the signature
```

**Three properties:**

- **Deterministic (linkable).** Same `x` always gives the same `I`. Sign twice, and the contract sees the same tag twice and rejects the second.
- **Anonymous.** `I` is a point built from `x` and `Hp(P)`. Telling *which* ring key it belongs to means testing "is `I = x·Hp(Pᵢ)`?" for unknown `x`, which is the same hard problem again.
- **Unfakeable.** That is what the `R` line is for. The loop uses `cᵢ` and `sᵢ` in *both* equations. The `L` equation ties them to `x` through `G`; the `R` equation ties them to `I` through `Hp(P)`. They only both close if `I = x·Hp(P_π)` for the *same* `x`. A different `I` breaks the loop:

```
R_π = s_π·Hp(P_π) + c_π·I
    = (u − c_π·x)·Hp(P_π) + c_π·x·Hp(P_π)
    = u·Hp(P_π)        ← matches the start only if I = x·Hp(P_π)  ∎
```

**Toy numbers:** `Hp(40) = H(40,1) = 71`, so `I = 40·71 = 2840 ≡ 12 (mod 101)`. Re-signing a different message with `x = 40` gives `I = 12` again. That repeat is what `key_images` rejects.

**Double-spend demo, mapped:** the "Try to cheat" button signs a *new* message with the same `x`. The signature verifies (valid loop), but `I` is already in the table, so it is rejected. With key images off, nothing checks, and the pool pays twice.

### 4. Mixer: how the pieces compose into odds

1. **Deposit.** The contract stores a public key `Pᵢ` per depositor. Nothing secret is revealed, so deposits leak nothing.
2. **Withdraw.** The recipient supplies a fresh stealth payout address `Q′`, signs `m = H(Q′)` with a ring signature, and attaches `I`. Binding `m` to `Q′` means an eavesdropper cannot redirect the payout.
3. **Contract checks:** loop closes (an authorised key signed), `I` is new (not spent), then it pays `Q′` and stores `I`.

**Observer's odds.** Each withdrawal could belong to any of the `n` ring members equally, so a guess is right with probability `1/n`. Hops use fresh stealth keys, rings and key images, so they are independent and multiply:

```
ring 5, one mixer:   1/5       = 20 %
ring 5, two mixers:  1/5 × 1/5 = 1/25 = 4 %
ring 8, two mixers:  1/64      (Crowd view)
```

### 5. Where each step lives in the code

| Math | Function (`backend/`) |
|---|---|
| `R=eG`, `c=H(eQ)`, `Q′=Q+cG`, `d′=d+c` | `stealth()` in `crypto.go` |
| `I = x·Hp(P)`, challenge loop, `s_π = u − c·x` | `sign()` in `crypto.go` |
| walk the loop, compare with `c₀` | `verify()` in `crypto.go` |
| store `I`, reject repeats | `withdraw()` / `replay()` in `main.go`, table `key_images` |

---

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
