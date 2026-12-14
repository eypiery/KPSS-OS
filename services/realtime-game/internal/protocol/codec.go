package protocol

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"
)

var (
	// ErrMessageTooLarge indicates a message exceeds MaxMessageBytes (32768 UTF-8 bytes).
	ErrMessageTooLarge = errors.New("message exceeds max size")
	// ErrUnknownMessageType indicates a well-formed JSON object with an unrecognized `type`.
	ErrUnknownMessageType = errors.New("unknown protocol message type")
	// ErrProtocolViolation indicates malformed JSON, unknown fields, missing required fields, or forbidden identity fields.
	ErrProtocolViolation = errors.New("protocol schema violation")
)

var forbiddenIdentityKeys = map[string]struct{}{
	"userId":        {},
	"user_id":       {},
	"sub":           {},
	"channel":       {},
	"targetUserId":  {},
	"participantId": {},
}

// DecodeClientMessage strictly parses and validates a client -> server message against W12-C's closed schemas.
// Returns one of RealtimeGameHelloMessage, RealtimeGameResumeMessage, RealtimeGameAnswerMessage,
// RealtimeGameLeaveMessage, or RealtimeGamePingMessage.
func DecodeClientMessage(raw []byte) (any, error) {
	if len(raw) > MaxMessageBytes {
		return nil, fmt.Errorf("%w: %d > %d bytes", ErrMessageTooLarge, len(raw), MaxMessageBytes)
	}

	root, err := decodeJSONObject(raw)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrProtocolViolation, err)
	}

	if hit := findForbiddenIdentityKey(root); hit != "" {
		return nil, fmt.Errorf("%w: forbidden identity field %q", ErrProtocolViolation, hit)
	}

	rawType, ok := root["type"]
	if !ok {
		return nil, fmt.Errorf("%w: missing required field \"type\"", ErrProtocolViolation)
	}
	msgType, ok := rawType.(string)
	if !ok || msgType == "" {
		return nil, fmt.Errorf("%w: field \"type\" must be a non-empty string", ErrProtocolViolation)
	}

	switch msgType {
	case TypeHello:
		return decodeHello(root)
	case TypeResume:
		return decodeResume(root)
	case TypeAnswer:
		return decodeAnswer(root)
	case TypeLeave:
		return decodeLeave(root)
	case TypePing:
		return decodePing(root)
	default:
		return nil, fmt.Errorf("%w: %q", ErrUnknownMessageType, msgType)
	}
}

// EncodeServerMessage serializes a server -> client protocol message and verifies it stays <= MaxMessageBytes.
func EncodeServerMessage(msg any) ([]byte, error) {
	data, err := json.Marshal(msg)
	if err != nil {
		return nil, fmt.Errorf("encode server message: %w", err)
	}
	if len(data) > MaxMessageBytes {
		return nil, fmt.Errorf("%w: server message %d > %d bytes", ErrMessageTooLarge, len(data), MaxMessageBytes)
	}
	return data, nil
}

// ProjectQuestionItem strips server-only CorrectIndex when projecting a server item to a client-visible item.
func ProjectQuestionItem(item RealtimeGameServerItem) RealtimeGameQuestionItem {
	opts := make([]string, len(item.Options))
	copy(opts, item.Options)
	var qid *string
	if item.QuestionID != nil {
		v := *item.QuestionID
		qid = &v
	}
	return RealtimeGameQuestionItem{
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

func decodeJSONObject(raw []byte) (map[string]any, error) {
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()

	var obj map[string]any
	if err := dec.Decode(&obj); err != nil {
		return nil, err
	}
	if obj == nil {
		return nil, errors.New("expected JSON object")
	}
	var trailing any
	if err := dec.Decode(&trailing); err != io.EOF {
		return nil, errors.New("unexpected trailing JSON data")
	}
	return obj, nil
}

func findForbiddenIdentityKey(v any) string {
	switch typed := v.(type) {
	case map[string]any:
		for k, child := range typed {
			if _, banned := forbiddenIdentityKeys[k]; banned {
				return k
			}
			if hit := findForbiddenIdentityKey(child); hit != "" {
				return hit
			}
		}
	case []any:
		for _, item := range typed {
			if hit := findForbiddenIdentityKey(item); hit != "" {
				return hit
			}
		}
	}
	return ""
}

func requireExactKeys(obj map[string]any, required []string, optional []string) error {
	allowed := make(map[string]struct{}, len(required)+len(optional))
	for _, k := range required {
		if _, exists := obj[k]; !exists {
			return fmt.Errorf("%w: missing required field %q", ErrProtocolViolation, k)
		}
		allowed[k] = struct{}{}
	}
	for _, k := range optional {
		allowed[k] = struct{}{}
	}
	for k := range obj {
		if _, ok := allowed[k]; !ok {
			return fmt.Errorf("%w: unexpected field %q", ErrProtocolViolation, k)
		}
	}
	return nil
}

func asBoundedString(v any, field string, minLen, maxLen int) (string, error) {
	s, ok := v.(string)
	if !ok {
		return "", fmt.Errorf("%w: field %q must be a string", ErrProtocolViolation, field)
	}
	if len(s) < minLen || len(s) > maxLen {
		return "", fmt.Errorf("%w: field %q length %d outside [%d, %d]", ErrProtocolViolation, field, len(s), minLen, maxLen)
	}
	return s, nil
}

func asBoundedInt64(v any, field string, minVal, maxVal int64) (int64, error) {
	num, ok := v.(json.Number)
	if !ok {
		return 0, fmt.Errorf("%w: field %q must be an integer", ErrProtocolViolation, field)
	}
	raw := num.String()
	if strings.ContainsAny(raw, ".eE") {
		return 0, fmt.Errorf("%w: field %q must be an integer, got %q", ErrProtocolViolation, field, raw)
	}
	n, err := strconv.ParseInt(raw, 10, 64)
	if err != nil {
		return 0, fmt.Errorf("%w: invalid integer for %q: %v", ErrProtocolViolation, field, err)
	}
	if n < minVal || n > maxVal {
		return 0, fmt.Errorf("%w: field %q value %d outside [%d, %d]", ErrProtocolViolation, field, n, minVal, maxVal)
	}
	return n, nil
}

func decodeHello(root map[string]any) (RealtimeGameHelloMessage, error) {
	if err := requireExactKeys(root, []string{"type", "token", "start"}, nil); err != nil {
		return RealtimeGameHelloMessage{}, err
	}
	tok, err := asBoundedString(root["token"], "token", 1, TokenMaxLength)
	if err != nil {
		return RealtimeGameHelloMessage{}, err
	}
	startObj, ok := root["start"].(map[string]any)
	if !ok || startObj == nil {
		return RealtimeGameHelloMessage{}, fmt.Errorf("%w: field \"start\" must be an object", ErrProtocolViolation)
	}
	if err := requireExactKeys(startObj, []string{"mode", "scope"}, nil); err != nil {
		return RealtimeGameHelloMessage{}, err
	}
	modeStr, err := asBoundedString(startObj["mode"], "start.mode", 1, 64)
	if err != nil {
		return RealtimeGameHelloMessage{}, err
	}
	if GameCoreGameMode(modeStr) != GameCoreGameModeHizliTur {
		return RealtimeGameHelloMessage{}, fmt.Errorf("%w: unsupported start.mode %q", ErrProtocolViolation, modeStr)
	}

	scopeObj, ok := startObj["scope"].(map[string]any)
	if !ok || scopeObj == nil {
		return RealtimeGameHelloMessage{}, fmt.Errorf("%w: field \"start.scope\" must be an object", ErrProtocolViolation)
	}
	scope, err := decodeScope(scopeObj)
	if err != nil {
		return RealtimeGameHelloMessage{}, err
	}

	return RealtimeGameHelloMessage{
		Type:  TypeHello,
		Token: tok,
		Start: RealtimeGameHelloStart{
			Mode:  GameCoreGameMode(modeStr),
			Scope: scope,
		},
	}, nil
}

func decodeScope(obj map[string]any) (GameCoreFinalizeScope, error) {
	if err := requireExactKeys(obj, []string{"mode"}, []string{"subjectSlug", "topicSlug"}); err != nil {
		return GameCoreFinalizeScope{}, err
	}
	modeStr, err := asBoundedString(obj["mode"], "scope.mode", 1, 32)
	if err != nil {
		return GameCoreFinalizeScope{}, err
	}

	var scope GameCoreFinalizeScope
	scope.Mode = GameCoreScopeMode(modeStr)

	hasSubject := false
	if rawSubj, exists := obj["subjectSlug"]; exists {
		s, err := asBoundedString(rawSubj, "scope.subjectSlug", 1, SlugMaxLength)
		if err != nil {
			return GameCoreFinalizeScope{}, err
		}
		scope.SubjectSlug = &s
		hasSubject = true
	}

	hasTopic := false
	if rawTopic, exists := obj["topicSlug"]; exists {
		s, err := asBoundedString(rawTopic, "scope.topicSlug", 1, SlugMaxLength)
		if err != nil {
			return GameCoreFinalizeScope{}, err
		}
		scope.TopicSlug = &s
		hasTopic = true
	}

	switch scope.Mode {
	case GameCoreScopeModeKarisik:
		if hasSubject || hasTopic {
			return GameCoreFinalizeScope{}, fmt.Errorf("%w: karisik scope must not include subjectSlug or topicSlug", ErrProtocolViolation)
		}
	case GameCoreScopeModeDers:
		if !hasSubject || hasTopic {
			return GameCoreFinalizeScope{}, fmt.Errorf("%w: ders scope requires subjectSlug and forbids topicSlug", ErrProtocolViolation)
		}
	case GameCoreScopeModeKonu:
		if !hasSubject || !hasTopic {
			return GameCoreFinalizeScope{}, fmt.Errorf("%w: konu scope requires both subjectSlug and topicSlug", ErrProtocolViolation)
		}
	default:
		return GameCoreFinalizeScope{}, fmt.Errorf("%w: invalid scope.mode %q", ErrProtocolViolation, modeStr)
	}

	return scope, nil
}

func decodeResume(root map[string]any) (RealtimeGameResumeMessage, error) {
	if err := requireExactKeys(root, []string{"type", "token", "sessionId", "resumeToken"}, nil); err != nil {
		return RealtimeGameResumeMessage{}, err
	}
	tok, err := asBoundedString(root["token"], "token", 1, TokenMaxLength)
	if err != nil {
		return RealtimeGameResumeMessage{}, err
	}
	sessionID, err := asBoundedString(root["sessionId"], "sessionId", 1, 64)
	if err != nil {
		return RealtimeGameResumeMessage{}, err
	}
	resumeTok, err := asBoundedString(root["resumeToken"], "resumeToken", ResumeTokenMinLength, ResumeTokenMaxLength)
	if err != nil {
		return RealtimeGameResumeMessage{}, err
	}
	return RealtimeGameResumeMessage{
		Type:        TypeResume,
		Token:       tok,
		SessionID:   sessionID,
		ResumeToken: resumeTok,
	}, nil
}

func decodeAnswer(root map[string]any) (RealtimeGameAnswerMessage, error) {
	if err := requireExactKeys(root, []string{"type", "itemId", "choiceIndex", "clientSeq"}, nil); err != nil {
		return RealtimeGameAnswerMessage{}, err
	}
	itemID, err := asBoundedString(root["itemId"], "itemId", 1, ItemIDMaxLength)
	if err != nil {
		return RealtimeGameAnswerMessage{}, err
	}
	var choicePtr *int64
	if root["choiceIndex"] != nil {
		v, err := asBoundedInt64(root["choiceIndex"], "choiceIndex", SmallIntMin, SmallIntMax)
		if err != nil {
			return RealtimeGameAnswerMessage{}, err
		}
		choicePtr = &v
	}
	seq, err := asBoundedInt64(root["clientSeq"], "clientSeq", 0, Int32Max)
	if err != nil {
		return RealtimeGameAnswerMessage{}, err
	}
	return RealtimeGameAnswerMessage{
		Type:        TypeAnswer,
		ItemID:      itemID,
		ChoiceIndex: choicePtr,
		ClientSeq:   seq,
	}, nil
}

func decodeLeave(root map[string]any) (RealtimeGameLeaveMessage, error) {
	if err := requireExactKeys(root, []string{"type"}, nil); err != nil {
		return RealtimeGameLeaveMessage{}, err
	}
	return RealtimeGameLeaveMessage{Type: TypeLeave}, nil
}

func decodePing(root map[string]any) (RealtimeGamePingMessage, error) {
	if err := requireExactKeys(root, []string{"type"}, nil); err != nil {
		return RealtimeGamePingMessage{}, err
	}
	return RealtimeGamePingMessage{Type: TypePing}, nil
}
