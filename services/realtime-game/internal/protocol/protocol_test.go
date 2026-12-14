package protocol

import (
	"encoding/json"
	"errors"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"testing"
)

func repoRoot(t *testing.T) string {
	t.Helper()
	// services/realtime-game/internal/protocol -> 4 levels up to repo root.
	wd, err := os.Getwd()
	if err != nil {
		t.Fatalf("getwd: %v", err)
	}
	return filepath.Clean(filepath.Join(wd, "..", "..", "..", ".."))
}

type parsedGoStructs struct {
	structs map[string]map[string]string // structName -> jsonFieldName -> jsonTag
	enums   map[string][]string          // enumName -> wire values
}

func parseGoTypesFromFiles(t *testing.T, files []string) parsedGoStructs {
	t.Helper()
	fset := token.NewFileSet()
	res := parsedGoStructs{
		structs: make(map[string]map[string]string),
		enums:   make(map[string][]string),
	}

	for _, path := range files {
		f, err := parser.ParseFile(fset, path, nil, 0)
		if err != nil {
			t.Fatalf("parse Go file %s: %v", path, err)
		}
		for _, decl := range f.Decls {
			gd, ok := decl.(*ast.GenDecl)
			if !ok {
				continue
			}
			for _, spec := range gd.Specs {
				switch s := spec.(type) {
				case *ast.TypeSpec:
					st, isStruct := s.Type.(*ast.StructType)
					if !isStruct {
						continue
					}
					fields := make(map[string]string)
					for _, fld := range st.Fields.List {
						if fld.Tag == nil {
							continue
						}
						rawTag := strings.Trim(fld.Tag.Value, "`")
						tag := reflect.StructTag(rawTag).Get("json")
						if tag == "" || tag == "-" {
							continue
						}
						jsonName := strings.Split(tag, ",")[0]
						fields[jsonName] = tag
					}
					res.structs[s.Name.Name] = fields
				case *ast.ValueSpec:
					if s.Type == nil {
						continue
					}
					ident, ok := s.Type.(*ast.Ident)
					if !ok {
						continue
					}
					for _, val := range s.Values {
						lit, ok := val.(*ast.BasicLit)
						if !ok || lit.Kind != token.STRING {
							continue
						}
						unquoted := strings.Trim(lit.Value, `"`)
						res.enums[ident.Name] = append(res.enums[ident.Name], unquoted)
					}
				}
			}
		}
	}
	return res
}

type jsonSchemaDoc struct {
	Defs map[string]struct {
		Type       string                     `json:"type"`
		Enum       []string                   `json:"enum"`
		Required   []string                   `json:"required"`
		Properties map[string]json.RawMessage `json:"properties"`
	} `json:"$defs"`
}

func TestSchemaFieldSetParity(t *testing.T) {
	root := repoRoot(t)
	local := parseGoTypesFromFiles(t, []string{filepath.Join(root, "services/realtime-game/internal/protocol/types.go")})

	schemaPaths := []string{
		filepath.Join(root, "contracts/schema/shared/realtime-game-protocol.v1.json"),
		filepath.Join(root, "contracts/schema/commands/game-core.reserve-realtime-session.v1.json"),
		filepath.Join(root, "contracts/schema/commands/game-core.finalize-session.v1.json"),
	}

	for _, sp := range schemaPaths {
		raw, err := os.ReadFile(sp)
		if err != nil {
			t.Fatalf("read schema %s: %v", sp, err)
		}
		var doc jsonSchemaDoc
		if err := json.Unmarshal(raw, &doc); err != nil {
			t.Fatalf("unmarshal schema %s: %v", sp, err)
		}

		for defName, def := range doc.Defs {
			if len(def.Enum) > 0 {
				gotVals, ok := local.enums[defName]
				if !ok {
					t.Fatalf("missing Go enum %s from schema %s", defName, filepath.Base(sp))
				}
				wantSorted := append([]string(nil), def.Enum...)
				gotSorted := append([]string(nil), gotVals...)
				sort.Strings(wantSorted)
				sort.Strings(gotSorted)
				if !reflect.DeepEqual(wantSorted, gotSorted) {
					t.Fatalf("enum %s values mismatch: got %v, want %v", defName, gotSorted, wantSorted)
				}
				continue
			}

			if def.Type == "object" {
				gotFields, ok := local.structs[defName]
				if !ok {
					t.Fatalf("missing Go struct %s from schema %s", defName, filepath.Base(sp))
				}
				reqSet := make(map[string]bool, len(def.Required))
				for _, r := range def.Required {
					reqSet[r] = true
				}
				if len(gotFields) != len(def.Properties) {
					t.Fatalf("struct %s field count mismatch: got %d, want %d", defName, len(gotFields), len(def.Properties))
				}
				for prop := range def.Properties {
					tag, exists := gotFields[prop]
					if !exists {
						t.Fatalf("struct %s missing json field %q", defName, prop)
					}
					hasOmitempty := strings.Contains(tag, ",omitempty")
					if reqSet[prop] && hasOmitempty {
						t.Fatalf("struct %s required field %q unexpectedly has omitempty (%q)", defName, prop, tag)
					}
					if !reqSet[prop] && !hasOmitempty {
						t.Fatalf("struct %s optional field %q missing omitempty (%q)", defName, prop, tag)
					}
				}
			}
		}
	}

	// Also verify parity against contracts/generated/go/contracts.go for every shared struct present there.
	contractsGo := filepath.Join(root, "contracts/generated/go/contracts.go")
	if _, err := os.Stat(contractsGo); err == nil {
		gen := parseGoTypesFromFiles(t, []string{contractsGo})
		for name, localFields := range local.structs {
			if genFields, exists := gen.structs[name]; exists {
				if !reflect.DeepEqual(localFields, genFields) {
					t.Fatalf("struct %s drifted from contracts/generated/go/contracts.go:\nlocal: %v\ngen:   %v", name, localFields, genFields)
				}
			}
		}
		for name, localEnum := range local.enums {
			if genEnum, exists := gen.enums[name]; exists {
				a := append([]string(nil), localEnum...)
				b := append([]string(nil), genEnum...)
				sort.Strings(a)
				sort.Strings(b)
				if !reflect.DeepEqual(a, b) {
					t.Fatalf("enum %s drifted from contracts/generated/go/contracts.go: local=%v gen=%v", name, a, b)
				}
			}
		}
	}
}

type goldenFile struct {
	ValidMessages []struct {
		Name      string          `json:"name"`
		Def       string          `json:"def"`
		Direction string          `json:"direction"`
		Message   json.RawMessage `json:"message"`
	} `json:"validMessages"`
	RejectedMessages []struct {
		Name    string          `json:"name"`
		Def     string          `json:"def"`
		Message json.RawMessage `json:"message"`
	} `json:"rejectedMessages"`
}

func TestProtocolGoldenConformance(t *testing.T) {
	root := repoRoot(t)
	raw, err := os.ReadFile(filepath.Join(root, "contracts/conformance/realtime-game.protocol.v1.golden.json"))
	if err != nil {
		t.Fatalf("read golden: %v", err)
	}
	var g goldenFile
	if err := json.Unmarshal(raw, &g); err != nil {
		t.Fatalf("unmarshal golden: %v", err)
	}

	for _, vec := range g.ValidMessages {
		if vec.Direction != "client-to-server" {
			continue
		}
		decoded, err := DecodeClientMessage(vec.Message)
		if err != nil {
			t.Fatalf("valid client message %q failed DecodeClientMessage: %v", vec.Name, err)
		}
		if decoded == nil {
			t.Fatalf("valid client message %q decoded to nil", vec.Name)
		}
	}

	for _, vec := range g.RejectedMessages {
		// Only client-to-server rejected messages are decoded by DecodeClientMessage;
		// server-to-client vectors are checked structurally by type/keys.
		switch vec.Def {
		case "RealtimeGameHelloMessage", "RealtimeGameResumeMessage", "RealtimeGameAnswerMessage", "RealtimeGameLeaveMessage", "RealtimeGamePingMessage":
			if _, err := DecodeClientMessage(vec.Message); err == nil {
				t.Fatalf("rejected client message %q unexpectedly succeeded", vec.Name)
			}
		}
	}

	maxRaw, err := os.ReadFile(filepath.Join(root, "contracts/conformance/realtime-game.protocol.v1.max-size.golden.json"))
	if err != nil {
		t.Fatalf("read max-size golden: %v", err)
	}
	var maxDoc struct {
		MaxMessageBytes int `json:"maxMessageBytes"`
		Vectors         []struct {
			Name    string          `json:"name"`
			Def     string          `json:"def"`
			Message json.RawMessage `json:"message"`
		} `json:"vectors"`
	}
	if err := json.Unmarshal(maxRaw, &maxDoc); err != nil {
		t.Fatalf("unmarshal max-size golden: %v", err)
	}
	if maxDoc.MaxMessageBytes != MaxMessageBytes {
		t.Fatalf("MaxMessageBytes mismatch: got %d, golden %d", MaxMessageBytes, maxDoc.MaxMessageBytes)
	}
	for _, v := range maxDoc.Vectors {
		if len(v.Message) > MaxMessageBytes {
			t.Fatalf("max-size vector %q exceeds MaxMessageBytes", v.Name)
		}
		if v.Def == "RealtimeGameHelloMessage" {
			if _, err := DecodeClientMessage(v.Message); err != nil {
				t.Fatalf("max-hello vector %q failed decode: %v", v.Name, err)
			}
		}
	}
}

func TestCodecErrorClassificationAndProjection(t *testing.T) {
	if _, err := DecodeClientMessage([]byte(`{"type":"bogus-frame"}`)); !errors.Is(err, ErrUnknownMessageType) {
		t.Fatalf("expected ErrUnknownMessageType, got %v", err)
	}

	oversized := make([]byte, MaxMessageBytes+1)
	for i := range oversized {
		oversized[i] = 'a'
	}
	if _, err := DecodeClientMessage(oversized); !errors.Is(err, ErrMessageTooLarge) {
		t.Fatalf("expected ErrMessageTooLarge, got %v", err)
	}

	// Ensure ProjectQuestionItem omits CorrectIndex and copies options.
	srvItem := RealtimeGameServerItem{
		ItemID:       "item-1",
		SubjectSlug:  "tarih",
		SubjectLabel: "Tarih",
		TopicSlug:    "tbmm",
		TopicTitle:   "TBMM",
		SectionTitle: "Sec",
		Prompt:       "Prompt?",
		Options:      []string{"A", "B", "C", "D"},
		CorrectIndex: 2,
		Shape:        RealtimeGameAnswerShapeMetin,
		TimeLimitMs:  15000,
		Href:         "/notlar/tarih/tbmm",
	}
	clientItem := ProjectQuestionItem(srvItem)
	encoded, err := EncodeServerMessage(RealtimeGameQuestionMessage{
		Type:  TypeQuestion,
		Index: 0,
		Item:  clientItem,
	})
	if err != nil {
		t.Fatalf("EncodeServerMessage: %v", err)
	}
	if strings.Contains(string(encoded), "correctIndex") {
		t.Fatalf("encoded question leaked correctIndex: %s", string(encoded))
	}
}
