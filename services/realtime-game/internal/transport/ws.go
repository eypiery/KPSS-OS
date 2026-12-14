package transport

import (
	"bufio"
	"crypto/sha1"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const webSocketGUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

var (
	// ErrQueryTokenForbidden indicates the WebSocket URL carried a bearer/token query parameter (§RT14).
	ErrQueryTokenForbidden = errors.New("token in WebSocket URL query string is forbidden")
	// ErrFrameTooLarge indicates an incoming WebSocket frame or message exceeded MaxMessageBytes.
	ErrFrameTooLarge = errors.New("WebSocket frame exceeds max message size")
	// ErrClientClosed indicates the remote peer sent a WebSocket Close frame or EOF.
	ErrClientClosed = errors.New("WebSocket closed by peer")
	// ErrUnsupportedOpcode indicates a non-text data frame (e.g. binary).
	ErrUnsupportedOpcode = errors.New("unsupported WebSocket frame opcode")
	// ErrInvalidUTF8 indicates a text frame containing invalid UTF-8 bytes.
	ErrInvalidUTF8 = errors.New("invalid UTF-8 in WebSocket text frame")
	// ErrProtocolFrame indicates a malformed RFC 6455 client frame (e.g. unmasked or non-zero RSV).
	ErrProtocolFrame = errors.New("invalid RFC 6455 frame")
)

var forbiddenQueryParams = map[string]struct{}{
	"token":         {},
	"access_token":  {},
	"auth":          {},
	"authorization": {},
	"bearer":        {},
	"jwt":           {},
	"session_token": {},
	"id_token":      {},
}

// HasForbiddenQueryToken reports whether u carries credentials in userinfo or a token-like query param.
func HasForbiddenQueryToken(u *url.URL) (string, bool) {
	if u == nil {
		return "", false
	}
	if u.User != nil {
		return "userinfo", true
	}
	for k := range u.Query() {
		if _, bad := forbiddenQueryParams[strings.ToLower(k)]; bad {
			return k, true
		}
	}
	return "", false
}

// WSConn is a stdlib-only RFC 6455 WebSocket connection.
type WSConn struct {
	conn      net.Conn
	br        *bufio.Reader
	writeMu   sync.Mutex
	closeOnce sync.Once
	closed    bool
}

// Upgrade validates the HTTP upgrade request (refusing query-string tokens) and completes the RFC 6455 handshake.
func Upgrade(w http.ResponseWriter, r *http.Request) (*WSConn, error) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return nil, errors.New("upgrade requires GET")
	}

	if badParam, bad := HasForbiddenQueryToken(r.URL); bad {
		http.Error(w, fmt.Sprintf("forbidden token in WebSocket URL (%s)", badParam), http.StatusBadRequest)
		return nil, fmt.Errorf("%w: %s", ErrQueryTokenForbidden, badParam)
	}

	if !headerContainsToken(r.Header.Get("Connection"), "upgrade") ||
		!strings.EqualFold(strings.TrimSpace(r.Header.Get("Upgrade")), "websocket") {
		http.Error(w, "missing WebSocket upgrade headers", http.StatusUpgradeRequired)
		return nil, errors.New("missing upgrade headers")
	}

	if strings.TrimSpace(r.Header.Get("Sec-WebSocket-Version")) != "13" {
		w.Header().Set("Sec-WebSocket-Version", "13")
		http.Error(w, "unsupported Sec-WebSocket-Version", http.StatusUpgradeRequired)
		return nil, errors.New("unsupported Sec-WebSocket-Version")
	}

	wsKey := strings.TrimSpace(r.Header.Get("Sec-WebSocket-Key"))
	if wsKey == "" {
		http.Error(w, "missing Sec-WebSocket-Key", http.StatusBadRequest)
		return nil, errors.New("missing Sec-WebSocket-Key")
	}

	rc := http.NewResponseController(w)
	conn, rw, err := rc.Hijack()
	if err != nil {
		http.Error(w, "websocket hijack unsupported", http.StatusInternalServerError)
		return nil, fmt.Errorf("hijack connection: %w", err)
	}

	accept := computeAcceptKey(wsKey)
	resp := "HTTP/1.1 101 Switching Protocols\r\n" +
		"Upgrade: websocket\r\n" +
		"Connection: Upgrade\r\n" +
		"Sec-WebSocket-Accept: " + accept + "\r\n\r\n"

	if _, err := rw.WriteString(resp); err != nil {
		_ = conn.Close()
		return nil, fmt.Errorf("write 101 response: %w", err)
	}
	if err := rw.Flush(); err != nil {
		_ = conn.Close()
		return nil, fmt.Errorf("flush 101 response: %w", err)
	}

	return &WSConn{
		conn: conn,
		br:   rw.Reader,
	}, nil
}

// ReadTextMessage reads a complete UTF-8 text message, enforcing maxBytes on every frame and fragment.
func (c *WSConn) ReadTextMessage(maxBytes int) ([]byte, error) {
	var assembled []byte
	inContinuation := false

	for {
		fin, opcode, payload, err := c.readFrame(maxBytes - len(assembled))
		if err != nil {
			return nil, err
		}

		switch opcode {
		case 0x8: // Close
			_ = c.WriteClose(1000, "normal")
			return nil, ErrClientClosed
		case 0x9: // Ping
			if err := c.writeControl(0xA, payload); err != nil {
				return nil, err
			}
			continue
		case 0xA: // Pong
			continue
		case 0x1: // Text
			if inContinuation {
				return nil, fmt.Errorf("%w: unexpected text frame during continuation", ErrProtocolFrame)
			}
			assembled = append(assembled, payload...)
			if fin {
				if !utf8.Valid(assembled) {
					return nil, ErrInvalidUTF8
				}
				return assembled, nil
			}
			inContinuation = true
		case 0x0: // Continuation
			if !inContinuation {
				return nil, fmt.Errorf("%w: unexpected continuation frame", ErrProtocolFrame)
			}
			assembled = append(assembled, payload...)
			if fin {
				if !utf8.Valid(assembled) {
					return nil, ErrInvalidUTF8
				}
				return assembled, nil
			}
		default:
			return nil, fmt.Errorf("%w: opcode 0x%x", ErrUnsupportedOpcode, opcode)
		}
	}
}

func (c *WSConn) readFrame(remainingMax int) (fin bool, opcode byte, payload []byte, err error) {
	var hdr [2]byte
	if _, err := io.ReadFull(c.br, hdr[:]); err != nil {
		if errors.Is(err, io.EOF) {
			return false, 0, nil, ErrClientClosed
		}
		return false, 0, nil, err
	}

	fin = (hdr[0] & 0x80) != 0
	rsv := hdr[0] & 0x70
	opcode = hdr[0] & 0x0F
	if rsv != 0 {
		return false, 0, nil, fmt.Errorf("%w: non-zero RSV bits", ErrProtocolFrame)
	}

	masked := (hdr[1] & 0x80) != 0
	if !masked {
		return false, 0, nil, fmt.Errorf("%w: client frame must be masked", ErrProtocolFrame)
	}

	isControl := opcode >= 0x8
	if isControl && !fin {
		return false, 0, nil, fmt.Errorf("%w: fragmented control frame", ErrProtocolFrame)
	}

	length7 := uint64(hdr[1] & 0x7F)
	var payloadLen uint64
	switch length7 {
	case 126:
		var ext [2]byte
		if _, err := io.ReadFull(c.br, ext[:]); err != nil {
			return false, 0, nil, err
		}
		payloadLen = uint64(binary.BigEndian.Uint16(ext[:]))
	case 127:
		var ext [8]byte
		if _, err := io.ReadFull(c.br, ext[:]); err != nil {
			return false, 0, nil, err
		}
		payloadLen = binary.BigEndian.Uint64(ext[:])
		if payloadLen&(1<<63) != 0 {
			return false, 0, nil, fmt.Errorf("%w: invalid 64-bit length", ErrProtocolFrame)
		}
	default:
		payloadLen = length7
	}

	if isControl && payloadLen > 125 {
		return false, 0, nil, fmt.Errorf("%w: control frame > 125 bytes", ErrProtocolFrame)
	}
	if !isControl && (remainingMax < 0 || payloadLen > uint64(remainingMax)) {
		return false, 0, nil, fmt.Errorf("%w: frame payload %d exceeds remaining allowance %d", ErrFrameTooLarge, payloadLen, remainingMax)
	}

	var maskKey [4]byte
	if _, err := io.ReadFull(c.br, maskKey[:]); err != nil {
		return false, 0, nil, err
	}

	payload = make([]byte, int(payloadLen))
	if payloadLen > 0 {
		if _, err := io.ReadFull(c.br, payload); err != nil {
			return false, 0, nil, err
		}
		for i := range payload {
			payload[i] ^= maskKey[i%4]
		}
	}
	return fin, opcode, payload, nil
}

// WriteText sends an unmasked FIN text frame.
func (c *WSConn) WriteText(payload []byte) error {
	return c.writeFrame(0x1, payload)
}

// WriteClose sends an RFC 6455 close frame with status code and reason.
func (c *WSConn) WriteClose(code uint16, reason string) error {
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	if c.closed {
		return nil
	}
	c.closed = true

	maxReason := 123
	if len(reason) > maxReason {
		reason = reason[:maxReason]
	}
	buf := make([]byte, 2+len(reason))
	binary.BigEndian.PutUint16(buf[:2], code)
	copy(buf[2:], reason)
	return c.writeFrameLocked(0x8, buf)
}

// Close closes the underlying network connection (idempotent).
func (c *WSConn) Close() error {
	var err error
	c.closeOnce.Do(func() {
		c.writeMu.Lock()
		c.closed = true
		c.writeMu.Unlock()
		err = c.conn.Close()
	})
	return err
}

// CloseGraceful half-closes the write side and briefly drains bounded unread bytes
// so peers receive queued error/terminated frames cleanly without TCP RST on Windows.
func (c *WSConn) CloseGraceful() error {
	if tc, ok := c.conn.(*net.TCPConn); ok {
		_ = tc.CloseWrite()
	}
	_ = c.conn.SetReadDeadline(time.Now().Add(25 * time.Millisecond))
	_, _ = io.CopyN(io.Discard, c.br, 64*1024)
	return c.Close()
}

func (c *WSConn) writeControl(opcode byte, payload []byte) error {
	if len(payload) > 125 {
		payload = payload[:125]
	}
	return c.writeFrame(opcode, payload)
}

func (c *WSConn) writeFrame(opcode byte, payload []byte) error {
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	if c.closed {
		return net.ErrClosed
	}
	return c.writeFrameLocked(opcode, payload)
}

func (c *WSConn) writeFrameLocked(opcode byte, payload []byte) error {
	n := len(payload)
	var header [10]byte
	header[0] = 0x80 | (opcode & 0x0F)

	hdrLen := 2
	switch {
	case n <= 125:
		header[1] = byte(n)
	case n <= 65535:
		header[1] = 126
		binary.BigEndian.PutUint16(header[2:4], uint16(n))
		hdrLen = 4
	default:
		header[1] = 127
		binary.BigEndian.PutUint64(header[2:10], uint64(n))
		hdrLen = 10
	}

	if _, err := c.conn.Write(header[:hdrLen]); err != nil {
		return err
	}
	if n > 0 {
		if _, err := c.conn.Write(payload); err != nil {
			return err
		}
	}
	return nil
}

func computeAcceptKey(clientKey string) string {
	h := sha1.New()
	_, _ = io.WriteString(h, clientKey+webSocketGUID)
	return base64.StdEncoding.EncodeToString(h.Sum(nil))
}

func headerContainsToken(headerVal, token string) bool {
	for _, part := range strings.Split(headerVal, ",") {
		if strings.EqualFold(strings.TrimSpace(part), token) {
			return true
		}
	}
	return false
}
