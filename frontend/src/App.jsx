import { useState, useEffect } from 'react'

const COL = { stealth: '#3ef0d0', mixer: '#8b7bff', ring: '#ff5c8a', key: '#ffc857' }
const TOGGLES = [
  ['stealth', 'Stealth addresses', 'Off: Bob reuses one address, so every payment clusters to him.'],
  ['mixer', 'Mixer contracts', 'Off: the coin hops address to address. The route is a visible line.'],
  ['ring', 'Ring signatures', 'Off: a withdrawal names its deposit, so the pool pairs them 1 to 1.'],
  ['keyimage', 'Key images', 'Off: the pool cannot tell a repeat spend from a first spend.'],
]
const LESSONS = [
  { t: 'Alice wants to pay Bob, privately', did: 'On a normal chain, Alice to Bob is one public line, and every later move Bob makes hangs off it. We will route the coin through four privacy tools instead.', obs: 'Nothing has happened yet.', tryit: 'Send the first hop, then flip between Trajectory and Observer after every move.', cta: 'Hop 1: pay a stealth address' },
  { t: 'Stealth address', p: 'stealth', did: 'Alice combined Bob’s public key with a random nonce to derive a brand-new address that only Bob can spend from. Bob never published an address.', obs: 'An unknown address received a coin. Nothing ties it to Bob.', tryit: 'Switch off Stealth addresses in the lab. Every payment lands on one reused Bob address and the observer clusters them.', cta: 'Hop 2: deposit into Mixer 1' },
  { t: 'Mixer deposit', p: 'mixer', did: 'Bob’s one-time key joined four other depositors’ keys inside a pool contract. Those five keys form the ring.', obs: 'Five addresses paid the same contract. Who owns what is not yet visible.', tryit: 'Open the receipt: five ring keys, and only one has a private key Bob holds.', cta: 'Hop 3: withdraw with a ring signature' },
  { t: 'Ring signature and key image', p: 'ring', did: 'Bob proved “I hold one of these five keys” without saying which one, and the pool paid a fresh stealth address. His signature carries a key image: a tag that is identical every time this key signs.', obs: 'Five recipients got paid. Any of the five deposits could be the source: 1 in 5.', tryit: 'Press “Try to cheat”. The forged spend has a valid signature, but the key image gives it away. Then switch off Key images and cheat again.', cta: 'Hop 4: deposit into Mixer 2' },
  { t: 'A second mixer', p: 'mixer', did: 'Same trick, again. Each mixer multiplies the observer’s doubt, and one compromised mixer no longer exposes the whole route.', obs: 'Another five-key pool. Hop 1’s anonymity does not leak into hop 2.', tryit: 'Watch the coin-location odds: two hops is 1 in 25.', cta: 'Hop 5: withdraw to Bob' },
  { t: 'Journey complete', p: 'ring', did: 'The coin reached an address only Bob can spend. Bob’s identity never appeared on-chain.', obs: 'Alice paid a stealth address, two mixers sit in the middle, and no path leads to Bob.', tryit: 'Flip Trajectory and Observer, then switch primitives off one at a time to see which link each one protects.', cta: null },
]
const BASE = { alice: [70, 260], s1: [190, 260], m1: [330, 260], s2: [470, 260], m2: [610, 260], s3: [750, 260], bob: [920, 260] }
const MX = { 1: 330, 2: 610 }, YS = [90, 175, 345, 430]
const pos = id => {
  if (BASE[id]) return BASE[id]
  const [, t, k, j] = id.match(/^([do])(\d)_(\d)$/)
  return [id[0] === 'd' ? MX[k] - 80 : MX[k] + 80, YS[+j]]
}
const PATH = new Set(['alice>s1', 's1>m1', 'm1>s2', 's2>m2', 'm2>s3', 's3>bob'])
const PILLS = { 'alice>s1': ['stealth', 'stealth address'], 's1>m1': ['mixer', 'mixer deposit'], 'm1>s2': ['ring', 'ring signature'], 's2>m2': ['mixer', 'mixer deposit'], 'm2>s3': ['ring', 'ring signature'], 's3>bob': ['stealth', 'only Bob holds d′'] }
const SEG = { 1: ['alice', 's1'], 2: ['s1', 'm1'], 3: ['m1', 's2'], 4: ['s2', 'm2'], 5: ['m2', 's3', 'bob'] }
const norm = r => (r && r.nodes !== undefined ? { ...r, nodes: r.nodes || [], edges: r.edges || [], steps: r.steps || [], keyImages: r.keyImages || [] } : r)
const api = (p, b) => fetch('/api' + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) }).then(r => r.json()).then(norm)

function Pill({ x, y, c, text }) {
  const w = text.length * 6.4 + 16
  return <g transform={`translate(${x},${y})`}><rect x={-w / 2} y={-10} width={w} height={20} rx={10} fill="#0a0d1f" stroke={c} /><text textAnchor="middle" y={4} fill={c} fontSize="10.5">{text}</text></g>
}

function Stage({ v, mode, on }) {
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
  return (
    <svg viewBox="0 0 1000 520" className="stage-svg" role="img" aria-label={obs ? 'Public on-chain graph' : 'True private trajectory'}>
      <defs><filter id="glow"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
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
        const label = hide ? 'Bob (not on-chain)' : red ? 'Bob (reused)' : n.Kind === 'decoy' ? '' : obs && n.ID === 'alice' ? 'Alice’s address' : n.Label
        return <g key={n.ID} transform={`translate(${x},${y})`} style={{ opacity: hide ? .2 : dec ? (obs ? .8 : .35) : spent ? .55 : 1 }} className="node">
          <title>{n.Label}{n.Pub ? ' · ' + n.Pub.slice(0, 16) + '…' : ''}</title>
          {n.Kind === 'mixer' && <circle r={r + 8} fill="none" stroke={c} strokeDasharray="4 6" className="spin" />}
          <circle r={r} fill={dec ? c : '#0a0d1f'} stroke={c} strokeWidth="2.5" strokeDasharray={spent ? '3 3' : 0} filter={dec || spent ? '' : 'url(#glow)'} />
          {n.Kind === 'user' && <text textAnchor="middle" y={6} fontSize="16">{n.ID === 'alice' ? 'A' : 'B'}</text>}
          {n.Kind === 'mixer' && obs && <text textAnchor="middle" y={-44} fill={on.mixer && on.ring ? COL.mixer : '#ff4d4d'} fontSize="12">{has(`o${n.ID[1]}_0`) ? (on.mixer && on.ring ? '1 in 5' : '1 in 1') : '5 deposits'}</text>}
          <text textAnchor="middle" y={r + 16} fill={red ? '#ff4d4d' : '#b9c0e6'} fontSize="12">{label}</text>
        </g>
      })}
      {!obs && (seg ? <circle r="8" fill="#fff" filter="url(#glow)" key={v.step}><animateMotion dur="1.3s" fill="freeze" path={d} /></circle> : <circle cx="70" cy="260" r="8" fill="#fff" filter="url(#glow)" className="beat" />)}
      {obs && v.step >= 5 && <text x="500" y="500" textAnchor="middle" fontSize="14" fill={reuse || linked ? '#ff4d4d' : COL.stealth}>{reuse || linked ? 'The observer rebuilt the path.' : 'The trajectory you just saw is not recoverable from this graph.'}</text>}
    </svg>
  )
}

export default function App() {
  const [v, setV] = useState(null), [mode, setMode] = useState('traj'), [busy, setBusy] = useState(false)
  const [on, setOn] = useState({ stealth: true, mixer: true, ring: true, keyimage: true }), [cheat, setCheat] = useState(null), [err, setErr] = useState('')
  const start = () => { setCheat(null); setMode('traj'); api('/sessions').then(setV).catch(() => setErr('The API is not reachable yet. Wait a few seconds after ./up, then reload.')) }
  useEffect(start, [])
  const next = async () => { setBusy(true); const r = await api(`/sessions/${v.id}/advance`); if (r.nodes) { setV(r); setCheat(null); setMode('traj') } setBusy(false) }
  const tryCheat = async () => { setBusy(true); setCheat(await api(`/sessions/${v.id}/replay`, { enforce: on.keyimage })); setBusy(false) }
  if (err) return <div className="boot">{err}</div>
  if (!v) return <div className="boot">Starting a session…</div>
  const L = LESSONS[v.step], rec = v.steps[v.step - 1]
  const hops = v.step >= 5 ? 2 : v.step >= 3 ? 1 : 0, p = on.mixer && on.ring ? .2 : 1, odds = v.step ? Math.pow(p, hops) * 100 : null
  const unlocked = { stealth: v.step >= 1, mixer: v.step >= 2, ring: v.step >= 3, key: v.step >= 3 }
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
            <div className="seg" role="tablist">
              <button role="tab" aria-selected={mode === 'traj'} className={mode === 'traj' ? 'sel' : ''} onClick={() => setMode('traj')}>Trajectory</button>
              <button role="tab" aria-selected={mode === 'obs'} className={mode === 'obs' ? 'sel' : ''} onClick={() => setMode('obs')}>Observer</button>
            </div>
            <p>{mode === 'traj' ? 'What really happened. Only the participants can see this.' : 'What the blockchain shows. Everything an analyst gets.'}</p>
          </div>
          <Stage v={v} mode={mode} on={on} />
          <div className="odds">
            <div><small>Coin-location odds for the observer</small><b>{odds == null ? '–' : odds < 1 ? odds.toFixed(0) + '%' : odds + '%'}</b>{odds != null && odds < 100 && <em>1 in {Math.round(100 / odds)}</em>}</div>
            <div><small>Is Bob identified?</small><b style={{ color: on.stealth ? COL.stealth : '#ff4d4d' }}>{v.step ? (on.stealth ? 'No' : 'Yes: address reused') : '–'}</b></div>
          </div>
        </section>
        <aside>
          <section className="panel coach">
            <h2 style={{ color: L.p ? COL[L.p] : '#fff' }}>{L.t}</h2>
            <p>{L.did}</p>
            <p><b>Observer sees.</b> {L.obs}</p>
            <p className="try"><b>Try this.</b> {L.tryit}</p>
            {L.cta ? <button className="cta" disabled={busy} onClick={next}>{L.cta}</button> : <button className="cta" onClick={start}>Run it again</button>}
            {v.step > 0 && mode === 'traj' && <button className="ghost wide pulse" onClick={() => setMode('obs')}>See what an observer sees</button>}
          </section>
          {rec && <section className="panel"><h3>Receipt from the Go backend {rec.OK != null && <span className={rec.OK ? 'ok' : 'no'}>{rec.OK ? 'signature valid' : 'rejected'}</span>}</h3>
            <dl>{rec.Crypto.map(([a, b], i) => <div key={i}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></section>}
          <section className="panel"><h3>Break-it lab</h3>
            {TOGGLES.map(([k, n, d]) => <label key={k} className="tog"><input type="checkbox" checked={on[k]} onChange={() => setOn({ ...on, [k]: !on[k] })} /><span className="sw" /><span><b>{n}</b><small>{on[k] ? 'On' : d}</small></span></label>)}
            {v.step >= 3 && <><button className="ghost wide" disabled={busy} onClick={tryCheat}>Try to cheat: spend Mixer 1 deposit again</button>
              {cheat && !cheat.error && <div className={'cheat ' + (cheat.accepted ? 'bad' : 'good')}>{cheat.accepted ? <><b>Drained.</b> The forged signature verified ({String(cheat.valid)}) and nothing marked it a repeat, so the pool paid twice.</> : <><b>Double-spend detected.</b> The signature is valid, but key image {cheat.keyImage} was already recorded. Rejected without learning who signed.</>}</div>}</>}
          </section>
        </aside>
      </main>
    </div>
  )
}
