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

	"dev.kpssos.realtimegame/internal/checkpoint"
	"dev.kpssos.realtimegame/internal/journal"
)

// FinalizeClientConfig configures the Game Core finalize HTTP client and durable journal.
type FinalizeClientConfig struct {
	BaseURL       string
	CallerID      string
	Credential    string
	HTTPClient    *http.Client
	MaxAttempts   int
	Timeout       time.Duration
	BackoffFn     func(attempt int) time.Duration
	SleepFn       func(ctx context.Context, d time.Duration) error
	Journal       *journal.Journal
	NowMsFn       func() int64
	OnStateChange func(sessionID, state string, attempt int)
}

// FinalizeClient calls Game Core's internal finalize endpoint backed by an append-only journal.
type FinalizeClient struct {
	baseURL       string
	credential    string
	httpClient    *http.Client
	maxAttempts   int
	timeout       time.Duration
	backoffFn     func(attempt int) time.Duration
	sleepFn       func(ctx context.Context, d time.Duration) error
	journal       *journal.Journal
	nowMsFn       func() int64
	onStateChange func(sessionID, state string, attempt int)
}

// NewFinalizeClient creates a validated FinalizeClient backed by cfg.Journal (or an in-memory journal if nil).
func NewFinalizeClient(cfg FinalizeClientConfig) (*FinalizeClient, error) {
	baseURL := normalizeBaseURL(cfg.BaseURL)
	if baseURL == "" {
		return nil, errors.New("finalize client baseURL is required")
	}
	caller := cfg.CallerID
	if caller == "" {
		caller = CallerIDRealtimeGame
	}
	if caller != CallerIDRealtimeGame {
		return nil, fmt.Errorf("invalid caller id %q: only %q is permitted", caller, CallerIDRealtimeGame)
	}
	if cfg.Credential == "" {
		return nil, errors.New("finalize client service credential is required")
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
	j := cfg.Journal
	if j == nil {
		var err error
		j, err = journal.Open(journal.Config{})
		if err != nil {
			return nil, err
		}
	}
	nowMsFn := cfg.NowMsFn
	if nowMsFn == nil {
		nowMsFn = func() int64 { return time.Now().UnixMilli() }
	}
	return &FinalizeClient{
		baseURL:       baseURL,
		credential:    cfg.Credential,
		httpClient:    httpClient,
		maxAttempts:   maxAttempts,
		timeout:       timeout,
		backoffFn:     backoff,
		sleepFn:       sleepFn,
		journal:       j,
		nowMsFn:       nowMsFn,
		onStateChange: cfg.OnStateChange,
	}, nil
}

// Journal returns the underlying finalize journal.
func (c *FinalizeClient) Journal() *journal.Journal {
	return c.journal
}

func extractFinalizeFailure(raw []byte) *FinalizeFailure {
	var env errorEnvelope
	if err := json.Unmarshal(raw, &env); err == nil && env.Error != nil && len(env.Error.Failure) > 0 {
		var f FinalizeFailure
		if err := json.Unmarshal(env.Error.Failure, &f); err == nil && f.Code != "" {
			return &f
		}
	}
	var direct FinalizeFailure
	if err := json.Unmarshal(raw, &direct); err == nil && direct.Code != "" {
		return &direct
	}
	return nil
}

// Finalize serializes req ONCE, writes it to the durable journal, and sends it with retry on timeout/5xx.
// Never reports pending_confirmation as confirmed (§RT23).
func (c *FinalizeClient) Finalize(ctx context.Context, req FinalizeRequest) (FinalizeResult, error) {
	if req.SessionID == "" {
		return FinalizeResult{}, errors.New("finalize request sessionId is required")
	}
	if req.Source == "" {
		req.Source = CallerIDRealtimeGame
	}
	if req.FinalizationVersion <= 0 {
		req.FinalizationVersion = 1
	}
	if req.Evidence.Answers == nil {
		req.Evidence.Answers = []checkpoint.FinalizeEvidenceAnswer{}
	}
	bodyBytes, err := json.Marshal(req)
	if err != nil {
		return FinalizeResult{}, fmt.Errorf("marshal finalize request: %w", err)
	}
	return c.sendBody(ctx, req.SessionID, string(bodyBytes), c.maxAttempts)
}

// RetryPending retries an existing journal entry for sessionID using its stored byte-identical bodyText.
func (c *FinalizeClient) RetryPending(ctx context.Context, sessionID string, maxAttempts int) (FinalizeResult, error) {
	entry, ok := c.journal.Get(sessionID)
	if !ok {
		return FinalizeResult{}, fmt.Errorf("%w: %s", journal.ErrEntryNotFound, sessionID)
	}
	if maxAttempts <= 0 {
		maxAttempts = c.maxAttempts
	}
	return c.sendBody(ctx, sessionID, entry.BodyText, maxAttempts)
}

// RecoverAndFlush replays all pending journal entries after a process restart.
func (c *FinalizeClient) RecoverAndFlush(ctx context.Context) ([]FinalizeResult, error) {
	pending := c.journal.Pending()
	results := make([]FinalizeResult, 0, len(pending))
	for _, entry := range pending {
		res, err := c.sendBody(ctx, entry.SessionID, entry.BodyText, c.maxAttempts)
		if err != nil {
			return results, err
		}
		results = append(results, res)
	}
	return results, nil
}

func (c *FinalizeClient) notify(sessionID, state string, attempt int) {
	if c.onStateChange != nil {
		c.onStateChange(sessionID, state, attempt)
	}
}

func (c *FinalizeClient) sendBody(ctx context.Context, sessionID, bodyText string, maxAttempts int) (FinalizeResult, error) {
	entry, err := c.journal.EnqueueFinalize(sessionID, bodyText, c.nowMsFn())
	if err != nil {
		return FinalizeResult{}, err
	}
	c.notify(sessionID, entry.State, entry.Attempts)

	if entry.State == journal.StatusConfirmed {
		return FinalizeResult{
			OK:       true,
			State:    journal.StatusConfirmed,
			Terminal: true,
			Status:   entry.HTTPStatus,
			Attempts: entry.Attempts,
			BodyText: bodyText,
		}, nil
	}
	if entry.State == journal.StatusRejected {
		return FinalizeResult{
			OK:        false,
			State:     journal.StatusRejected,
			Terminal:  true,
			Status:    entry.HTTPStatus,
			Attempts:  entry.Attempts,
			BodyText:  bodyText,
			LastError: entry.LastError,
		}, nil
	}
	if entry.State == journal.StatusUnconfirmed {
		return FinalizeResult{
			OK:        false,
			State:     journal.StatusUnconfirmed,
			Terminal:  false,
			Attempts:  entry.Attempts,
			BodyText:  bodyText,
			LastError: entry.LastError,
		}, nil
	}

	url := c.baseURL + finalCommandPath(sessionID)
	bodyBytes := []byte(bodyText)
	sent := make([]string, 0, maxAttempts)
	lastErr := "unknown error"
	currentEntry := entry

	for attempt := 1; attempt <= maxAttempts; attempt++ {
		if ctxErr := ctx.Err(); ctxErr != nil {
			lastErr = ctxErr.Error()
			break
		}

		sent = append(sent, bodyText)
		attemptCtx, cancel := context.WithTimeout(ctx, c.timeout)
		httpReq, reqErr := http.NewRequestWithContext(attemptCtx, http.MethodPost, url, bytes.NewReader(bodyBytes))
		if reqErr != nil {
			cancel()
			return FinalizeResult{}, fmt.Errorf("build finalize request: %w", reqErr)
		}
		applyServiceAuthHeaders(httpReq, c.credential)

		resp, doErr := c.httpClient.Do(httpReq)
		if doErr != nil {
			cancel()
			lastErr = doErr.Error()
		} else {
			rawBytes, readErr := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
			_ = resp.Body.Close()
			cancel()

			if readErr != nil {
				lastErr = readErr.Error()
			} else if resp.StatusCode >= 200 && resp.StatusCode < 300 {
				var parsed FinalizeResponse
				if decErr := json.Unmarshal(rawBytes, &parsed); decErr != nil ||
					(parsed.Status != "COMMITTED" && parsed.Status != "ALREADY_COMMITTED") {
					lastErr = fmt.Sprintf("finalize returned %d with invalid response shape", resp.StatusCode)
				} else {
					if markErr := c.journal.MarkConfirmed(sessionID, resp.StatusCode, c.nowMsFn()); markErr != nil {
						return FinalizeResult{}, markErr
					}
					totalAttempts := currentEntry.Attempts + 1
					c.notify(sessionID, journal.StatusConfirmed, totalAttempts)
					return FinalizeResult{
						OK:            true,
						State:         journal.StatusConfirmed,
						Terminal:      true,
						Status:        resp.StatusCode,
						Response:      &parsed,
						RawBody:       string(rawBytes),
						Attempts:      totalAttempts,
						BodyText:      bodyText,
						BodyTextsSent: sent,
					}, nil
				}
			} else if resp.StatusCode >= 400 && resp.StatusCode < 500 {
				failure := extractFinalizeFailure(rawBytes)
				errMsg := fmt.Sprintf("HTTP %d", resp.StatusCode)
				if failure != nil && failure.Code != "" {
					errMsg = failure.Code + ": " + failure.Message
				}
				if markErr := c.journal.MarkRejected(sessionID, resp.StatusCode, errMsg, c.nowMsFn()); markErr != nil {
					return FinalizeResult{}, markErr
				}
				totalAttempts := currentEntry.Attempts + 1
				c.notify(sessionID, journal.StatusRejected, totalAttempts)
				return FinalizeResult{
					OK:            false,
					State:         journal.StatusRejected,
					Terminal:      true,
					Status:        resp.StatusCode,
					Failure:       failure,
					RawBody:       string(rawBytes),
					Attempts:      totalAttempts,
					BodyText:      bodyText,
					BodyTextsSent: sent,
					LastError:     errMsg,
				}, nil
			} else {
				lastErr = fmt.Sprintf("HTTP %d", resp.StatusCode)
			}
		}

		updated, recErr := c.journal.RecordAttemptFailure(sessionID, lastErr, c.nowMsFn())
		if recErr != nil {
			return FinalizeResult{}, recErr
		}
		currentEntry = updated
		c.notify(sessionID, currentEntry.State, currentEntry.Attempts)

		if currentEntry.State == journal.StatusUnconfirmed {
			return FinalizeResult{
				OK:            false,
				State:         journal.StatusUnconfirmed,
				Terminal:      false,
				Attempts:      currentEntry.Attempts,
				BodyText:      bodyText,
				BodyTextsSent: sent,
				LastError:     lastErr,
			}, nil
		}

		if attempt < maxAttempts {
			if sleepErr := c.sleepFn(ctx, c.backoffFn(attempt)); sleepErr != nil {
				lastErr = sleepErr.Error()
				break
			}
		}
	}

	return FinalizeResult{
		OK:            false,
		State:         currentEntry.State,
		Terminal:      false,
		Attempts:      currentEntry.Attempts,
		BodyText:      bodyText,
		BodyTextsSent: sent,
		LastError:     lastErr,
	}, nil
}
