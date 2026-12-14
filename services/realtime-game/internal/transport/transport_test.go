package transport

import (
	"bufio"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync"
	"testing"
	"time"

	"dev.kpssos.realtimegame/internal/auth"
	"dev.kpssos.realtimegame/internal/drain"
	"dev.kpssos.realtimegame/internal/protocol"
	"dev.kpssos.realtimegame/internal/telemetry"
)

type fakeSessionPort struct {
	mu           sync.Mutex
	ownerBySess  map[string]string
	helloCount   int
	closedReason string
}

func (f *fakeSessionPort) Hello(_ context.Context, _ string, claims auth.Claims, _ string, _ protocol.RealtimeGameHelloMessage, sink OutboundSink) error {
	f.mu.Lock()
	f.helloCount++
	if f.ownerBySess == nil {
		f.ownerBySess = make(map[string]string)
	}
	sessID := "00000000-0000-4000-8000-0000000c1201"
	f.ownerBySess[sessID] = claims.Sub
	f.mu.Unlock()

	return sink.Send(protocol.RealtimeGameWelcomeMessage{
		Type:        protocol.TypeWelcome,
		SessionID:   sessID,
		ResumeToken: "rtok_0123456789abcdef0123456789abcdef",
		ExpiresAt:   "2030-01-01T00:00:00Z",
		ItemCount:   1,
	})
}

func (f *fakeSessionPort) Resume(_ context.Context, _ string, claims auth.Claims, _ string, msg protocol.RealtimeGameResumeMessage, sink OutboundSink) error {
	f.mu.Lock()
	owner := f.ownerBySess[msg.SessionID]
	f.mu.Unlock()

	if owner != "" && owner != claims.Sub {
		_ = sink.Send(protocol.RealtimeGameTerminatedMessage{
			Type:    protocol.TypeTerminated,
			Outcome: protocol.RealtimeGameTerminationOutcomeIdentityMismatch,
		})
		return sink.Close("identity-mismatch")
	}
	return sink.Send(protocol.RealtimeGameWelcomeMessage{
		Type:        protocol.TypeWelcome,
		SessionID:   msg.SessionID,
		ResumeToken: msg.ResumeToken,
		ExpiresAt:   "2030-01-01T00:00:00Z",
		ItemCount:   1,
	})
}

func (f *fakeSessionPort) HandleMessage(_ context.Context, _ string, msg any, sink OutboundSink) error {
	if _, ok := msg.(protocol.RealtimeGameLeaveMessage); ok {
		_ = sink.Send(protocol.RealtimeGameTerminatedMessage{
			Type:    protocol.TypeTerminated,
			Outcome: protocol.RealtimeGameTerminationOutcomeFinished,
		})
		return sink.Close("leave")
	}
	return nil
}

func (f *fakeSessionPort) Close(_ context.Context, _ string, reason string) error {
	f.mu.Lock()
	f.closedReason = reason
	f.mu.Unlock()
	return nil
}

// Minimal RFC 6455 test client for dialing httptest.Server without external dependencies.
type testWSClient struct {
	conn net.Conn
	br   *bufio.Reader
}

func dialTestWS(t *testing.T, httpURL string) (*testWSClient, int, error) {
	t.Helper()
	u, err := url.Parse(httpURL)
	if err != nil {
		t.Fatalf("parse url: %v", err)
	}
	conn, err := net.DialTimeout("tcp", u.Host, 2*time.Second)
	if err != nil {
		return nil, 0, err
	}

	reqPath := u.RequestURI()
	req := "GET " + reqPath + " HTTP/1.1\r\n" +
		"Host: " + u.Host + "\r\n" +
		"Upgrade: websocket\r\n" +
		"Connection: Upgrade\r\n" +
		"Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n" +
		"Sec-WebSocket-Version: 13\r\n\r\n"

	if _, err := io.WriteString(conn, req); err != nil {
		_ = conn.Close()
		return nil, 0, err
	}

	br := bufio.NewReader(conn)
	resp, err := http.ReadResponse(br, &http.Request{Method: http.MethodGet})
	if err != nil {
		_ = conn.Close()
		return nil, 0, err
	}
	if resp.StatusCode != http.StatusSwitchingProtocols {
		_ = resp.Body.Close()
		_ = conn.Close()
		return nil, resp.StatusCode, nil
	}
	return &testWSClient{conn: conn, br: br}, resp.StatusCode, nil
}

func (c *testWSClient) writeMaskedText(t *testing.T, payload []byte) error {
	t.Helper()
	n := len(payload)
	var hdr [14]byte
	hdr[0] = 0x81 // FIN + text
	hdrLen := 2
	switch {
	case n <= 125:
		hdr[1] = 0x80 | byte(n)
	case n <= 65535:
		hdr[1] = 0x80 | 126
		binary.BigEndian.PutUint16(hdr[2:4], uint16(n))
		hdrLen = 4
	default:
		hdr[1] = 0x80 | 127
		binary.BigEndian.PutUint64(hdr[2:10], uint64(n))
		hdrLen = 10
	}
	mask := [4]byte{0x12, 0x34, 0x56, 0x78}
	copy(hdr[hdrLen:hdrLen+4], mask[:])
	hdrLen += 4

	masked := make([]byte, n)
	for i := range payload {
		masked[i] = payload[i] ^ mask[i%4]
	}
	if _, err := c.conn.Write(hdr[:hdrLen]); err != nil {
		return err
	}
	_, err := c.conn.Write(masked)
	return err
}

func (c *testWSClient) readServerJSON(t *testing.T) (map[string]any, error) {
	t.Helper()
	_ = c.conn.SetReadDeadline(time.Now().Add(2 * time.Second))
	for {
		var hdr [2]byte
		if _, err := io.ReadFull(c.br, hdr[:]); err != nil {
			return nil, err
		}
		opcode := hdr[0] & 0x0F
		l7 := uint64(hdr[1] & 0x7F)
		var plen uint64
		switch l7 {
		case 126:
			var ext [2]byte
			if _, err := io.ReadFull(c.br, ext[:]); err != nil {
				return nil, err
			}
			plen = uint64(binary.BigEndian.Uint16(ext[:]))
		case 127:
			var ext [8]byte
			if _, err := io.ReadFull(c.br, ext[:]); err != nil {
				return nil, err
			}
			plen = binary.BigEndian.Uint64(ext[:])
		default:
			plen = l7
		}
		body := make([]byte, int(plen))
		if plen > 0 {
			if _, err := io.ReadFull(c.br, body); err != nil {
				return nil, err
			}
		}
		if opcode == 0x8 {
			return nil, io.EOF
		}
		if opcode == 0x9 || opcode == 0xA {
			continue
		}
		var out map[string]any
		if err := json.Unmarshal(body, &out); err != nil {
			return nil, err
		}
		return out, nil
	}
}

func (c *testWSClient) close() {
	_ = c.conn.Close()
}

type testJWTEnv struct {
	priv     *ecdsa.PrivateKey
	verifier *auth.Verifier
	now      time.Time
}

func newTestJWTEnv(t *testing.T) testJWTEnv {
	t.Helper()
	priv, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatalf("gen ec key: %v", err)
	}
	xb := make([]byte, 32)
	yb := make([]byte, 32)
	priv.X.FillBytes(xb)
	priv.Y.FillBytes(yb)
	jwksJSON, _ := json.Marshal(map[string]any{
		"keys": []map[string]any{{
			"kty": "EC", "crv": "P-256", "alg": "ES256", "kid": "k1",
			"x": base64.RawURLEncoding.EncodeToString(xb),
			"y": base64.RawURLEncoding.EncodeToString(yb),
		}},
	})
	ks, err := auth.LoadJWKSFromBytes(jwksJSON)
	if err != nil {
		t.Fatalf("LoadJWKSFromBytes: %v", err)
	}
	now := time.Unix(1700000000, 0)
	v, err := auth.NewVerifier(auth.VerifierConfig{
		KeySet:           ks,
		ExpectedIssuer:   "https://auth.test",
		ExpectedAudience: "authenticated",
		ClockSkew:        5 * time.Second,
	})
	if err != nil {
		t.Fatalf("NewVerifier: %v", err)
	}
	return testJWTEnv{priv: priv, verifier: v, now: now}
}

func (e testJWTEnv) mint(t *testing.T, sub string) string {
	t.Helper()
	hb, _ := json.Marshal(map[string]any{"alg": "ES256", "kid": "k1"})
	cb, _ := json.Marshal(map[string]any{
		"sub": sub,
		"iss": "https://auth.test",
		"aud": "authenticated",
		"exp": e.now.Add(10 * time.Minute).Unix(),
	})
	in := base64.RawURLEncoding.EncodeToString(hb) + "." + base64.RawURLEncoding.EncodeToString(cb)
	digest := sha256.Sum256([]byte(in))
	r, s, err := ecdsa.Sign(rand.Reader, e.priv, digest[:])
	if err != nil {
		t.Fatalf("sign: %v", err)
	}
	sig := make([]byte, 64)
	r.FillBytes(sig[:32])
	s.FillBytes(sig[32:])
	return in + "." + base64.RawURLEncoding.EncodeToString(sig)
}

func newTestServer(t *testing.T, deadline time.Duration) (*httptest.Server, *fakeSessionPort, testJWTEnv) {
	t.Helper()
	jwtEnv := newTestJWTEnv(t)
	sess := &fakeSessionPort{}
	ctrl := drain.NewController(nil)
	rec := telemetry.NewRecorder("node-test", telemetry.NewInMemoryExporter(), nil)
	h, err := NewHandler(ServerConfig{
		Verifier:          jwtEnv.verifier,
		Session:           sess,
		Drain:             ctrl,
		Telemetry:         rec,
		HandshakeDeadline: deadline,
		MaxMessageBytes:   protocol.MaxMessageBytes,
		Now:               func() time.Time { return jwtEnv.now },
	})
	if err != nil {
		t.Fatalf("NewHandler: %v", err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return srv, sess, jwtEnv
}

func TestTransportRefusesQueryStringToken(t *testing.T) {
	srv, _, _ := newTestServer(t, 2*time.Second)
	for _, q := range []string{"?token=abc", "?access_token=abc", "?bearer=abc", "?jwt=abc"} {
		_, status, err := dialTestWS(t, srv.URL+"/ws"+q)
		if err != nil {
			t.Fatalf("dial %s: %v", q, err)
		}
		if status != http.StatusBadRequest {
			t.Fatalf("expected 400 Bad Request for query %s, got %d", q, status)
		}
	}
}

func TestTransportHandshakeDeadlineTerminatesWithProtocolError(t *testing.T) {
	srv, _, _ := newTestServer(t, 40*time.Millisecond)
	client, status, err := dialTestWS(t, srv.URL+"/ws")
	if err != nil || status != http.StatusSwitchingProtocols {
		t.Fatalf("expected 101 upgrade, got status=%d err=%v", status, err)
	}
	defer client.close()

	msg, err := client.readServerJSON(t)
	if err != nil {
		t.Fatalf("expected terminated frame on handshake timeout, got err=%v", err)
	}
	if msg["type"] != "terminated" || msg["outcome"] != "protocol-error" {
		t.Fatalf("expected terminated{protocol-error}, got %v", msg)
	}
}

func TestTransportUnknownTypeSendsErrorAndTerminatedProtocolError(t *testing.T) {
	srv, _, _ := newTestServer(t, 2*time.Second)
	client, status, err := dialTestWS(t, srv.URL+"/ws")
	if err != nil || status != http.StatusSwitchingProtocols {
		t.Fatalf("upgrade failed: status=%d err=%v", status, err)
	}
	defer client.close()

	if err := client.writeMaskedText(t, []byte(`{"type":"mystery-packet"}`)); err != nil {
		t.Fatalf("write: %v", err)
	}

	errMsg, err := client.readServerJSON(t)
	if err != nil {
		t.Fatalf("read error frame: %v", err)
	}
	if errMsg["type"] != "error" || errMsg["code"] != "UNKNOWN_MESSAGE_TYPE" {
		t.Fatalf("expected error UNKNOWN_MESSAGE_TYPE, got %v", errMsg)
	}

	termMsg, err := client.readServerJSON(t)
	if err != nil {
		t.Fatalf("read terminated frame: %v", err)
	}
	if termMsg["type"] != "terminated" || termMsg["outcome"] != "protocol-error" {
		t.Fatalf("expected terminated{protocol-error}, got %v", termMsg)
	}
}

func TestTransportRefusesOversizedFrame(t *testing.T) {
	srv, _, _ := newTestServer(t, 2*time.Second)
	client, status, err := dialTestWS(t, srv.URL+"/ws")
	if err != nil || status != http.StatusSwitchingProtocols {
		t.Fatalf("upgrade failed: status=%d err=%v", status, err)
	}
	defer client.close()

	oversized := make([]byte, protocol.MaxMessageBytes+1)
	for i := range oversized {
		oversized[i] = 'x'
	}
	if err := client.writeMaskedText(t, oversized); err != nil {
		t.Fatalf("write oversized: %v", err)
	}

	errMsg, err := client.readServerJSON(t)
	if err != nil {
		t.Fatalf("expected error frame on oversized frame, got %v", err)
	}
	if errMsg["type"] != "error" || errMsg["code"] != "MESSAGE_TOO_LARGE" {
		t.Fatalf("expected MESSAGE_TOO_LARGE error, got %v", errMsg)
	}

	termMsg, err := client.readServerJSON(t)
	if err != nil {
		t.Fatalf("expected terminated frame on oversized frame, got %v", err)
	}
	if termMsg["type"] != "terminated" || termMsg["outcome"] != "protocol-error" {
		t.Fatalf("expected terminated{protocol-error}, got %v", termMsg)
	}
}

func TestTransportHelloAndResumeIdentityMismatch(t *testing.T) {
	srv, _, jwtEnv := newTestServer(t, 2*time.Second)

	// 1. User A starts session via hello.
	c1, status, err := dialTestWS(t, srv.URL+"/ws")
	if err != nil || status != http.StatusSwitchingProtocols {
		t.Fatalf("upgrade c1 failed: status=%d err=%v", status, err)
	}
	defer c1.close()

	tokA := jwtEnv.mint(t, "00000000-0000-4000-8000-000000001201")
	helloPayload, _ := json.Marshal(map[string]any{
		"type":  "hello",
		"token": tokA,
		"start": map[string]any{
			"mode":  "hizli-tur",
			"scope": map[string]any{"mode": "karisik"},
		},
	})
	if err := c1.writeMaskedText(t, helloPayload); err != nil {
		t.Fatalf("write hello: %v", err)
	}
	welcome, err := c1.readServerJSON(t)
	if err != nil {
		t.Fatalf("read welcome: %v", err)
	}
	if welcome["type"] != "welcome" {
		t.Fatalf("expected welcome, got %v", welcome)
	}
	sessID := welcome["sessionId"].(string)
	resumeTok := welcome["resumeToken"].(string)

	// 2. User B attempts resume on User A's session -> terminated{identity-mismatch}.
	c2, status, err := dialTestWS(t, srv.URL+"/ws")
	if err != nil || status != http.StatusSwitchingProtocols {
		t.Fatalf("upgrade c2 failed: status=%d err=%v", status, err)
	}
	defer c2.close()

	tokB := jwtEnv.mint(t, "00000000-0000-4000-8000-000000009999")
	resumePayload, _ := json.Marshal(map[string]any{
		"type":        "resume",
		"token":       tokB,
		"sessionId":   sessID,
		"resumeToken": resumeTok,
	})
	if err := c2.writeMaskedText(t, resumePayload); err != nil {
		t.Fatalf("write resume: %v", err)
	}
	termMsg, err := c2.readServerJSON(t)
	if err != nil {
		t.Fatalf("read resume mismatch terminated: %v", err)
	}
	if termMsg["type"] != "terminated" || termMsg["outcome"] != "identity-mismatch" {
		t.Fatalf("expected terminated{identity-mismatch}, got %v", termMsg)
	}
}

func TestTransportPingBeforeHandshakeReturnsPong(t *testing.T) {
	srv, _, _ := newTestServer(t, 2*time.Second)
	client, status, err := dialTestWS(t, srv.URL+"/ws")
	if err != nil || status != http.StatusSwitchingProtocols {
		t.Fatalf("upgrade failed: status=%d err=%v", status, err)
	}
	defer client.close()

	if err := client.writeMaskedText(t, []byte(`{"type":"ping"}`)); err != nil {
		t.Fatalf("write ping: %v", err)
	}
	pong, err := client.readServerJSON(t)
	if err != nil {
		t.Fatalf("read pong: %v", err)
	}
	if pong["type"] != "pong" {
		t.Fatalf("expected pong, got %v", pong)
	}
}
