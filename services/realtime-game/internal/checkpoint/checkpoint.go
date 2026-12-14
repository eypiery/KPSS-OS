package checkpoint

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"sort"
	"time"
)

// FormatISOMilli formats Unix milliseconds in UTC matching JavaScript's Date.prototype.toISOString().
func FormatISOMilli(unixMs int64) string {
	return time.UnixMilli(unixMs).UTC().Format("2006-01-02T15:04:05.000Z")
}

// HashResumeToken returns the lowercase hex SHA-256 of an opaque resume token.
func HashResumeToken(resumeToken string) string {
	sum := sha256.Sum256([]byte(resumeToken))
	return hex.EncodeToString(sum[:])
}

// CanonicalJSON serializes a value with recursively sorted object keys, preserved array order,
// and no extra whitespace, matching Game Core's canonicalJson helper.
func CanonicalJSON(v any) (string, error) {
	raw, err := json.Marshal(v)
	if err != nil {
		return "", fmt.Errorf("marshal value for canonical json: %w", err)
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	var parsed any
	if err := dec.Decode(&parsed); err != nil {
		return "", fmt.Errorf("decode value for canonical json: %w", err)
	}
	var buf bytes.Buffer
	if err := writeCanonical(&buf, parsed); err != nil {
		return "", err
	}
	return buf.String(), nil
}

func writeCanonical(buf *bytes.Buffer, v any) error {
	switch val := v.(type) {
	case nil:
		buf.WriteString("null")
	case bool:
		if val {
			buf.WriteString("true")
		} else {
			buf.WriteString("false")
		}
	case json.Number:
		buf.WriteString(val.String())
	case string:
		encoded, err := json.Marshal(val)
		if err != nil {
			return err
		}
		buf.Write(encoded)
	case []any:
		buf.WriteByte('[')
		for i, elem := range val {
			if i > 0 {
				buf.WriteByte(',')
			}
			if err := writeCanonical(buf, elem); err != nil {
				return err
			}
		}
		buf.WriteByte(']')
	case map[string]any:
		keys := make([]string, 0, len(val))
		for k := range val {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		buf.WriteByte('{')
		for i, k := range keys {
			if i > 0 {
				buf.WriteByte(',')
			}
			encodedKey, err := json.Marshal(k)
			if err != nil {
				return err
			}
			buf.Write(encodedKey)
			buf.WriteByte(':')
			if err := writeCanonical(buf, val[k]); err != nil {
				return err
			}
		}
		buf.WriteByte('}')
	default:
		encoded, err := json.Marshal(val)
		if err != nil {
			return err
		}
		buf.Write(encoded)
	}
	return nil
}

// ComputeEvidenceDigest returns the SHA-256 hex digest of CanonicalJSON(evidence).
func ComputeEvidenceDigest(evidence FinalizeEvidence) (string, error) {
	normalized := NormalizeEvidence(evidence)
	canon, err := CanonicalJSON(normalized)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256([]byte(canon))
	return hex.EncodeToString(sum[:]), nil
}

// NormalizeEvidence ensures Answers is a non-nil slice so JSON marshaling produces [] instead of null.
func NormalizeEvidence(ev FinalizeEvidence) FinalizeEvidence {
	if ev.Answers == nil {
		return FinalizeEvidence{Answers: []FinalizeEvidenceAnswer{}}
	}
	answers := make([]FinalizeEvidenceAnswer, len(ev.Answers))
	for i, a := range ev.Answers {
		var sel *int64
		if a.SelectedIndex != nil {
			v := *a.SelectedIndex
			sel = &v
		}
		answers[i] = FinalizeEvidenceAnswer{
			ItemID:        a.ItemID,
			SelectedIndex: sel,
			ElapsedMs:     a.ElapsedMs,
		}
	}
	return FinalizeEvidence{Answers: answers}
}

// ToQuestionItem strips server-only CorrectIndex before sending a question to a client.
func ToQuestionItem(item ServerItem) QuestionItem {
	var qid *string
	if item.QuestionID != nil {
		v := *item.QuestionID
		qid = &v
	}
	opts := make([]string, len(item.Options))
	copy(opts, item.Options)
	return QuestionItem{
		ItemID:       item.ItemID,
		QuestionID:   qid,
		SubjectSlug:  item.SubjectSlug,
		SubjectLabel: item.SubjectLabel,
		TopicSlug:    item.TopicSlug,
		TopicTitle:   item.TopicTitle,
		SectionTitle: item.SectionTitle,
		Prompt:       item.Prompt,
		Options:      opts,
		Shape:        item.Shape,
		TimeLimitMs:  item.TimeLimitMs,
		Href:         item.Href,
	}
}

// ToServerItemsFromReserve converts reserve response items into server-only checkpoint items.
func ToServerItemsFromReserve(items []ReserveItem) []ServerItem {
	out := make([]ServerItem, len(items))
	for i, item := range items {
		var qid *string
		if item.QuestionID != nil {
			v := *item.QuestionID
			qid = &v
		}
		opts := make([]string, len(item.Options))
		copy(opts, item.Options)
		out[i] = ServerItem{
			ItemID:       item.ItemID,
			QuestionID:   qid,
			SubjectSlug:  item.SubjectSlug,
			SubjectLabel: item.SubjectLabel,
			TopicSlug:    item.TopicSlug,
			TopicTitle:   item.TopicTitle,
			SectionTitle: item.SectionTitle,
			Prompt:       item.Prompt,
			Options:      opts,
			CorrectIndex: item.ServerAnswerKey.CorrectIndex,
			Shape:        item.Shape,
			TimeLimitMs:  item.TimeLimitMs,
			Href:         item.Href,
		}
	}
	return out
}

// domainStatePayload mirrors W12-S hashSessionDomainState fields (excluding checkpointedAt/nodeId/connectionId).
type domainStatePayload struct {
	SessionID       string           `json:"sessionId"`
	UserID          string           `json:"userId"`
	Mode            GameMode         `json:"mode"`
	Scope           FinalizeScope    `json:"scope"`
	ScopeLabel      string           `json:"scopeLabel"`
	ResumeTokenHash string           `json:"resumeTokenHash"`
	ExpiresAt       string           `json:"expiresAt"`
	CurrentIndex    int              `json:"currentIndex"`
	Combo           int              `json:"combo"`
	Score           int              `json:"score"`
	Items           []ServerItem     `json:"items"`
	Evidence        FinalizeEvidence `json:"evidence"`
	Status          CheckpointStatus `json:"status"`
}

// HashDomainState returns a deterministic SHA-256 hex hash of the session's domain state,
// matching W12-S `hashSessionDomainState` so checkpoint -> restore yields identical hashes.
func HashDomainState(cp Checkpoint) (string, error) {
	cloned := CloneCheckpoint(cp)
	payload := domainStatePayload{
		SessionID:       cloned.SessionID,
		UserID:          cloned.UserID,
		Mode:            cloned.Mode,
		Scope:           cloned.Scope,
		ScopeLabel:      cloned.ScopeLabel,
		ResumeTokenHash: cloned.ResumeTokenHash,
		ExpiresAt:       cloned.ExpiresAt,
		CurrentIndex:    cloned.CurrentIndex,
		Combo:           cloned.Combo,
		Score:           cloned.Score,
		Items:           cloned.Items,
		Evidence:        cloned.Evidence,
		Status:          cloned.Status,
	}
	canon, err := CanonicalJSON(payload)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256([]byte(canon))
	return hex.EncodeToString(sum[:]), nil
}

// CloneCheckpoint returns a deep copy of cp with non-nil slices.
func CloneCheckpoint(cp Checkpoint) Checkpoint {
	var subjectSlug *string
	if cp.Scope.SubjectSlug != nil {
		v := *cp.Scope.SubjectSlug
		subjectSlug = &v
	}
	var topicSlug *string
	if cp.Scope.TopicSlug != nil {
		v := *cp.Scope.TopicSlug
		topicSlug = &v
	}
	items := make([]ServerItem, len(cp.Items))
	for i, it := range cp.Items {
		var qid *string
		if it.QuestionID != nil {
			v := *it.QuestionID
			qid = &v
		}
		opts := make([]string, len(it.Options))
		copy(opts, it.Options)
		items[i] = ServerItem{
			ItemID:       it.ItemID,
			QuestionID:   qid,
			SubjectSlug:  it.SubjectSlug,
			SubjectLabel: it.SubjectLabel,
			TopicSlug:    it.TopicSlug,
			TopicTitle:   it.TopicTitle,
			SectionTitle: it.SectionTitle,
			Prompt:       it.Prompt,
			Options:      opts,
			CorrectIndex: it.CorrectIndex,
			Shape:        it.Shape,
			TimeLimitMs:  it.TimeLimitMs,
			Href:         it.Href,
		}
	}
	return Checkpoint{
		SessionID:       cp.SessionID,
		UserID:          cp.UserID,
		Mode:            cp.Mode,
		Scope:           FinalizeScope{Mode: cp.Scope.Mode, SubjectSlug: subjectSlug, TopicSlug: topicSlug},
		ScopeLabel:      cp.ScopeLabel,
		ResumeTokenHash: cp.ResumeTokenHash,
		ExpiresAt:       cp.ExpiresAt,
		CheckpointedAt:  cp.CheckpointedAt,
		CurrentIndex:    cp.CurrentIndex,
		Combo:           cp.Combo,
		Score:           cp.Score,
		Items:           items,
		Evidence:        NormalizeEvidence(cp.Evidence),
		Status:          cp.Status,
	}
}
