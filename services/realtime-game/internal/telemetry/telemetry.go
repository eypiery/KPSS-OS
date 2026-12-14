package telemetry

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"log/slog"
	"sync"
	"time"
)

// Span names for W12-GA1 / §O22 realtime-game operations.
const (
	SpanHandshake = "realtime_game.handshake"
	SpanReserve   = "realtime_game.reserve"
	SpanResume    = "realtime_game.resume"
	SpanAnswer    = "realtime_game.answer"
	SpanFinalize  = "realtime_game.finalize"
	SpanDrain     = "realtime_game.drain"
)

// §O22 metric names (PLATFORM_ARCHITECTURE.md §O22).
const (
	MetricActiveSessions            = "realtime_game.sessions.active"
	MetricSessionsPerNode           = "realtime_game.sessions.per_node"
	MetricPlacementFailures         = "realtime_game.placement.failures"
	MetricLeaseOwnershipErrors      = "realtime_game.lease.ownership_errors"
	MetricLeaseExpiries             = "realtime_game.lease.expiries"
	MetricCheckpointAgeMs           = "realtime_game.checkpoint.age_ms"
	MetricCheckpointFailures        = "realtime_game.checkpoint.failures"
	MetricRebindCount               = "realtime_game.rebind.count"
	MetricReconstructionCount       = "realtime_game.reconstruction.count"
	MetricSafeTerminationCount      = "realtime_game.session.safe_terminations"
	MetricSessionCompletionCount    = "realtime_game.session.completions"
	MetricFinalizeAttempts          = "realtime_game.finalize.attempts"
	MetricFinalizeRetries           = "realtime_game.finalize.retries"
	MetricFinalizeDuplicateAttempts = "realtime_game.finalize.duplicate_attempts"
	MetricFinalizeIdempotentDedupes = "realtime_game.finalize.idempotent_dedupes"
	MetricFinalizeLatencyMs         = "realtime_game.finalize.latency_ms"
	MetricOverloadedRejections      = "realtime_game.overloaded.rejections"
)

// SpanRecord represents a finished OTel-shaped span captured in memory or logged.
type SpanRecord struct {
	Name       string
	TraceID    string
	SpanID     string
	StartTime  time.Time
	EndTime    time.Time
	Status     string
	Error      string
	Attributes map[string]any
}

// MetricRecord represents a recorded OTel-shaped metric observation.
type MetricRecord struct {
	Name       string
	Kind       string
	Value      float64
	Attributes map[string]string
	Timestamp  time.Time
}

// InMemoryExporter collects spans and metrics for deterministic unit tests.
type InMemoryExporter struct {
	mu      sync.RWMutex
	spans   []SpanRecord
	metrics []MetricRecord
}

// NewInMemoryExporter constructs an empty InMemoryExporter.
func NewInMemoryExporter() *InMemoryExporter {
	return &InMemoryExporter{}
}

func (e *InMemoryExporter) ExportSpan(rec SpanRecord) {
	if e == nil {
		return
	}
	e.mu.Lock()
	defer e.mu.Unlock()
	e.spans = append(e.spans, rec)
}

func (e *InMemoryExporter) ExportMetric(rec MetricRecord) {
	if e == nil {
		return
	}
	e.mu.Lock()
	defer e.mu.Unlock()
	e.metrics = append(e.metrics, rec)
}

// Spans returns a snapshot of recorded spans.
func (e *InMemoryExporter) Spans() []SpanRecord {
	e.mu.RLock()
	defer e.mu.RUnlock()
	out := make([]SpanRecord, len(e.spans))
	copy(out, e.spans)
	return out
}

// HasSpan reports whether at least one span with the given name was exported.
func (e *InMemoryExporter) HasSpan(name string) bool {
	e.mu.RLock()
	defer e.mu.RUnlock()
	for _, s := range e.spans {
		if s.Name == name {
			return true
		}
	}
	return false
}

// Metrics returns a snapshot of recorded metrics.
func (e *InMemoryExporter) Metrics() []MetricRecord {
	e.mu.RLock()
	defer e.mu.RUnlock()
	out := make([]MetricRecord, len(e.metrics))
	copy(out, e.metrics)
	return out
}

// MetricSum returns the sum of all recorded values for name.
func (e *InMemoryExporter) MetricSum(name string) float64 {
	e.mu.RLock()
	defer e.mu.RUnlock()
	var sum float64
	for _, m := range e.metrics {
		if m.Name == name {
			sum += m.Value
		}
	}
	return sum
}

// Reset clears all recorded spans and metrics.
func (e *InMemoryExporter) Reset() {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.spans = nil
	e.metrics = nil
}

type traceContextKey struct{}

// Recorder emits OTel-shaped spans and §O22 metrics to an InMemoryExporter and/or slog.Logger.
type Recorder struct {
	nodeID   string
	exporter *InMemoryExporter
	logger   *slog.Logger
}

// NewRecorder creates a Recorder (exporter and logger may each be nil).
func NewRecorder(nodeID string, exporter *InMemoryExporter, logger *slog.Logger) *Recorder {
	return &Recorder{
		nodeID:   nodeID,
		exporter: exporter,
		logger:   logger,
	}
}

// Span is an active span handle completed via End().
type Span struct {
	mu       sync.Mutex
	recorder *Recorder
	rec      SpanRecord
	ended    bool
}

// StartSpan starts a new span, propagating trace ID from ctx if present.
func (r *Recorder) StartSpan(ctx context.Context, name string, attrs map[string]any) (context.Context, *Span) {
	traceID, _ := ctx.Value(traceContextKey{}).(string)
	if traceID == "" {
		traceID = randomHex(16)
	}
	copiedAttrs := make(map[string]any, len(attrs)+1)
	for k, v := range attrs {
		copiedAttrs[k] = v
	}
	if r != nil && r.nodeID != "" {
		copiedAttrs["service.instance.id"] = r.nodeID
	}
	sp := &Span{
		recorder: r,
		rec: SpanRecord{
			Name:       name,
			TraceID:    traceID,
			SpanID:     randomHex(8),
			StartTime:  time.Now().UTC(),
			Status:     "OK",
			Attributes: copiedAttrs,
		},
	}
	return context.WithValue(ctx, traceContextKey{}, traceID), sp
}

// SetAttribute attaches an attribute to the active span.
func (s *Span) SetAttribute(key string, value any) {
	if s == nil {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.ended {
		return
	}
	s.rec.Attributes[key] = value
}

// RecordError marks the span as ERROR with the given error message.
func (s *Span) RecordError(err error) {
	if s == nil || err == nil {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.ended {
		return
	}
	s.rec.Status = "ERROR"
	s.rec.Error = err.Error()
}

// End finalizes and exports the span (idempotent).
func (s *Span) End() {
	if s == nil {
		return
	}
	s.mu.Lock()
	if s.ended {
		s.mu.Unlock()
		return
	}
	s.ended = true
	s.rec.EndTime = time.Now().UTC()
	rec := s.rec
	r := s.recorder
	s.mu.Unlock()

	if r == nil {
		return
	}
	if r.exporter != nil {
		r.exporter.ExportSpan(rec)
	}
	if r.logger != nil {
		r.logger.Info("otel.span",
			slog.String("signal", "span"),
			slog.String("span.name", rec.Name),
			slog.String("trace_id", rec.TraceID),
			slog.String("span_id", rec.SpanID),
			slog.String("status", rec.Status),
			slog.Int64("duration_ms", rec.EndTime.Sub(rec.StartTime).Milliseconds()),
		)
	}
}

func (r *Recorder) recordMetric(name, kind string, value float64, attrs map[string]string) {
	if r == nil {
		return
	}
	rec := MetricRecord{
		Name:       name,
		Kind:       kind,
		Value:      value,
		Attributes: attrs,
		Timestamp:  time.Now().UTC(),
	}
	if r.exporter != nil {
		r.exporter.ExportMetric(rec)
	}
	if r.logger != nil {
		r.logger.Info("otel.metric",
			slog.String("signal", "metric"),
			slog.String("metric.name", rec.Name),
			slog.String("metric.kind", rec.Kind),
			slog.Float64("value", rec.Value),
		)
	}
}

func (r *Recorder) SetActiveSessions(n int) {
	r.recordMetric(MetricActiveSessions, "gauge", float64(n), nil)
	r.recordMetric(MetricSessionsPerNode, "gauge", float64(n), map[string]string{"node_id": r.nodeID})
}
func (r *Recorder) IncPlacementFailure() { r.recordMetric(MetricPlacementFailures, "counter", 1, nil) }
func (r *Recorder) IncLeaseOwnershipError() {
	r.recordMetric(MetricLeaseOwnershipErrors, "counter", 1, nil)
}
func (r *Recorder) IncLeaseExpiry() { r.recordMetric(MetricLeaseExpiries, "counter", 1, nil) }
func (r *Recorder) ObserveCheckpointAgeMs(ms float64) {
	r.recordMetric(MetricCheckpointAgeMs, "histogram", ms, nil)
}
func (r *Recorder) IncCheckpointFailure() {
	r.recordMetric(MetricCheckpointFailures, "counter", 1, nil)
}
func (r *Recorder) IncRebind()         { r.recordMetric(MetricRebindCount, "counter", 1, nil) }
func (r *Recorder) IncReconstruction() { r.recordMetric(MetricReconstructionCount, "counter", 1, nil) }
func (r *Recorder) IncSafeTermination() {
	r.recordMetric(MetricSafeTerminationCount, "counter", 1, nil)
}
func (r *Recorder) IncSessionCompletion() {
	r.recordMetric(MetricSessionCompletionCount, "counter", 1, nil)
}
func (r *Recorder) IncFinalizeAttempt() { r.recordMetric(MetricFinalizeAttempts, "counter", 1, nil) }
func (r *Recorder) IncFinalizeRetry()   { r.recordMetric(MetricFinalizeRetries, "counter", 1, nil) }
func (r *Recorder) IncFinalizeDuplicateAttempt() {
	r.recordMetric(MetricFinalizeDuplicateAttempts, "counter", 1, nil)
}
func (r *Recorder) IncFinalizeIdempotentDedupe() {
	r.recordMetric(MetricFinalizeIdempotentDedupes, "counter", 1, nil)
}
func (r *Recorder) ObserveFinalizeLatencyMs(ms float64) {
	r.recordMetric(MetricFinalizeLatencyMs, "histogram", ms, nil)
}
func (r *Recorder) IncOverloadedRejection() {
	r.recordMetric(MetricOverloadedRejections, "counter", 1, nil)
}

func randomHex(nBytes int) string {
	b := make([]byte, nBytes)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
