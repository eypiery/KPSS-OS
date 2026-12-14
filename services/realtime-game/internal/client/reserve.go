package client

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"
)

// ReserveClientConfig configures the Game Core reserve HTTP client.
type ReserveClientConfig struct {
	BaseURL     string
	CallerID    string
	Credential  string
	HTTPClient  *http.Client
	MaxAttempts int
	Timeout     time.Duration
	BackoffFn   func(attempt int) time.Duration
	SleepFn     func(ctx context.Context, d time.Duration) error
}

// ReserveClient calls Game Core's idempotent realtime session reservation route.
type ReserveClient struct {
	baseURL     string
	credential  string
	httpClient  *http.Client
	maxAttempts int
	timeout     time.Duration
	backoffFn   func(attempt int) time.Duration
	sleepFn     func(ctx context.Context, d time.Duration) error
}

// NewReserveClient creates a validated ReserveClient enforcing CallerIDRealtimeGame.
func NewReserveClient(cfg ReserveClientConfig) (*ReserveClient, error) {
	baseURL := normalizeBaseURL(cfg.BaseURL)
	if baseURL == "" {
		return nil, errors.New("reserve client baseURL is required")
	}
	caller := cfg.CallerID
	if caller == "" {
		caller = CallerIDRealtimeGame
	}
	if caller != CallerIDRealtimeGame {
		return nil, fmt.Errorf("invalid caller id %q: only %q is permitted", caller, CallerIDRealtimeGame)
	}
	if cfg.Credential == "" {
		return nil, errors.New("reserve client service credential is required")
	}
	timeout := cfg.Timeout
	if timeout <= 0 {
		timeout = defaultTimeout
	}
	httpClient := cfg.HTTPClient
	if httpClient == nil {
		httpClient = &http.Client{Timeout: timeout}
	}
	maxAttempts := cfg.MaxAttempts
	if maxAttempts <= 0 {
		maxAttempts = defaultMaxAttempts
	}
	backoff := cfg.BackoffFn
	if backoff == nil {
		backoff = defaultBackoff
	}
	sleepFn := cfg.SleepFn
	if sleepFn == nil {
		sleepFn = sleepContext
	}
	return &ReserveClient{
		baseURL:     baseURL,
		credential:  cfg.Credential,
		httpClient:  httpClient,
		maxAttempts: maxAttempts,
		timeout:     timeout,
		backoffFn:   backoff,
		sleepFn:     sleepFn,
	}, nil
}

func extractReserveFailure(raw []byte) *ReserveFailure {
	var env errorEnvelope
	if err := json.Unmarshal(raw, &env); err == nil && env.Error != nil && len(env.Error.Failure) > 0 {
		var f ReserveFailure
		if err := json.Unmarshal(env.Error.Failure, &f); err == nil && f.Code != "" {
			return &f
		}
	}
	var direct ReserveFailure
	if err := json.Unmarshal(raw, &direct); err == nil && direct.Code != "" {
		return &direct
	}
	return nil
}

// Reserve sends a reserve request forwarding userBearerToken + service auth headers.
// Serializes the JSON body ONCE (preserving reserveRequestId) and retries only on timeout/transport/5xx.
func (c *ReserveClient) Reserve(ctx context.Context, userBearerToken string, reqBody ReserveRequest) (ReserveResult, error) {
	bodyBytes, err := json.Marshal(reqBody)
	if err != nil {
		return ReserveResult{}, fmt.Errorf("marshal reserve request: %w", err)
	}
	bodyText := string(bodyBytes)
	url := c.baseURL + ReserveCommandPath

	sent := make([]string, 0, c.maxAttempts)
	lastErr := "unknown error"

	for attempt := 1; attempt <= c.maxAttempts; attempt++ {
		if ctxErr := ctx.Err(); ctxErr != nil {
			lastErr = ctxErr.Error()
			break
		}

		sent = append(sent, bodyText)
		attemptCtx, cancel := context.WithTimeout(ctx, c.timeout)
		httpReq, err := http.NewRequestWithContext(attemptCtx, http.MethodPost, url, bytes.NewReader(bodyBytes))
		if err != nil {
			cancel()
			return ReserveResult{}, fmt.Errorf("build reserve request: %w", err)
		}
		applyServiceAuthHeaders(httpReq, c.credential)
		httpReq.Header.Set("Authorization", "Bearer "+userBearerToken)

		resp, err := c.httpClient.Do(httpReq)
		if err != nil {
			cancel()
			lastErr = err.Error()
		} else {
			rawBytes, readErr := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
			_ = resp.Body.Close()
			cancel()

			if readErr != nil {
				lastErr = readErr.Error()
			} else if resp.StatusCode >= 200 && resp.StatusCode < 300 {
				var parsed ReserveResponse
				if decErr := json.Unmarshal(rawBytes, &parsed); decErr != nil || parsed.SessionID == "" || len(parsed.Items) == 0 {
					lastErr = fmt.Sprintf("reserve returned %d with invalid projection shape", resp.StatusCode)
				} else {
					return ReserveResult{
						OK:            true,
						Terminal:      true,
						Status:        resp.StatusCode,
						Response:      &parsed,
						RawBody:       string(rawBytes),
						Attempts:      attempt,
						BodyText:      bodyText,
						BodyTextsSent: sent,
					}, nil
				}
			} else if resp.StatusCode >= 400 && resp.StatusCode < 500 {
				return ReserveResult{
					OK:            false,
					Terminal:      true,
					Status:        resp.StatusCode,
					Failure:       extractReserveFailure(rawBytes),
					RawBody:       string(rawBytes),
					Attempts:      attempt,
					BodyText:      bodyText,
					BodyTextsSent: sent,
					LastError:     fmt.Sprintf("HTTP %d", resp.StatusCode),
				}, nil
			} else {
				lastErr = fmt.Sprintf("HTTP %d", resp.StatusCode)
			}
		}

		if attempt < c.maxAttempts {
			if sleepErr := c.sleepFn(ctx, c.backoffFn(attempt)); sleepErr != nil {
				lastErr = sleepErr.Error()
				break
			}
		}
	}

	return ReserveResult{
		OK:            false,
		Terminal:      false,
		Attempts:      len(sent),
		BodyText:      bodyText,
		BodyTextsSent: sent,
		LastError:     lastErr,
	}, nil
}
