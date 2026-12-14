package auth

import (
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hmac"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"
)

type testSigner struct {
	ecPriv  *ecdsa.PrivateKey
	rsaPriv *rsa.PrivateKey
	ecKid   string
	rsaKid  string
	jwks    []byte
}

func newTestSigner(t *testing.T) testSigner {
	t.Helper()
	ecPriv, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatalf("generate EC key: %v", err)
	}
	rsaPriv, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("generate RSA key: %v", err)
	}

	xBytes := make([]byte, 32)
	yBytes := make([]byte, 32)
	ecPriv.X.FillBytes(xBytes)
	ecPriv.Y.FillBytes(yBytes)

	eBytes := []byte{0x01, 0x00, 0x01} // 65537
	doc := map[string]any{
		"keys": []map[string]any{
			{
				"kty": "EC",
				"crv": "P-256",
				"use": "sig",
				"alg": "ES256",
				"kid": "ec-k1",
				"x":   base64.RawURLEncoding.EncodeToString(xBytes),
				"y":   base64.RawURLEncoding.EncodeToString(yBytes),
			},
			{
				"kty": "RSA",
				"use": "sig",
				"alg": "RS256",
				"kid": "rsa-k1",
				"n":   base64.RawURLEncoding.EncodeToString(rsaPriv.N.Bytes()),
				"e":   base64.RawURLEncoding.EncodeToString(eBytes),
			},
		},
	}
	raw, err := json.Marshal(doc)
	if err != nil {
		t.Fatalf("marshal JWKS: %v", err)
	}
	return testSigner{
		ecPriv:  ecPriv,
		rsaPriv: rsaPriv,
		ecKid:   "ec-k1",
		rsaKid:  "rsa-k1",
		jwks:    raw,
	}
}

func (s testSigner) signES256(t *testing.T, claims map[string]any) string {
	t.Helper()
	return signWithHeader(t, map[string]any{"alg": "ES256", "typ": "JWT", "kid": s.ecKid}, claims, func(input []byte) []byte {
		h := sha256.Sum256(input)
		r, sv, err := ecdsa.Sign(rand.Reader, s.ecPriv, h[:])
		if err != nil {
			t.Fatalf("ecdsa.Sign: %v", err)
		}
		out := make([]byte, 64)
		r.FillBytes(out[:32])
		sv.FillBytes(out[32:])
		return out
	})
}

func (s testSigner) signRS256(t *testing.T, claims map[string]any) string {
	t.Helper()
	return signWithHeader(t, map[string]any{"alg": "RS256", "typ": "JWT", "kid": s.rsaKid}, claims, func(input []byte) []byte {
		h := sha256.Sum256(input)
		sig, err := rsa.SignPKCS1v15(rand.Reader, s.rsaPriv, crypto.SHA256, h[:])
		if err != nil {
			t.Fatalf("rsa.SignPKCS1v15: %v", err)
		}
		return sig
	})
}

func signHS256(t *testing.T, claims map[string]any, secret []byte) string {
	t.Helper()
	return signWithHeader(t, map[string]any{"alg": "HS256", "typ": "JWT"}, claims, func(input []byte) []byte {
		mac := hmac.New(sha256.New, secret)
		mac.Write(input)
		return mac.Sum(nil)
	})
}

func signWithHeader(t *testing.T, hdr map[string]any, claims map[string]any, signFn func([]byte) []byte) string {
	t.Helper()
	hb, err := json.Marshal(hdr)
	if err != nil {
		t.Fatalf("marshal header: %v", err)
	}
	cb, err := json.Marshal(claims)
	if err != nil {
		t.Fatalf("marshal claims: %v", err)
	}
	input := base64.RawURLEncoding.EncodeToString(hb) + "." + base64.RawURLEncoding.EncodeToString(cb)
	sig := signFn([]byte(input))
	return input + "." + base64.RawURLEncoding.EncodeToString(sig)
}

func TestVerifierES256AndRS256FromFile(t *testing.T) {
	signer := newTestSigner(t)
	jwksPath := filepath.Join(t.TempDir(), "jwks.json")
	if err := os.WriteFile(jwksPath, signer.jwks, 0o600); err != nil {
		t.Fatalf("write jwks: %v", err)
	}
	ks, err := LoadJWKSFromFile(jwksPath)
	if err != nil {
		t.Fatalf("LoadJWKSFromFile: %v", err)
	}

	now := time.Unix(1700000000, 0)
	v, err := NewVerifier(VerifierConfig{
		KeySet:           ks,
		ExpectedIssuer:   "https://auth.kpss.test/auth/v1",
		ExpectedAudience: "authenticated",
		ClockSkew:        5 * time.Second,
	})
	if err != nil {
		t.Fatalf("NewVerifier: %v", err)
	}

	esTok := signer.signES256(t, map[string]any{
		"sub": "00000000-0000-4000-8000-000000001201",
		"iss": "https://auth.kpss.test/auth/v1",
		"aud": "authenticated",
		"exp": now.Add(5 * time.Minute).Unix(),
	})
	claims, err := v.Verify(esTok, now)
	if err != nil {
		t.Fatalf("verify ES256: %v", err)
	}
	if claims.Sub != "00000000-0000-4000-8000-000000001201" {
		t.Fatalf("unexpected sub: %q", claims.Sub)
	}

	rsTok := signer.signRS256(t, map[string]any{
		"sub": "00000000-0000-4000-8000-000000001202",
		"iss": "https://auth.kpss.test/auth/v1",
		"aud": []string{"other", "authenticated"},
		"exp": now.Add(5 * time.Minute).Unix(),
	})
	rsClaims, err := v.Verify(rsTok, now)
	if err != nil {
		t.Fatalf("verify RS256: %v", err)
	}
	if rsClaims.Sub != "00000000-0000-4000-8000-000000001202" {
		t.Fatalf("unexpected RS256 sub: %q", rsClaims.Sub)
	}
}

func TestVerifierRejectsExpiredWrongIssWrongAudAndHS256(t *testing.T) {
	signer := newTestSigner(t)
	ks, err := LoadJWKSFromBytes(signer.jwks)
	if err != nil {
		t.Fatalf("LoadJWKSFromBytes: %v", err)
	}
	now := time.Unix(1700000000, 0)
	v, err := NewVerifier(VerifierConfig{
		KeySet:           ks,
		ExpectedIssuer:   "https://auth.kpss.test/auth/v1",
		ExpectedAudience: "authenticated",
		ClockSkew:        5 * time.Second,
	})
	if err != nil {
		t.Fatalf("NewVerifier: %v", err)
	}

	t.Run("expired", func(t *testing.T) {
		tok := signer.signES256(t, map[string]any{
			"sub": "u-1",
			"iss": "https://auth.kpss.test/auth/v1",
			"aud": "authenticated",
			"exp": now.Add(-10 * time.Second).Unix(),
		})
		if _, err := v.Verify(tok, now); !errors.Is(err, ErrTokenExpired) {
			t.Fatalf("expected ErrTokenExpired, got %v", err)
		}
	})

	t.Run("wrong-issuer", func(t *testing.T) {
		tok := signer.signES256(t, map[string]any{
			"sub": "u-1",
			"iss": "https://evil.example/auth/v1",
			"aud": "authenticated",
			"exp": now.Add(5 * time.Minute).Unix(),
		})
		if _, err := v.Verify(tok, now); !errors.Is(err, ErrInvalidIssuer) {
			t.Fatalf("expected ErrInvalidIssuer, got %v", err)
		}
	})

	t.Run("wrong-audience", func(t *testing.T) {
		tok := signer.signES256(t, map[string]any{
			"sub": "u-1",
			"iss": "https://auth.kpss.test/auth/v1",
			"aud": "anon",
			"exp": now.Add(5 * time.Minute).Unix(),
		})
		if _, err := v.Verify(tok, now); !errors.Is(err, ErrInvalidAudience) {
			t.Fatalf("expected ErrInvalidAudience, got %v", err)
		}
	})

	t.Run("hs256-refused", func(t *testing.T) {
		tok := signHS256(t, map[string]any{
			"sub": "u-1",
			"iss": "https://auth.kpss.test/auth/v1",
			"aud": "authenticated",
			"exp": now.Add(5 * time.Minute).Unix(),
		}, []byte("symmetric-secret"))
		if _, err := v.Verify(tok, now); !errors.Is(err, ErrUnsupportedAlgorithm) {
			t.Fatalf("expected ErrUnsupportedAlgorithm for HS256, got %v", err)
		}
	})

	t.Run("tampered-signature", func(t *testing.T) {
		tok := signer.signES256(t, map[string]any{
			"sub": "u-1",
			"iss": "https://auth.kpss.test/auth/v1",
			"aud": "authenticated",
			"exp": now.Add(5 * time.Minute).Unix(),
		})
		tampered := tok[:len(tok)-2] + "aa"
		if _, err := v.Verify(tampered, now); err == nil {
			t.Fatal("expected error for tampered signature")
		}
	})

	t.Run("missing-sub", func(t *testing.T) {
		tok := signer.signES256(t, map[string]any{
			"iss": "https://auth.kpss.test/auth/v1",
			"aud": "authenticated",
			"exp": now.Add(5 * time.Minute).Unix(),
		})
		if _, err := v.Verify(tok, now); !errors.Is(err, ErrMissingSubject) {
			t.Fatalf("expected ErrMissingSubject, got %v", err)
		}
	})
}
