package auth

import (
	"crypto"
	"crypto/ecdsa"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"time"
)

var (
	// ErrMalformedToken indicates a non-compact or unparseable JWT.
	ErrMalformedToken = errors.New("malformed JWT")
	// ErrUnsupportedAlgorithm indicates a disallowed signing algorithm (including HS256).
	ErrUnsupportedAlgorithm = errors.New("unsupported or forbidden JWT algorithm")
	// ErrInvalidSignature indicates cryptographic verification failure or unknown key.
	ErrInvalidSignature = errors.New("invalid JWT signature")
	// ErrTokenExpired indicates the exp claim has passed beyond clock skew.
	ErrTokenExpired = errors.New("JWT expired")
	// ErrTokenNotYetValid indicates the nbf claim is in the future beyond clock skew.
	ErrTokenNotYetValid = errors.New("JWT not yet valid")
	// ErrInvalidIssuer indicates an iss claim mismatch.
	ErrInvalidIssuer = errors.New("invalid JWT issuer")
	// ErrInvalidAudience indicates an aud claim mismatch.
	ErrInvalidAudience = errors.New("invalid JWT audience")
	// ErrMissingSubject indicates a missing or empty sub claim.
	ErrMissingSubject = errors.New("JWT missing required sub claim")
)

// Claims contains verified JWT claims extracted by Verifier.
type Claims struct {
	Sub string
	Iss string
	Aud []string
	Exp int64
}

// VerifierConfig configures local asymmetric JWT verification.
type VerifierConfig struct {
	KeySet           *KeySet
	ExpectedIssuer   string
	ExpectedAudience string
	ClockSkew        time.Duration
}

// Verifier verifies bearer JWTs locally using ES256 or RS256 against a JWKS.
type Verifier struct {
	keys             *KeySet
	expectedIssuer   string
	expectedAudience string
	clockSkew        time.Duration
}

// NewVerifier constructs a fail-closed JWT Verifier.
func NewVerifier(cfg VerifierConfig) (*Verifier, error) {
	if cfg.KeySet == nil {
		return nil, errors.New("auth KeySet is required")
	}
	if cfg.ClockSkew < 0 {
		return nil, errors.New("auth ClockSkew must be >= 0")
	}
	return &Verifier{
		keys:             cfg.KeySet,
		expectedIssuer:   cfg.ExpectedIssuer,
		expectedAudience: cfg.ExpectedAudience,
		clockSkew:        cfg.ClockSkew,
	}, nil
}

type jwtHeader struct {
	Alg string `json:"alg"`
	Kid string `json:"kid,omitempty"`
	Typ string `json:"typ,omitempty"`
}

type jwtClaims struct {
	Sub string          `json:"sub"`
	Iss string          `json:"iss"`
	Aud json.RawMessage `json:"aud"`
	Exp *float64        `json:"exp"`
	Nbf *float64        `json:"nbf"`
}

// Verify validates compact JWT signature and claims at timestamp now.
func (v *Verifier) Verify(token string, now time.Time) (Claims, error) {
	if v == nil || v.keys == nil {
		return Claims{}, errors.New("verifier is not initialized")
	}
	trimmed := strings.TrimSpace(token)
	if trimmed == "" {
		return Claims{}, fmt.Errorf("%w: empty token", ErrMalformedToken)
	}
	parts := strings.Split(trimmed, ".")
	if len(parts) != 3 || parts[0] == "" || parts[1] == "" || parts[2] == "" {
		return Claims{}, fmt.Errorf("%w: expected 3 compact JWS segments", ErrMalformedToken)
	}

	hdrBytes, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return Claims{}, fmt.Errorf("%w: invalid header encoding", ErrMalformedToken)
	}
	var hdr jwtHeader
	if err := json.Unmarshal(hdrBytes, &hdr); err != nil {
		return Claims{}, fmt.Errorf("%w: invalid header JSON", ErrMalformedToken)
	}

	switch hdr.Alg {
	case "ES256", "RS256":
	case "HS256":
		return Claims{}, fmt.Errorf("%w: HS256 is explicitly refused", ErrUnsupportedAlgorithm)
	default:
		return Claims{}, fmt.Errorf("%w: %q is not allowed (ES256/RS256 only)", ErrUnsupportedAlgorithm, hdr.Alg)
	}

	sigBytes, err := base64.RawURLEncoding.DecodeString(parts[2])
	if err != nil {
		return Claims{}, fmt.Errorf("%w: invalid signature encoding", ErrMalformedToken)
	}

	signingInput := parts[0] + "." + parts[1]
	digest := sha256.Sum256([]byte(signingInput))

	candidates := v.keys.matchingKeys(hdr.Alg, hdr.Kid)
	if len(candidates) == 0 {
		return Claims{}, fmt.Errorf("%w: no matching %s key for kid %q", ErrInvalidSignature, hdr.Alg, hdr.Kid)
	}

	verified := false
	for _, k := range candidates {
		switch hdr.Alg {
		case "ES256":
			if verifyES256(k.ec, digest[:], sigBytes) {
				verified = true
			}
		case "RS256":
			if rsa.VerifyPKCS1v15(k.rsa, crypto.SHA256, digest[:], sigBytes) == nil {
				verified = true
			}
		}
		if verified {
			break
		}
	}
	if !verified {
		return Claims{}, ErrInvalidSignature
	}

	payloadBytes, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return Claims{}, fmt.Errorf("%w: invalid payload encoding", ErrMalformedToken)
	}
	var rawClaims jwtClaims
	if err := json.Unmarshal(payloadBytes, &rawClaims); err != nil {
		return Claims{}, fmt.Errorf("%w: invalid claims JSON", ErrMalformedToken)
	}

	if strings.TrimSpace(rawClaims.Sub) == "" {
		return Claims{}, ErrMissingSubject
	}

	if v.expectedIssuer != "" && rawClaims.Iss != v.expectedIssuer {
		return Claims{}, fmt.Errorf("%w: got %q, expected %q", ErrInvalidIssuer, rawClaims.Iss, v.expectedIssuer)
	}

	audList, err := parseAudience(rawClaims.Aud)
	if err != nil {
		return Claims{}, fmt.Errorf("%w: %v", ErrInvalidAudience, err)
	}
	if v.expectedAudience != "" && !containsString(audList, v.expectedAudience) {
		return Claims{}, fmt.Errorf("%w: expected %q", ErrInvalidAudience, v.expectedAudience)
	}

	if rawClaims.Exp == nil {
		return Claims{}, fmt.Errorf("%w: missing exp claim", ErrTokenExpired)
	}
	expSec := int64(*rawClaims.Exp)
	if now.After(time.Unix(expSec, 0).Add(v.clockSkew)) {
		return Claims{}, ErrTokenExpired
	}
	if rawClaims.Nbf != nil {
		nbfSec := int64(*rawClaims.Nbf)
		if now.Add(v.clockSkew).Before(time.Unix(nbfSec, 0)) {
			return Claims{}, ErrTokenNotYetValid
		}
	}

	return Claims{
		Sub: rawClaims.Sub,
		Iss: rawClaims.Iss,
		Aud: audList,
		Exp: expSec,
	}, nil
}

func verifyES256(pub *ecdsa.PublicKey, digest []byte, sig []byte) bool {
	if pub == nil || len(sig) != 64 {
		return false
	}
	r := new(big.Int).SetBytes(sig[:32])
	s := new(big.Int).SetBytes(sig[32:])
	return ecdsa.Verify(pub, digest, r, s)
}

func parseAudience(raw json.RawMessage) ([]string, error) {
	if len(raw) == 0 || string(raw) == "null" {
		return nil, nil
	}
	var single string
	if err := json.Unmarshal(raw, &single); err == nil {
		return []string{single}, nil
	}
	var multi []string
	if err := json.Unmarshal(raw, &multi); err == nil {
		return multi, nil
	}
	return nil, errors.New("aud must be string or string array")
}

func containsString(list []string, target string) bool {
	for _, item := range list {
		if item == target {
			return true
		}
	}
	return false
}
