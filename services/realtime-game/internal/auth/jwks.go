package auth

import (
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"os"
)

type jwkDocument struct {
	Keys []jwkEntry `json:"keys"`
}

type jwkEntry struct {
	Kty string `json:"kty"`
	Kid string `json:"kid,omitempty"`
	Alg string `json:"alg,omitempty"`
	Use string `json:"use,omitempty"`
	Crv string `json:"crv,omitempty"`
	X   string `json:"x,omitempty"`
	Y   string `json:"y,omitempty"`
	N   string `json:"n,omitempty"`
	E   string `json:"e,omitempty"`
}

// KeySet holds parsed public keys from a local JWKS document.
type KeySet struct {
	keys []parsedKey
}

type parsedKey struct {
	kid string
	alg string
	kty string
	ec  *ecdsa.PublicKey
	rsa *rsa.PublicKey
}

// LoadJWKSFromFile reads and parses a JWKS JSON file from disk.
func LoadJWKSFromFile(path string) (*KeySet, error) {
	if path == "" {
		return nil, errors.New("JWKS file path is required")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read JWKS file %q: %w", path, err)
	}
	return LoadJWKSFromBytes(data)
}

// LoadJWKSFromBytes parses a JWKS JSON document into a KeySet.
func LoadJWKSFromBytes(data []byte) (*KeySet, error) {
	var doc jwkDocument
	if err := json.Unmarshal(data, &doc); err != nil {
		return nil, fmt.Errorf("parse JWKS JSON: %w", err)
	}
	if len(doc.Keys) == 0 {
		return nil, errors.New("JWKS contains no keys")
	}

	ks := &KeySet{keys: make([]parsedKey, 0, len(doc.Keys))}
	for i, raw := range doc.Keys {
		if raw.Use != "" && raw.Use != "sig" {
			continue
		}
		switch raw.Kty {
		case "EC":
			pub, err := parseECP256Key(raw)
			if err != nil {
				return nil, fmt.Errorf("JWKS key[%d] (%s): %w", i, raw.Kid, err)
			}
			ks.keys = append(ks.keys, parsedKey{
				kid: raw.Kid,
				alg: raw.Alg,
				kty: "EC",
				ec:  pub,
			})
		case "RSA":
			pub, err := parseRSAPublicKey(raw)
			if err != nil {
				return nil, fmt.Errorf("JWKS key[%d] (%s): %w", i, raw.Kid, err)
			}
			ks.keys = append(ks.keys, parsedKey{
				kid: raw.Kid,
				alg: raw.Alg,
				kty: "RSA",
				rsa: pub,
			})
		default:
			// Ignore symmetric or unsupported key types (e.g. "oct"); HS256 is refused anyway.
			continue
		}
	}
	if len(ks.keys) == 0 {
		return nil, errors.New("JWKS contains no usable asymmetric signing keys (EC P-256 or RSA)")
	}
	return ks, nil
}

func (ks *KeySet) matchingKeys(alg, kid string) []parsedKey {
	if ks == nil {
		return nil
	}
	var out []parsedKey
	for _, k := range ks.keys {
		if kid != "" && k.kid != kid {
			continue
		}
		if k.alg != "" && k.alg != alg {
			continue
		}
		if alg == "ES256" && k.ec != nil {
			out = append(out, k)
		} else if alg == "RS256" && k.rsa != nil {
			out = append(out, k)
		}
	}
	return out
}

func parseECP256Key(raw jwkEntry) (*ecdsa.PublicKey, error) {
	if raw.Crv != "P-256" {
		return nil, fmt.Errorf("unsupported EC curve %q (only P-256 supported)", raw.Crv)
	}
	xb, err := base64.RawURLEncoding.DecodeString(raw.X)
	if err != nil {
		return nil, fmt.Errorf("decode EC x: %w", err)
	}
	yb, err := base64.RawURLEncoding.DecodeString(raw.Y)
	if err != nil {
		return nil, fmt.Errorf("decode EC y: %w", err)
	}
	if len(xb) != 32 || len(yb) != 32 {
		return nil, fmt.Errorf("invalid P-256 coordinate length (got %d, %d)", len(xb), len(yb))
	}
	uncompressed := make([]byte, 1+32+32)
	uncompressed[0] = 0x04
	copy(uncompressed[1:33], xb)
	copy(uncompressed[33:65], yb)

	// Validate point on curve using crypto/ecdh (rejects infinity and off-curve coordinates).
	if _, err := ecdh.P256().NewPublicKey(uncompressed); err != nil {
		return nil, fmt.Errorf("invalid P-256 point: %w", err)
	}

	return &ecdsa.PublicKey{
		Curve: elliptic.P256(),
		X:     new(big.Int).SetBytes(xb),
		Y:     new(big.Int).SetBytes(yb),
	}, nil
}

func parseRSAPublicKey(raw jwkEntry) (*rsa.PublicKey, error) {
	nb, err := base64.RawURLEncoding.DecodeString(raw.N)
	if err != nil {
		return nil, fmt.Errorf("decode RSA n: %w", err)
	}
	eb, err := base64.RawURLEncoding.DecodeString(raw.E)
	if err != nil {
		return nil, fmt.Errorf("decode RSA e: %w", err)
	}
	if len(nb) < 128 {
		return nil, fmt.Errorf("RSA modulus too short (%d bytes)", len(nb))
	}
	if len(eb) == 0 || len(eb) > 8 {
		return nil, errors.New("invalid RSA exponent")
	}
	var eVal int
	for _, b := range eb {
		eVal = (eVal << 8) | int(b)
	}
	if eVal < 3 {
		return nil, fmt.Errorf("invalid RSA exponent %d", eVal)
	}
	return &rsa.PublicKey{
		N: new(big.Int).SetBytes(nb),
		E: eVal,
	}, nil
}
