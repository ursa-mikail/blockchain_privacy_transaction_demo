import { useState, useEffect, useMemo, useRef } from 'react'

const COL = { stealth: '#3ef0d0', mixer: '#8b7bff', ring: '#ff5c8a', key: '#ffc857' }
const WHO = { Alice: '#3ef0d0', Bob: '#ffc857', Contract: '#8b7bff', Observer: '#ff5c8a', Everyone: '#b9c0e6' }
const TOGGLES = [
  ['stealth', 'Stealth addresses', 'Off: Bob reuses one address, so every payment clusters to him.'],
  ['mixer', 'Mixer contracts', 'Off: the coin hops address to address. The route is a visible line.'],
  ['ring', 'Ring signatures', 'Off: a withdrawal names its deposit, so the pool pairs them 1 to 1.'],
  ['keyimage', 'Key images', 'Off: the pool cannot tell a repeat spend from a first spend.'],
]
const LESSONS = [
  { t: 'Alice wants to pay Bob, privately', did: 'On a normal chain, Alice to Bob is one public line, and every later move Bob makes hangs off it. We will route the coin through four privacy tools so no line connects them.',
    obs: 'Nothing has happened yet.', tryit: 'Press the glowing button. After every hop, flip between Trajectory and Observer, and click nodes to see what they store.', cta: 'Hop 1: pay a stealth address',
    beats: [['Alice', 'Wants to pay Bob 1 coin.', 'She does not want the payment tied to Bob’s identity.'], ['Bob', 'Wants to receive without exposing his history.', 'Anyone who learns one Bob address could read all his payments.'], ['Contract', 'Mixers are smart contracts that hold a pool of deposits.', 'A crowd is the only place to hide.'], ['Observer', 'Reads every public transaction and looks for patterns.', 'This is the adversary the tools defend against.']] },
  { t: 'Hop 1 · Stealth address', p: 'stealth', did: 'Alice paid a brand-new address that only Bob can spend from. Bob never put an address on-chain.',
    obs: 'An unknown address received a coin. Nothing ties it to Bob.', tryit: 'Switch off Stealth addresses in the lab: every payment lands on one reused Bob address and the observer clusters them. Then click node “stealth 1”.', cta: 'Hop 2: deposit into Mixer 1',
    beats: [['Bob', 'Shared Q = d·G once, off-chain, and kept d secret.', 'So Alice can pay him without any on-chain Bob address existing.'], ['Alice', 'Picked a random nonce e, computed R = e·G and the secret c = H(e·Q).', 'Only Alice and Bob can compute c. R lets Bob find it.'], ['Alice', 'Paid Q′ = Q + c·G and posted R beside the payment.', 'A fresh address per payment leaves nothing to cluster.'], ['Bob', 'Scans the chain, computes c = H(d·R), recognises Q′ and derives d′ = d + c.', 'Only Bob holds d, so only Bob can spend.'], ['Observer', 'Sees Q′ and R.', 'Linking Q′ to Q needs d or e: the elliptic-curve discrete log problem.']],
    works: 'Alice computes e·Q = e·(d·G). Bob computes d·R = d·(e·G). Both equal (e·d)·G, so they share c without ever sending it.\nAnd (d + c)·G = Q + c·G = Q′, so d′ = d + c really is the private key of Q′.' },
  { t: 'Hop 2 · Mixer deposit', p: 'mixer', did: 'Bob’s one-time key joined four other depositors’ keys in a pool contract. Those five public keys form the ring.',
    obs: 'Five addresses paid the same contract. Who owns what is not visible.', tryit: 'Click the mixer: its five ring keys light up. Then open the receipt and find the slot only Bob knows.', cta: 'Hop 3: withdraw with a ring signature',
    beats: [['Bob', 'Moved the coin from stealth 1 into Mixer 1, adding that address’s public key to the ring.', 'The pool is the crowd. His key must look like everyone else’s.'], ['Everyone', 'Four other users deposited too.', 'Each one is a decoy for the others. Ring size is the privacy.'], ['Contract', 'Stored the five public keys and waits for the pool to fill.', 'A small ring is easy to guess, so the contract enforces a minimum.']],
    works: 'A deposit reveals nothing secret: the contract stores only public keys.\nThe privacy comes at withdrawal, from a signature that does not say which key signed.' },
  { t: 'Hop 3 · Ring signature and key image', p: 'ring', did: 'Bob proved “I hold one of these five keys” without saying which, and the pool paid a fresh stealth address. His signature carries a key image: a tag that is identical every time this key signs.',
    obs: 'Five recipients got paid. Any of the five deposits could be the source: 1 in 5.', tryit: 'Press “Try to cheat”. The forged spend has a valid signature, but the key image gives it away. Then switch off Key images and cheat again.', cta: 'Hop 4: deposit into Mixer 2',
    beats: [['Bob', 'Derived a fresh stealth payout address (the hop 1 trick again).', 'The payout must not touch any address already seen.'], ['Bob', 'Computed the key image I = x·Hp(P) from his private key x.', 'The same key always gives the same I, so reuse can be caught.'], ['Bob', 'Signed the payout with a ring of 5: random values for the other four slots, solved for his own.', 'Everyone sees the loop close. Nobody sees where it was closed.'], ['Contract', 'Verified the loop, checked I was new, stored I, and paid.', 'Valid signature means one of five authorised it. New I means not spent before.'], ['Observer', 'Sees five equally plausible recipients and a tag.', 'The tag links repeats, not people.']],
    works: 'Each slot computes L = s·G + c·P and R = s·Hp(P) + c·I, then hashes them into the next challenge c.\nFor the four decoy slots s is random, so any value is accepted. For his own slot Bob picks s = u − c·x, so L = u·G exactly matches where the loop started. The loop closes only for someone who knows x, yet every slot looks alike.\nI = x·Hp(P) is checked inside the same loop, so it cannot be faked. The same x always yields the same I.' },
  { t: 'Hop 4 · A second mixer', p: 'mixer', did: 'Same moves again. Each mixer multiplies the observer’s doubt, and one compromised mixer no longer exposes the whole route.',
    obs: 'Another five-key pool. Hop 1’s anonymity does not leak into hop 2.', tryit: 'Watch the coin-location odds: two hops is 1 in 25. Click stealth 2 to see how it was derived.', cta: 'Hop 5: withdraw to Bob',
    beats: [['Bob', 'Deposited stealth 2 into Mixer 2 with four new strangers.', 'A new crowd means the first crowd’s luck is not reused.'], ['Observer', 'Cannot connect Mixer 1’s outputs to Mixer 2’s inputs.', 'Five possible stealth 2 addresses, any of which could be his.']],
    works: 'Each hop uses a new stealth key, a new ring and a new key image, so the guesses are independent and the odds multiply: 1/5 × 1/5 = 1/25.' },
  { t: 'Journey complete', p: 'ring', did: 'The coin reached an address only Bob can spend. Bob’s identity never appeared on-chain.',
    obs: 'Alice paid a stealth address, two mixers sit in the middle, and no path leads to Bob.', tryit: 'Flip Trajectory and Observer, switch primitives off one at a time, then try the Crowd view for the many-users picture.', cta: null,
    beats: [['Bob', 'Received at stealth 3 and can spend with d′ = d + c₃.', 'He never stores three keys: he can re-derive each from d and the posted nonces.'], ['Observer', 'Has no path from Alice to Bob.', 'Every link is broken or a 1-in-5 guess.']],
    works: 'Bob’s three one-time keys are d + c₁, d + c₂, d + c₃. On-chain they are unrelated points. Off-chain they share one master d. That asymmetry is the whole trick.' },
]
const ROLE = { alice: 'Sender. Pays Bob without learning or leaking any address that belongs to him.', bob: 'Receiver. Holds master private key d. Every one-time key he uses is d + c.', stealth: 'A one-time address. Used once, then abandoned, so there is nothing to reuse or cluster.', mixer: 'A smart contract holding the ring of public keys and the list of spent key images.', decoy: 'Another user. Their presence is what hides you.' }
const BASE = { alice: [70, 260], s1: [190, 260], m1: [330, 260], s2: [470, 260], m2: [610, 260], s3: [750, 260], bob: [920, 260] }
const MX = { 1: 330, 2: 610 }, YS = [90, 175, 345, 430]
const pos = id => {
  if (BASE[id]) return BASE[id]
  const [, , k, j] = id.match(/^([do])(\d)_(\d)$/)
  return [id[0] === 'd' ? MX[k] - 80 : MX[k] + 80, YS[+j]]
}
const PATH = new Set(['alice>s1', 's1>m1', 'm1>s2', 's2>m2', 'm2>s3', 's3>bob'])
const PILLS = { 'alice>s1': ['stealth', 'stealth address'], 's1>m1': ['mixer', 'mixer deposit'], 'm1>s2': ['ring', 'ring signature'], 's2>m2': ['mixer', 'mixer deposit'], 'm2>s3': ['ring', 'ring signature'], 's3>bob': ['stealth', 'only Bob holds d′'] }
const SEG = { 1: ['alice', 's1'], 2: ['s1', 'm1'], 3: ['m1', 's2'], 4: ['s2', 'm2'], 5: ['m2', 's3', 'bob'] }
const norm = r => (r && r.nodes !== undefined ? { ...r, nodes: r.nodes || [], edges: r.edges || [], steps: r.steps || [], keyImages: r.keyImages || [] } : r)
const api = (p, b) => fetch('/api' + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) }).then(r => r.json()).then(norm)
const sh = h => (h && h.length > 12 ? h.slice(0, 6) + '…' + h.slice(-4) : h)

function Pill({ x, y, c, text }) {
  const w = text.length * 6.4 + 16
  return <g transform={`translate(${x},${y})`}><rect x={-w / 2} y={-10} width={w} height={20} rx={10} fill="#0a0d1f" stroke={c} /><text textAnchor="middle" y={4} fill={c} fontSize="10.5">{text}</text></g>
}

function Stage({ v, mode, on, sel, onSel }) {
  const obs = mode === 'obs', has = id => v.nodes.some(n => n.ID === id)
  const reuse = obs && !on.stealth, linked = obs && (!on.mixer || !on.ring)
  const mesh = []
  if (obs && on.mixer && on.ring) for (const k of [1, 2]) if (has(`o${k}_0`)) {
    const ins = [`s${k}`, ...[0, 1, 2, 3].map(j => `d${k}_${j}`)], outs = [`s${k + 1}`, ...[0, 1, 2, 3].map(j => `o${k}_${j}`)]
    ins.forEach(a => outs.forEach(b => mesh.push([a, b])))
  }
  const seg = v.step ? SEG[v.step].map(pos) : null
  const d = seg && 'M' + seg.map(p => p.join(' ')).join(' L')
  const img = k => on.keyimage && v.keyImages.find(i => i.mixer === k)?.image
  const mid = (a, b) => [(pos(a)[0] + pos(b)[0]) / 2, (pos(a)[1] + pos(b)[1]) / 2]
  const mk = sel && sel[0] === 'm' ? sel[1] : null
  const halo = id => id === sel || (mk && (id === 's' + mk || id.startsWith('d' + mk + '_')))
  const stealthNodes = v.nodes.filter(n => n.Kind === 'stealth')
  return (
    <svg viewBox="0 0 1000 520" className="stage-svg" role="img" aria-label={obs ? 'Public on-chain graph' : 'True private trajectory'}>
      <defs><filter id="glow"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
      <g style={{ opacity: obs ? 0 : 1 }}>
        {stealthNodes.map(n => <path key={n.ID} d={`M920 240 Q${(920 + pos(n.ID)[0]) / 2} 0 ${pos(n.ID)[0]} 242`} fill="none" stroke={COL.key} strokeDasharray="2 6" opacity=".55" />)}
        {stealthNodes.length > 0 && <Pill x={640} y={52} c={COL.key} text="Bob can derive every key: d′ = d + c" />}
        {v.step >= 1 && <><path d="M920 290 Q500 620 70 290" fill="none" stroke="#b9c0e6" strokeDasharray="3 6" opacity=".4" /><Pill x={495} y={452} c="#b9c0e6" text="off-chain: Bob shares Q = d·G once" /></>}
      </g>
      {mesh.map(([a, b], i) => <line key={'m' + i} x1={pos(a)[0]} y1={pos(a)[1]} x2={pos(b)[0]} y2={pos(b)[1]} stroke={COL.ring} strokeDasharray="2 5" opacity=".16" />)}
      {v.edges.map((e, i) => {
        const [x1, y1] = pos(e.From), [x2, y2] = pos(e.To), p = PATH.has(e.From + '>' + e.To)
        const o = obs ? (e.Public ? .5 : 0) : p ? 1 : e.Public ? .12 : 0
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={COL[e.Prim]} strokeWidth={p && !obs ? 3 : 1.5} className={p && !obs ? 'flow' : ''} style={{ opacity: o }} />
      })}
      {linked && [1, 2].filter(k => has(`s${k + 1}`)).map(k => <g key={'l' + k}><line className="alarm" x1={pos('s' + k)[0]} y1={260} x2={pos('s' + (k + 1))[0]} y2={260} stroke="#ff4d4d" strokeWidth="4" /><Pill x={mid('s' + k, 's' + (k + 1))[0]} y={296} c="#ff4d4d" text="linked: pairing exposed" /></g>)}
      {Object.entries(PILLS).filter(([k]) => { const [a, b] = k.split('>'); return has(a) && has(b) && v.edges.some(e => e.From === a && e.To === b) && (!obs || !(a === 's3' && b === 'bob')) }).map(([k, [c, t]]) => <Pill key={k} x={mid(...k.split('>'))[0]} y={mid(...k.split('>'))[1] - 20} c={COL[c]} text={t} />)}
      {[1, 2].filter(k => img(k) && has('s' + (k + 1))).map(k => <Pill key={'k' + k} x={mid('m' + k, 's' + (k + 1))[0]} y={282} c={COL.key} text={'key image ' + img(k)} />)}
      {v.nodes.map(n => {
        const [x, y] = pos(n.ID), dec = n.Kind === 'decoy', hide = obs && n.ID === 'bob'
        const spent = (n.ID === 's1' && v.step >= 2) || (n.ID === 's2' && v.step >= 4)
        const red = reuse && n.Kind === 'stealth'
        const c = red ? '#ff4d4d' : { stealth: COL.stealth, mixer: COL.mixer, decoy: '#6b7399', user: '#e8ecff' }[n.Kind]
        const r = { user: 22, mixer: 28, decoy: 8, stealth: 15 }[n.Kind]
        const label = hide ? 'Bob (not on-chain)' : red ? 'Bob (reused)' : dec ? '' : obs && n.ID === 'alice' ? 'Alice’s address' : n.Label
        return <g key={n.ID} transform={`translate(${x},${y})`} style={{ opacity: hide ? .2 : dec ? (obs ? .8 : .35) : spent ? .55 : 1, cursor: 'pointer' }} className="node" onClick={() => onSel(n.ID)}>
          <title>Click to inspect {n.Label}</title>
          {halo(n.ID) && <circle r={r + 9} fill="none" stroke="#fff" strokeWidth="2" className="beat" />}
          {n.Kind === 'mixer' && <circle r={r + 8} fill="none" stroke={c} strokeDasharray="4 6" className="spin" />}
          <circle r={r + 6} fill="transparent" />
          <circle r={r} fill={dec ? c : '#0a0d1f'} stroke={c} strokeWidth="2.5" strokeDasharray={spent ? '3 3' : 0} filter={dec || spent ? '' : 'url(#glow)'} />
          {n.Kind === 'user' && <text textAnchor="middle" y={6} fontSize="16">{n.ID === 'alice' ? 'A' : 'B'}</text>}
          {n.Kind === 'mixer' && obs && <text textAnchor="middle" y={-44} fill={on.mixer && on.ring ? COL.mixer : '#ff4d4d'} fontSize="12">{has(`o${n.ID[1]}_0`) ? (on.mixer && on.ring ? '1 in 5' : '1 in 1') : '5 deposits'}</text>}
          <text textAnchor="middle" y={r + 16} fill={red ? '#ff4d4d' : '#b9c0e6'} fontSize="12">{label}</text>
        </g>
      })}
      {!obs && (seg ? <circle r="8" fill="#fff" filter="url(#glow)" key={v.step} style={{ pointerEvents: 'none' }}><animateMotion dur="1.3s" fill="freeze" path={d} /></circle> : <circle cx="70" cy="260" r="8" fill="#fff" filter="url(#glow)" className="beat" />)}
      {obs && v.step >= 5 && <text x="500" y="500" textAnchor="middle" fontSize="14" fill={reuse || linked ? '#ff4d4d' : COL.stealth}>{reuse || linked ? 'The observer rebuilt the path.' : 'The trajectory you just saw is not recoverable from this graph.'}</text>}
    </svg>
  )
}

function Inspector({ n, mode }) {
  if (!n) return <section className="panel"><h3>Inspector</h3><p className="mu">Click any node on the stage to see what it stores, what only its owner knows, and how its address was derived.</p></section>
  const obs = mode === 'obs'
  const st = list => '{\n' + (list || []).map(([k, v]) => `  ${k}: ${obs && list === n.Secret ? '████████' : v}`).join('\n') + '\n}'
  const role = n.ID === 'alice' ? ROLE.alice : n.ID === 'bob' ? ROLE.bob : ROLE[n.Kind]
  return <section className="panel insp"><h3>{n.Label}<span className="chip">{n.Kind}</span></h3><p>{role}</p>
    <h4>On-chain: everyone can read</h4><pre>{n.Chain?.length ? st(n.Chain) : '{ }'}</pre>
    <h4>Off-chain: only the owner knows</h4><pre className="sec">{n.Secret?.length ? st(n.Secret) : '{ }'}</pre>
    {obs && n.Secret?.length > 0 && <p className="mu">Blacked out because you are in Observer view.</p>}</section>
}

function Trail({ v }) {
  const ss = v.nodes.filter(n => n.Kind === 'stealth')
  if (!ss.length) return null
  return <section className="panel"><h3>How Bob’s address changes</h3>
    <dl><div><dt>Q (master, off-chain)</dt><dd>{sh(v.nodes.find(n => n.ID === 'bob')?.Pub)}</dd></div>
      {ss.map((n, i) => <div key={n.ID}><dt>Q′{i + 1} = Q + c{i + 1}·G</dt><dd>{sh(n.Pub)}</dd></div>)}</dl>
    <p className="mu" style={{ marginTop: 8 }}>Each c is a fresh secret from a fresh nonce. On-chain these points look unrelated. Bob can rebuild every one from d.</p></section>
}

const NC = 8, LAB = 16000
function useCrowd() {
  return useMemo(() => {
    const sh = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]] } return a }
    const p1 = sh([...Array(NC).keys()]), p2 = sh([...Array(NC).keys()]), o1 = sh([...Array(NC).keys()]), o2 = sh([...Array(NC).keys()])
    const y = i => 50 + i * 60
    return [...Array(NC).keys()].map(i => {
      const a = i * .02, j = p1[i], k = p2[j], w1 = .35 + o1[i] * .03, w2 = .78 + o2[i] * .02
      return { i, to: k, pts: [[60, y(i)], [190, y(i)], [330, 260], [470, y(j)], [610, 260], [750, y(k)], [920, y(k)]],
        segs: [[a, a + .07], [a + .08, a + .15], [w1, w1 + .08], [w1 + .09, w1 + .16], [w2, w2 + .08], [w2 + .09, w2 + .16]] }
    })
  }, [])
}
function Crowd({ obs, speed, follow, setFollow, linked }) {
  const coins = useCrowd(), [t, setT] = useState(0), last = useRef(performance.now()), acc = useRef(0)
  useEffect(() => {
    let raf; const f = now => { acc.current += (now - last.current) * speed / LAB; last.current = now; setT(acc.current % 1.4); raf = requestAnimationFrame(f) }
    last.current = performance.now(); raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf)
  }, [speed])
  const at = c => {
    for (let k = 0; k < 6; k++) {
      const [s, e] = c.segs[k]
      if (t < s) { if (k === 2 || k === 4) { const a = t * 40 + c.i * .785; return [c.pts[k][0] + 17 * Math.cos(a), c.pts[k][1] + 17 * Math.sin(a)] } return c.pts[k] }
      if (t <= e) { const f = (t - s) / (e - s); return [c.pts[k][0] + (c.pts[k + 1][0] - c.pts[k][0]) * f, c.pts[k][1] + (c.pts[k + 1][1] - c.pts[k][1]) * f] }
    }
    return c.pts[6]
  }
  const y = i => 50 + i * 60, hue = i => `hsl(${i * 45},90%,65%)`
  const cols = [60, 190, 470, 750, 920]
  const final = follow != null ? coins[follow].to : null
  return (
    <svg viewBox="0 0 1000 520" className="stage-svg">
      <defs><filter id="glow2"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
      {[330, 610].map((x, k) => <g key={x}><circle cx={x} cy={260} r={36} fill="none" stroke={COL.mixer} strokeWidth="2" className="beat" /><text x={x} y={264} textAnchor="middle" fontSize="12" fill={COL.mixer}>Mixer {k + 1}</text></g>)}
      {[...Array(NC).keys()].map(i => <g key={i}>
        {[[60, 190], [190, 330], [470, 610], [750, 920]].map(([a, b], q) => <line key={q} x1={a} y1={y(i)} x2={b} y2={q === 1 || q === 2 ? 260 : y(i)} stroke="#6b7399" opacity={obs ? .28 : .08} />)}
        {[0, 1].map(k => <line key={k} x1={k ? 610 : 330} y1={260} x2={k ? 750 : 470} y2={y(i)} stroke="#6b7399" opacity={obs ? .28 : .08} />)}
      </g>)}
      {(!obs || linked) && coins.map(c => <polyline key={c.i} points={c.pts.map(p => p.join(',')).join(' ')} fill="none" stroke={linked ? '#ff4d4d' : hue(c.i)} strokeWidth={follow === c.i ? 3 : 1.4} opacity={linked ? .6 : follow == null || follow === c.i ? .55 : .1} />)}
      {cols.map((x, ci) => [...Array(NC).keys()].map(i => {
        const isU = ci === 0, isR = ci === 4, hl = obs && isR && follow != null
        return <g key={ci + '_' + i} transform={`translate(${x},${y(i)})`} style={{ cursor: isU ? 'pointer' : 'default' }} onClick={isU ? () => setFollow(follow === i ? null : i) : undefined}>
          {isU && follow === i && <circle r="17" fill="none" stroke="#fff" className="beat" />}
          {hl && <circle r="17" fill="none" stroke={COL.ring} strokeWidth="2" className="beat" />}
          <circle r={isU || isR ? 10 : 5} fill="#0a0d1f" stroke={isU || isR ? '#e8ecff' : COL.stealth} strokeWidth="2" />
          {(isU || isR) && <text y={isU ? -16 : -16} textAnchor="middle" fontSize="10" fill="#b9c0e6">{isU ? 'A' + (i + 1) : 'B' + (i + 1)}{!obs && isR && coins.find(c => c.to === i) ? ' ← A' + (coins.find(c => c.to === i).i + 1) : ''}</text>}
        </g>
      }))}
      {coins.map(c => { const [x, yy] = at(c); const dim = follow != null && follow !== c.i && !obs; return <circle key={c.i} cx={x} cy={yy} r={follow === c.i ? 8 : 6} fill={obs ? '#cfd6ff' : hue(c.i)} opacity={dim ? .3 : 1} filter="url(#glow2)" style={{ pointerEvents: 'none' }} /> })}
      {obs && follow != null && <text x="500" y="505" textAnchor="middle" fontSize="13" fill={COL.ring}>All {NC} recipients are equally likely for A{follow + 1}: 1 in {NC} per mixer, 1 in {NC * NC} for the whole route.</text>}
      {!obs && follow != null && <text x="500" y="505" textAnchor="middle" fontSize="13" fill={hue(follow)}>A{follow + 1}’s coin really ends at B{final + 1}. Only the participants know this.</text>}
    </svg>
  )
}

export default function App() {
  const [v, setV] = useState(null), [mode, setMode] = useState('traj'), [busy, setBusy] = useState(false), [view, setView] = useState('story')
  const [on, setOn] = useState({ stealth: true, mixer: true, ring: true, keyimage: true }), [cheat, setCheat] = useState(null), [err, setErr] = useState('')
  const [sel, setSel] = useState(null), [speed, setSpeed] = useState(1), [follow, setFollow] = useState(null)
  const start = () => { setCheat(null); setSel(null); setMode('traj'); api('/sessions').then(setV).catch(() => setErr('The API is not reachable yet. Wait a few seconds after ./up, then reload.')) }
  useEffect(start, [])
  const next = async () => { setBusy(true); const r = await api(`/sessions/${v.id}/advance`); if (r.nodes) { setV(r); setCheat(null); setMode('traj') } setBusy(false) }
  const tryCheat = async () => { setBusy(true); setCheat(await api(`/sessions/${v.id}/replay`, { enforce: on.keyimage })); setBusy(false) }
  if (err) return <div className="boot">{err}</div>
  if (!v) return <div className="boot">Starting a session…</div>
  const L = LESSONS[v.step], rec = v.steps[v.step - 1], story = view === 'story'
  const hops = v.step >= 5 ? 2 : v.step >= 3 ? 1 : 0, p = on.mixer && on.ring ? .2 : 1, odds = v.step ? Math.pow(p, hops) * 100 : null
  const unlocked = { stealth: v.step >= 1, mixer: v.step >= 2, ring: v.step >= 3, key: v.step >= 3 }
  const linked = !(on.mixer && on.ring)
  return (
    <div className="app">
      <header>
        <h1>GhostPath</h1>
        <div className="prog" aria-label={`Step ${v.step} of 5`}>{[1, 2, 3, 4, 5].map(i => <i key={i} className={i <= v.step ? 'done' : ''} />)}</div>
        <div className="badges">{Object.entries(unlocked).map(([k, u]) => <span key={k} className={u ? 'on' : ''} style={{ '--c': COL[k] }}>{{ stealth: 'stealth address', mixer: 'mixer', ring: 'ring signature', key: 'key image' }[k]}</span>)}</div>
        <button className="ghost" onClick={start}>New run</button>
      </header>
      <main>
        <section className="panel stagewrap">
          <div className="bar">
            <div className="seg"><button className={story ? 'sel' : ''} onClick={() => setView('story')}>Guided story</button><button className={!story ? 'sel' : ''} onClick={() => setView('crowd')}>Crowd, fast</button></div>
            <div className="seg">
              <button className={mode === 'traj' ? 'sel' : ''} onClick={() => setMode('traj')}>Trajectory</button>
              <button className={mode === 'obs' ? 'sel' : ''} onClick={() => setMode('obs')}>Observer</button>
            </div>
            {!story && <div className="seg">{[[0, 'Pause'], [1, '1×'], [3, '3×'], [8, 'Fast']].map(([s, l]) => <button key={s} className={speed === s ? 'sel' : ''} onClick={() => setSpeed(s)}>{l}</button>)}</div>}
          </div>
          <p className="cap">{mode === 'traj' ? 'What really happened. Only the participants can see this.' : 'What the blockchain shows. Everything an analyst gets.'}</p>
          {story ? <Stage v={v} mode={mode} on={on} sel={sel} onSel={setSel} /> : <Crowd obs={mode === 'obs'} speed={speed} follow={follow} setFollow={setFollow} linked={mode === 'obs' && linked} />}
          <div className="odds">
            <div><small>Coin-location odds for the observer</small><b>{story ? (odds == null ? '–' : odds + '%') : linked ? '100%' : '12%'}</b>{(story ? odds != null && odds < 100 : !linked) && <em>1 in {story ? Math.round(100 / odds) : 8}</em>}</div>
            <div><small>Is Bob identified?</small><b style={{ color: on.stealth ? COL.stealth : '#ff4d4d' }}>{story && !v.step ? '–' : on.stealth ? 'No' : 'Yes: address reused'}</b></div>
          </div>
        </section>
        <aside>
          {story ? <>
            <section className="panel coach">
              <h2 style={{ color: L.p ? COL[L.p] : '#fff' }}>{L.t}</h2>
              <p>{L.did}</p>
              <h4>Who does what, and why</h4>
              <ul className="beats">{L.beats.map(([w, a, y], i) => <li key={i}><span className="who" style={{ '--c': WHO[w] }}>{w}</span><div>{a}<small>{y}</small></div></li>)}</ul>
              {L.works && <><h4>Why it works</h4><pre className="works">{L.works}</pre></>}
              <p><b>Observer sees.</b> {L.obs}</p>
              <p className="try"><b>Try this.</b> {L.tryit}</p>
              {L.cta ? <button className="cta" disabled={busy} onClick={next}>{L.cta}</button> : <button className="cta" onClick={start}>Run it again</button>}
              {v.step > 0 && mode === 'traj' && <button className="ghost wide pulse" onClick={() => setMode('obs')}>See what an observer sees</button>}
            </section>
            <Inspector n={v.nodes.find(n => n.ID === sel)} mode={mode} />
            <Trail v={v} />
            {rec && <section className="panel"><h3>Receipt from the Go backend {rec.OK != null && <span className={rec.OK ? 'ok' : 'no'}>{rec.OK ? 'signature valid' : 'rejected'}</span>}</h3>
              <dl>{rec.Crypto.map(([a, b], i) => <div key={i}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></section>}
          </> : <section className="panel coach">
            <h2>Many users, one pool</h2>
            <ul className="beats">
              <li><span className="who" style={{ '--c': WHO.Alice }}>Truth</span><div>Eight senders pay eight receivers at once. In Trajectory each coin keeps its colour.<small>This is what the participants know.</small></div></li>
              <li><span className="who" style={{ '--c': WHO.Observer }}>Observer</span><div>Switch to Observer: every coin turns grey. Deposits go in together and come out in another order.<small>Matching them is guessing, not tracing.</small></div></li>
              <li><span className="who" style={{ '--c': WHO.Bob }}>Try</span><div>Click a sender (A1–A8) to follow its coin. In Observer, all eight recipients light up.<small>That is the anonymity set.</small></div></li>
              <li><span className="who" style={{ '--c': WHO.Contract }}>Why it works</span><div>Odds are pool size: 8 users is 1 in 8 per mixer, 1 in 64 over two. A pool of 2 gives only 1 in 2.<small>More users, more hiding. Use the lab to turn primitives off.</small></div></li>
            </ul>
            <p className="mu">This view simulates the same flow at scale. The real signatures run in Guided story.</p>
          </section>}
          <section className="panel"><h3>Break-it lab</h3>
            {TOGGLES.map(([k, n, d]) => <label key={k} className="tog"><input type="checkbox" checked={on[k]} onChange={() => setOn({ ...on, [k]: !on[k] })} /><span className="sw" /><span><b>{n}</b><small>{on[k] ? 'On' : d}</small></span></label>)}
            {story && v.step >= 3 && <><button className="ghost wide" disabled={busy} onClick={tryCheat}>Try to cheat: spend Mixer 1 deposit again</button>
              {cheat && !cheat.error && <div className={'cheat ' + (cheat.accepted ? 'bad' : 'good')}>{cheat.accepted ? <><b>Drained.</b> The forged signature verified ({String(cheat.valid)}) and nothing marked it a repeat, so the pool paid twice.</> : <><b>Double-spend detected.</b> The signature is valid, but key image {cheat.keyImage} was already recorded. Rejected without learning who signed.</>}</div>}</>}
          </section>
        </aside>
      </main>
    </div>
  )
}
