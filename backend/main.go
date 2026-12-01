package main

import (
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log"
	"math/big"
	"math/rand"
	"net/http"
	"os"
	"time"

	_ "github.com/lib/pq"
)

var db *sql.DB

const RING = 5

type Node struct {
	ID, Label, Kind, Pub string
	Chain, Secret        [][2]string
}
type Edge struct {
	From, To, Prim string
	Public         bool
	Step           int
}
type Step struct {
	N      int
	Prim   string
	Title  string
	Crypto [][2]string
	OK     *bool
}
type SigJ struct {
	C0, I, Msg string
	S          []string
}
type State struct {
	ID    string
	Step  int
	D, Q  string
	Nodes []Node
	Edges []Edge
	Steps []Step
	X     []string // one-time private keys (server-side only)
	Rings [][]string
	Pi    []int
	Sigs  []SigJ
}

func short(h string) string { return h[:6] + "…" + h[len(h)-4:] }
func bi(s string) *big.Int  { v, _ := new(big.Int).SetString(s, 16); return v }
func sha(b []byte) []byte   { return hs(b).FillBytes(make([]byte, 32)) }

func (s *State) node(id, label, kind string, p Pt) {
	pub := ""
	if p.X != nil {
		pub = hx(p)
	}
	s.Nodes = append(s.Nodes, Node{ID: id, Label: label, Kind: kind, Pub: pub})
}
func (s *State) info(id string, chain, secret [][2]string) {
	for i := range s.Nodes {
		if s.Nodes[i].ID == id {
			s.Nodes[i].Chain = append(s.Nodes[i].Chain, chain...)
			s.Nodes[i].Secret = append(s.Nodes[i].Secret, secret...)
		}
	}
}
func (s *State) edge(a, b, prim string, public bool) {
	s.Edges = append(s.Edges, Edge{a, b, prim, public, s.Step + 1})
}

func (s *State) deposit(k int, from string, fromPub Pt) Step {
	ring := make([]Pt, RING)
	pi := rand.Intn(RING)
	hexes := []string{}
	for i := range ring {
		if i == pi {
			ring[i] = fromPub
		} else {
			ring[i] = mulG(rs())
		}
		hexes = append(hexes, hx(ring[i]))
	}
	s.Rings, s.Pi = append(s.Rings, hexes), append(s.Pi, pi)
	m := fmt.Sprintf("m%d", k)
	s.node(m, fmt.Sprintf("Mixer %d", k), "mixer", Pt{})
	s.edge(from, m, "mixer", true)
	rk := [][2]string{}
	for i, h := range hexes {
		rk = append(rk, [2]string{fmt.Sprintf("ring[%d]", i), short(h)})
	}
	s.info(m, rk, [][2]string{{"real signer slot π", fmt.Sprint(pi)}, {"who knows π", "only the depositor"}})
	s.info(from, [][2]string{{"deposited into", fmt.Sprintf("%s as ring[%d]", m, pi)}}, nil)
	j := 0
	for i := range ring {
		if i == pi {
			continue
		}
		id := fmt.Sprintf("d%d_%d", k, j)
		j++
		s.node(id, "other depositor", "decoy", ring[i])
		s.info(id, [][2]string{{"one-time key", short(hx(ring[i]))}, {"tx", "deposit into " + m}}, [][2]string{{"owner", "unknown to everyone but them"}})
		s.edge(id, m, "mixer", true)
	}
	cr := [][2]string{{"ring size", fmt.Sprint(RING)}}
	for i, h := range hexes {
		t := short(h)
		if i == pi {
			t += "  ← yours"
		}
		cr = append(cr, [2]string{fmt.Sprintf("ring[%d]", i), t})
	}
	return Step{Prim: "mixer", Title: "Deposit into the mixer", Crypto: cr}
}

func (s *State) withdraw(k int, from, to string) Step {
	ring := []Pt{}
	for _, h := range s.Rings[k-1] {
		ring = append(ring, unhx(h))
	}
	x := bi(s.X[k-1])
	Qn, dn, R, c := stealth(bi(s.D), unhx(s.Q))
	msg := sha(ser(Qn))
	c0, ss, I := sign(msg, ring, s.Pi[k-1], x)
	ok := verify(msg, ring, c0, ss, I)
	ih := hx(I)
	res, _ := db.Exec(`INSERT INTO key_images(session,image,mixer) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, s.ID, ih, k)
	if n, _ := res.RowsAffected(); n == 0 {
		ok = false
	}
	sj := SigJ{C0: c0.Text(16), I: ih, Msg: hex.EncodeToString(msg)}
	for _, v := range ss {
		sj.S = append(sj.S, v.Text(16))
	}
	s.Sigs = append(s.Sigs, sj)
	s.X = append(s.X, dn.Text(16))
	m := fmt.Sprintf("m%d", k)
	s.node(to, "stealth "+to[1:], "stealth", Qn)
	s.info(to, [][2]string{{"address Q′ = Q + c·G", short(hx(Qn))}, {"nonce R = e·G", short(hx(R))}, {"paid by", m}, {"authorised by", "ring signature c0 " + short(sj.C0)}, {"key image shown", short(ih)}},
		[][2]string{{"shared secret c", short(c.Text(16))}, {"spend key d′ = d + c", "only Bob can compute"}, {"owner", "Bob (invisible on-chain)"}})
	s.info(m, [][2]string{{fmt.Sprintf("key image #%d recorded", k), short(ih)}}, nil)
	s.edge(m, to, "ring", true)
	s.edge(from, to, "ring", false) // the TRUE pairing - never on-chain
	for j := 0; j < RING-1; j++ {
		id := fmt.Sprintf("o%d_%d", k, j)
		dp := mulG(rs())
		s.node(id, "other recipient", "decoy", dp)
		s.info(id, [][2]string{{"one-time key", short(hx(dp))}, {"tx", "paid by " + m}}, [][2]string{{"owner", "unknown to everyone but them"}})
		s.edge(m, id, "ring", true)
	}
	return Step{Prim: "ring", Title: "Withdraw with a ring signature", OK: &ok, Crypto: [][2]string{
		{"fresh nonce R=eG", short(hx(R))}, {"payout address Q'=Q+cG", short(hx(Qn))},
		{"ring signature c0", short(sj.C0)}, {"valid for 1 of 5 keys?", fmt.Sprint(ok)},
		{"key image I=x·Hp(P)", short(ih)}, {"image seen before?", "no → now recorded"}}}
}

func (s *State) advance() error {
	if s.Step >= 5 {
		return fmt.Errorf("journey complete")
	}
	d, Q := bi(s.D), unhx(s.Q)
	var st Step
	switch s.Step {
	case 0:
		Qp, dp, R, c := stealth(d, Q)
		s.X = append(s.X, dp.Text(16))
		s.node("s1", "stealth 1", "stealth", Qp)
		s.info("s1", [][2]string{{"address Q′ = Q + c·G", short(hx(Qp))}, {"nonce R = e·G", short(hx(R))}, {"tx", "Alice → Q′ : 1 coin, R"}},
			[][2]string{{"shared secret c", short(c.Text(16))}, {"spend key d′ = d + c", "only Bob can compute"}, {"owner", "Bob (invisible on-chain)"}})
		s.edge("alice", "s1", "stealth", true)
		st = Step{Prim: "stealth", Title: "Pay a one-time stealth address", Crypto: [][2]string{
			{"Bob's public key Q=dG", short(hx(Q))}, {"Alice's nonce R=eG", short(hx(R))},
			{"shared secret c=H(eQ)=H(dR)", short(c.Text(16))}, {"one-time address Q'=Q+cG", short(hx(Qp))},
			{"Bob's key for it d'=d+c", "only Bob can compute"}}}
	case 1:
		st = s.deposit(1, "s1", mulG(bi(s.X[0])))
	case 2:
		st = s.withdraw(1, "s1", "s2")
	case 3:
		st = s.deposit(2, "s2", mulG(bi(s.X[1])))
	case 4:
		st = s.withdraw(2, "s2", "s3")
		s.edge("s3", "bob", "stealth", false)
	}
	s.Step++
	st.N = s.Step
	s.Steps = append(s.Steps, st)
	return nil
}

// replay: a cheater re-uses the same key to withdraw from mixer 1 a second time.
func (s *State) replay(enforce bool) map[string]any {
	ring := []Pt{}
	for _, h := range s.Rings[0] {
		ring = append(ring, unhx(h))
	}
	msg := sha(ser(mulG(rs())))
	c0, ss, I := sign(msg, ring, s.Pi[0], bi(s.X[0]))
	valid := verify(msg, ring, c0, ss, I)
	ih := hx(I)
	accepted := true
	if enforce {
		res, _ := db.Exec(`INSERT INTO key_images(session,image,mixer) VALUES($1,$2,1) ON CONFLICT DO NOTHING`, s.ID, ih)
		n, _ := res.RowsAffected()
		accepted = n > 0
	}
	return map[string]any{"valid": valid, "accepted": accepted, "enforced": enforce,
		"keyImage": short(ih), "sameImage": ih == s.Sigs[0].I}
}

func (s *State) view() map[string]any {
	imgs := []map[string]any{}
	for i, g := range s.Sigs {
		imgs = append(imgs, map[string]any{"mixer": i + 1, "image": short(g.I)})
	}
	nodes, edges, steps := s.Nodes, s.Edges, s.Steps
	if nodes == nil {
		nodes = []Node{}
	}
	if edges == nil {
		edges = []Edge{}
	}
	if steps == nil {
		steps = []Step{}
	}
	return map[string]any{"id": s.ID, "step": s.Step, "nodes": nodes, "edges": edges,
		"steps": steps, "keyImages": imgs, "ringSize": RING}
}

func load(id string) (*State, error) {
	var b string
	if err := db.QueryRow(`SELECT state FROM sessions WHERE id=$1`, id).Scan(&b); err != nil {
		return nil, err
	}
	s := &State{}
	return s, json.Unmarshal([]byte(b), s)
}
func save(s *State) {
	b, _ := json.Marshal(s)
	db.Exec(`UPDATE sessions SET state=$2 WHERE id=$1`, s.ID, string(b))
}
func out(w http.ResponseWriter, v any, code int) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

func main() {
	var err error
	for i := 0; i < 30; i++ {
		if db, err = sql.Open("postgres", os.Getenv("DATABASE_URL")); err == nil && db.Ping() == nil {
			break
		}
		time.Sleep(time.Second)
	}
	if err != nil {
		log.Fatal(err)
	}
	db.Exec(`CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, state JSONB NOT NULL, created TIMESTAMPTZ DEFAULT now())`)
	db.Exec(`CREATE TABLE IF NOT EXISTS key_images(session TEXT, image TEXT, mixer INT, PRIMARY KEY(session,image))`)

	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/sessions", func(w http.ResponseWriter, r *http.Request) {
		d := rs()
		s := &State{ID: hex.EncodeToString(sha(ser(mulG(rs())))[:6]), D: d.Text(16), Q: hx(mulG(d))}
		s.node("alice", "Alice", "user", Pt{})
		s.node("bob", "Bob", "user", mulG(d))
		s.info("alice", [][2]string{{"role", "sender wallet"}, {"tx", "pays Q′₁ and publishes R"}}, [][2]string{{"keeps", "nonce e of each payment"}})
		s.info("bob", [][2]string{{"master public Q = d·G", short(s.Q)}, {"note", "never appears on-chain"}}, [][2]string{{"master private d", "only Bob"}})
		b, _ := json.Marshal(s)
		db.Exec(`INSERT INTO sessions(id,state) VALUES($1,$2)`, s.ID, string(b))
		out(w, s.view(), 201)
	})
	mux.HandleFunc("POST /api/sessions/{id}/advance", func(w http.ResponseWriter, r *http.Request) {
		s, err := load(r.PathValue("id"))
		if err != nil {
			out(w, map[string]string{"error": "no such session"}, 404)
			return
		}
		if err := s.advance(); err != nil {
			out(w, map[string]string{"error": err.Error()}, 409)
			return
		}
		save(s)
		out(w, s.view(), 200)
	})
	mux.HandleFunc("POST /api/sessions/{id}/replay", func(w http.ResponseWriter, r *http.Request) {
		s, err := load(r.PathValue("id"))
		var body struct{ Enforce bool }
		json.NewDecoder(r.Body).Decode(&body)
		if err != nil || s.Step < 3 {
			out(w, map[string]string{"error": "finish hop 2 first"}, 409)
			return
		}
		out(w, s.replay(body.Enforce), 200)
	})
	log.Println("api on :8081")
	log.Fatal(http.ListenAndServe(":8081", mux))
}
