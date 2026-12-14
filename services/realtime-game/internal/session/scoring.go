package session

import (
	"fmt"
	"math"

	"dev.kpssos.realtimegame/internal/checkpoint"
	"dev.kpssos.realtimegame/internal/client"
)

const (
	BasePoints         = 100
	ComboStep          = 25
	MaxComboBonus      = 200
	PerfectRunBonus    = 250
	MaxEvidenceAnswers = 200
)

// ScoredAnswer captures advisory live feedback matching Game Core's calculatePoints.
type ScoredAnswer struct {
	Verdict    string
	IsCorrect  bool
	ComboAfter int
	Points     int
}

// ScoredSessionAnswer represents one answer in a session summary computation.
type ScoredSessionAnswer struct {
	ItemID        string
	SelectedIndex *int64
	IsCorrect     bool
	Points        int
	ComboAfter    int
	ElapsedMs     int64
}

// SessionResultSummary mirrors Game Core's ServerGameResultSummary.
type SessionResultSummary struct {
	CorrectCount int
	WrongCount   int
	Accuracy     int
	BestCombo    int
	BasePoints   int
	ComboPoints  int
	PerfectBonus int
	TotalScore   int
	IsPerfect    bool
}

// CalculateComboBonus mirrors services/game-api/src/domain/scoring.ts calculateComboBonus.
func CalculateComboBonus(combo int) int {
	if combo <= 1 {
		return 0
	}
	bonus := (combo - 1) * ComboStep
	if bonus > MaxComboBonus {
		return MaxComboBonus
	}
	return bonus
}

// CalculatePoints mirrors services/game-api/src/domain/scoring.ts calculatePoints.
func CalculatePoints(isCorrect bool, comboAfter int) int {
	if !isCorrect {
		return 0
	}
	return BasePoints + CalculateComboBonus(comboAfter)
}

// ScoreAnswer computes verdict, combo, and points using Game Core scoring parity.
func ScoreAnswer(item checkpoint.ServerItem, choiceIndex *int64, currentCombo int) ScoredAnswer {
	isTimeout := choiceIndex == nil
	isCorrect := !isTimeout && *choiceIndex == int64(item.CorrectIndex)
	verdict := "wrong"
	if isTimeout {
		verdict = "timeout"
	} else if isCorrect {
		verdict = "right"
	}
	comboAfter := 0
	if isCorrect {
		comboAfter = currentCombo + 1
	}
	points := CalculatePoints(isCorrect, comboAfter)
	return ScoredAnswer{
		Verdict:    verdict,
		IsCorrect:  isCorrect,
		ComboAfter: comboAfter,
		Points:     points,
	}
}

// SummarizeSession mirrors services/game-api/src/domain/scoring.ts summarizeSession.
func SummarizeSession(answers []ScoredSessionAnswer, totalItemCount int) SessionResultSummary {
	correctCount := 0
	bestCombo := 0
	comboPoints := 0
	for _, a := range answers {
		if a.IsCorrect {
			correctCount++
			comboPoints += CalculateComboBonus(a.ComboAfter)
		}
		if a.ComboAfter > bestCombo {
			bestCombo = a.ComboAfter
		}
	}
	wrongCount := len(answers) - correctCount
	basePoints := correctCount * BasePoints
	isPerfect := totalItemCount > 0 && correctCount == totalItemCount && len(answers) == totalItemCount
	perfectBonus := 0
	if isPerfect {
		perfectBonus = PerfectRunBonus
	}
	totalScore := basePoints + comboPoints + perfectBonus
	accuracy := 0
	if len(answers) > 0 {
		accuracy = int(math.Round((float64(correctCount) / float64(len(answers))) * 100.0))
	}
	return SessionResultSummary{
		CorrectCount: correctCount,
		WrongCount:   wrongCount,
		Accuracy:     accuracy,
		BestCombo:    bestCombo,
		BasePoints:   basePoints,
		ComboPoints:  comboPoints,
		PerfectBonus: perfectBonus,
		TotalScore:   totalScore,
		IsPerfect:    isPerfect,
	}
}

// SummarizeEvidence computes authoritative-parity summary over an ordered evidence sequence.
func SummarizeEvidence(items []checkpoint.ServerItem, evidence checkpoint.FinalizeEvidence) (SessionResultSummary, error) {
	byID := make(map[string]checkpoint.ServerItem, len(items))
	for _, it := range items {
		byID[it.ItemID] = it
	}
	combo := 0
	scoredAnswers := make([]ScoredSessionAnswer, 0, len(evidence.Answers))
	for _, ans := range evidence.Answers {
		it, ok := byID[ans.ItemID]
		if !ok {
			return SessionResultSummary{}, fmt.Errorf("unknown itemId in evidence: %s", ans.ItemID)
		}
		scored := ScoreAnswer(it, ans.SelectedIndex, combo)
		combo = scored.ComboAfter
		scoredAnswers = append(scoredAnswers, ScoredSessionAnswer{
			ItemID:        ans.ItemID,
			SelectedIndex: ans.SelectedIndex,
			IsCorrect:     scored.IsCorrect,
			Points:        scored.Points,
			ComboAfter:    scored.ComboAfter,
			ElapsedMs:     ans.ElapsedMs,
		})
	}
	return SummarizeSession(scoredAnswers, len(items)), nil
}

// AppendEvidenceAnswer enforces unique itemId and the W11-C maxAnswers bound, preserving acceptance order.
func AppendEvidenceAnswer(
	evidence checkpoint.FinalizeEvidence,
	answer checkpoint.FinalizeEvidenceAnswer,
	maxAnswers int,
) (checkpoint.FinalizeEvidence, string, string, bool) {
	if maxAnswers <= 0 {
		maxAnswers = MaxEvidenceAnswers
	}
	for _, existing := range evidence.Answers {
		if existing.ItemID == answer.ItemID {
			return checkpoint.FinalizeEvidence{}, "DUPLICATE_ANSWER", "Item was already answered in this session.", false
		}
	}
	if len(evidence.Answers) >= maxAnswers {
		return checkpoint.FinalizeEvidence{}, "EVIDENCE_LIMIT_EXCEEDED", fmt.Sprintf("Evidence answers cannot exceed %d entries.", maxAnswers), false
	}
	norm := checkpoint.NormalizeEvidence(evidence)
	var selCopy *int64
	if answer.SelectedIndex != nil {
		v := *answer.SelectedIndex
		selCopy = &v
	}
	norm.Answers = append(norm.Answers, checkpoint.FinalizeEvidenceAnswer{
		ItemID:        answer.ItemID,
		SelectedIndex: selCopy,
		ElapsedMs:     answer.ElapsedMs,
	})
	return norm, "", "", true
}

// BuildFinalizeRequest constructs a version-1 finalize command payload (D-W12-3).
func BuildFinalizeRequest(sessionID string, evidence checkpoint.FinalizeEvidence, requestedAtISO string) client.FinalizeRequest {
	return client.FinalizeRequest{
		SessionID:           sessionID,
		FinalizationVersion: 1,
		Source:              client.CallerIDRealtimeGame,
		Evidence:            checkpoint.NormalizeEvidence(evidence),
		RequestedAt:         requestedAtISO,
	}
}
