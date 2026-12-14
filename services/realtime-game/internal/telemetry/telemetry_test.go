package telemetry

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"strings"
	"testing"
)

func TestRecorderExportsSpansAndO22Metrics(t *testing.T) {
	exp := NewInMemoryExporter()
	var logBuf bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logBuf, nil))
	rec := NewRecorder("node-test-1", exp, logger)

	ctx := context.Background()
	for _, spanName := range []string{SpanHandshake, SpanReserve, SpanResume, SpanAnswer, SpanFinalize, SpanDrain} {
		_, sp := rec.StartSpan(ctx, spanName, map[string]any{"test": true})
		if spanName == SpanReserve {
			sp.RecordError(errors.New("transient 503"))
		}
		sp.End()
	}

	for _, expected := range []string{SpanHandshake, SpanReserve, SpanResume, SpanAnswer, SpanFinalize, SpanDrain} {
		if !exp.HasSpan(expected) {
			t.Fatalf("expected InMemoryExporter to contain span %q", expected)
		}
	}

	rec.SetActiveSessions(4)
	rec.IncRebind()
	rec.IncSafeTermination()
	rec.IncFinalizeAttempt()
	rec.IncFinalizeRetry()
	rec.IncFinalizeDuplicateAttempt()
	rec.IncFinalizeIdempotentDedupe()
	rec.ObserveFinalizeLatencyMs(42.5)
	rec.IncOverloadedRejection()

	if got := exp.MetricSum(MetricFinalizeAttempts); got != 1 {
		t.Fatalf("expected finalize attempts = 1, got %v", got)
	}
	if got := exp.MetricSum(MetricFinalizeLatencyMs); got != 42.5 {
		t.Fatalf("expected finalize latency = 42.5, got %v", got)
	}
	if !strings.Contains(logBuf.String(), "otel.span") || !strings.Contains(logBuf.String(), "otel.metric") {
		t.Fatalf("expected structured JSON telemetry logs, got %q", logBuf.String())
	}
}
