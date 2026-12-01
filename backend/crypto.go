package main

// Real (but demo-grade) elliptic-curve crypto on P-256:
//  - stealth addresses (ECDH, Q' = Q + H(eQ)G)
//  - LSAG linkable ring signatures (Liu-Wei-Wong) with key images
// NOTE: hashPoint(P)=H(P)*G is a demo shortcut; production systems (Monero)
// use a hash-to-curve function whose discrete log nobody knows.

import (
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"math/big"
)

var C = elliptic.P256()
var N = C.Params().N

type Pt struct{ X, Y *big.Int }

func pad(k *big.Int) []byte { return new(big.Int).Mod(k, N).FillBytes(make([]byte, 32)) }
func mulG(k *big.Int) Pt    { x, y := C.ScalarBaseMult(pad(k)); return Pt{x, y} }
func mul(p Pt, k *big.Int) Pt {
	x, y := C.ScalarMult(p.X, p.Y, pad(k))
	return Pt{x, y}
}
func add(a, b Pt) Pt { x, y := C.Add(a.X, a.Y, b.X, b.Y); return Pt{x, y} }
func ser(p Pt) []byte {
	return append(p.X.FillBytes(make([]byte, 32)), p.Y.FillBytes(make([]byte, 32))...)
}
func unser(b []byte) Pt { return Pt{new(big.Int).SetBytes(b[:32]), new(big.Int).SetBytes(b[32:])} }
func hx(p Pt) string    { return hex.EncodeToString(ser(p)) }
func unhx(s string) Pt  { b, _ := hex.DecodeString(s); return unser(b) }
func rs() *big.Int {
	k, _ := rand.Int(rand.Reader, new(big.Int).Sub(N, big.NewInt(1)))
	return k.Add(k, big.NewInt(1))
}
func hs(parts ...[]byte) *big.Int {
	h := sha256.New()
	for _, p := range parts {
		h.Write(p)
	}
	return new(big.Int).Mod(new(big.Int).SetBytes(h.Sum(nil)), N)
}
func hashPoint(p Pt) Pt { return mulG(hs(ser(p))) }

// stealth derives a one-time address for the owner of (d, Q=dG).
// Returns one-time pubkey Q', its private key d+c, and the published nonce point R=eG.
func stealth(d *big.Int, Q Pt) (Qp Pt, dp *big.Int, R Pt, c *big.Int) {
	e := rs()
	R = mulG(e)
	c = hs(ser(mul(Q, e))) // sender computes H(eQ); owner recomputes H(dR) - same value
	Qp = add(Q, mulG(c))
	dp = new(big.Int).Mod(new(big.Int).Add(d, c), N)
	return
}

func sign(msg []byte, ring []Pt, pi int, x *big.Int) (*big.Int, []*big.Int, Pt) {
	n := len(ring)
	hp := hashPoint(ring[pi])
	I := mul(hp, x) // key image: deterministic tag of the private key
	s := make([]*big.Int, n)
	c := make([]*big.Int, n)
	u := rs()
	c[(pi+1)%n] = hs(msg, ser(mulG(u)), ser(mul(hp, u)))
	for k := 1; k < n; k++ {
		i := (pi + k) % n
		s[i] = rs()
		L := add(mulG(s[i]), mul(ring[i], c[i]))
		R := add(mul(hashPoint(ring[i]), s[i]), mul(I, c[i]))
		c[(i+1)%n] = hs(msg, ser(L), ser(R))
	}
	s[pi] = new(big.Int).Mod(new(big.Int).Sub(u, new(big.Int).Mul(c[pi], x)), N)
	return c[0], s, I
}

func verify(msg []byte, ring []Pt, c0 *big.Int, s []*big.Int, I Pt) bool {
	c := c0
	for i := range ring {
		L := add(mulG(s[i]), mul(ring[i], c))
		R := add(mul(hashPoint(ring[i]), s[i]), mul(I, c))
		c = hs(msg, ser(L), ser(R))
	}
	return c.Cmp(c0) == 0
}
