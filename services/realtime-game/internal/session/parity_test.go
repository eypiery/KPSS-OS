package session

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"dev.kpssos.realtimegame/internal/checkpoint"
	"dev.kpssos.realtimegame/internal/client"
)

type scenarioStep struct {
	NowMs int64      `json:"nowMs"`
	Input ModelInput `json:"input"`
}

type scenarioExpectation struct {
	Outputs             []ModelOutput            `json:"outputs"`
	Effects             []ModelEffect            `json:"effects"`
	FinalizeBodies      []client.FinalizeRequest `json:"finalizeBodies"`
	EvidenceDigests     []string                 `json:"evidenceDigests"`
	FinalAdvisoryScore  *int                     `json:"finalAdvisoryScore"`
	FinalSessionStatus  *string                  `json:"finalSessionStatus"`
	TerminatedOutcomes  []string                 `json:"terminatedOutcomes"`
	TombstoneSessionIDs []string                 `json:"tombstoneSessionIds"`
}

type sessionScenarioEntry struct {
	Name               string                  `json:"name"`
	Description        string                  `json:"description"`
	Config             ModelConfig             `json:"config"`
	InitialCheckpoints []checkpoint.Checkpoint `json:"initialCheckpoints"`
	Steps              []scenarioStep          `json:"steps"`
	Expect             scenarioExpectation     `json:"expect"`
}

type sessionScenarioGolden struct {
	Contract        string                 `json:"contract"`
	ContractVersion int                    `json:"contractVersion"`
	Scenarios       []sessionScenarioEntry `json:"scenarios"`
}

func goldenScenarioPath(t *testing.T) string {
	t.Helper()
	// Resolve relative to services/realtime-game/internal/session -> repo root.
	p := filepath.Join("..", "..", "..", "..", "contracts", "conformance", "realtime-game.session-scenarios.v1.golden.json")
	if _, err := os.Stat(p); err != nil {
		t.Fatalf("failed to locate scenario golden at %s: %v", p, err)
	}
	return p
}

func TestGoldenScenarioParity(t *testing.T) {
	raw, err := os.ReadFile(goldenScenarioPath(t))
	if err != nil {
		t.Fatalf("ReadFile golden: %v", err)
	}
	var golden sessionScenarioGolden
	if err := json.Unmarshal(raw, &golden); err != nil {
		t.Fatalf("Unmarshal golden: %v", err)
	}
	if len(golden.Scenarios) == 0 {
		t.Fatalf("expected non-empty golden scenarios")
	}

	for _, sc := range golden.Scenarios {
		sc := sc
		t.Run(sc.Name, func(t *testing.T) {
			state := CreateModelState(sc.Config, sc.InitialCheckpoints)
			outputs := make([]ModelOutput, 0)
			effects := make([]ModelEffect, 0)

			for _, st := range sc.Steps {
				res := Step(state, st.Input, st.NowMs, DefaultTokenVerifier)
				state = res.State
				outputs = append(outputs, res.Outputs...)
				effects = append(effects, res.Effects...)
			}

			finalizeBodies := make([]client.FinalizeRequest, 0)
			evidenceDigests := make([]string, 0)
			tombstoneSessionIDs := make([]string, 0)
			for _, eff := range effects {
				if eff.Type == "finalize" && eff.Body != nil {
					finalizeBodies = append(finalizeBodies, *eff.Body)
					digest, dErr := checkpoint.ComputeEvidenceDigest(eff.Body.Evidence)
					if dErr != nil {
						t.Fatalf("ComputeEvidenceDigest: %v", dErr)
					}
					evidenceDigests = append(evidenceDigests, digest)
				}
				if eff.Type == "write-tombstone" {
					tombstoneSessionIDs = append(tombstoneSessionIDs, eff.SessionID)
				}
			}

			terminatedOutcomes := make([]string, 0)
			for _, out := range outputs {
				if out.Kind == "message" && out.Message != nil && out.Message.Type == "terminated" {
					terminatedOutcomes = append(terminatedOutcomes, out.Message.Outcome)
				}
			}

			var finalScore *int
			var finalStatus *string
			if len(state.SessionOrder) > 0 {
				last := state.Sessions[state.SessionOrder[len(state.SessionOrder)-1]]
				s := last.Score
				st := string(last.Status)
				finalScore = &s
				finalStatus = &st
			}

			actualExpect := scenarioExpectation{
				Outputs:             outputs,
				Effects:             effects,
				FinalizeBodies:      finalizeBodies,
				EvidenceDigests:     evidenceDigests,
				FinalAdvisoryScore:  finalScore,
				FinalSessionStatus:  finalStatus,
				TerminatedOutcomes:  terminatedOutcomes,
				TombstoneSessionIDs: tombstoneSessionIDs,
			}

			gotCanon, err := checkpoint.CanonicalJSON(actualExpect)
			if err != nil {
				t.Fatalf("CanonicalJSON actual: %v", err)
			}
			wantCanon, err := checkpoint.CanonicalJSON(sc.Expect)
			if err != nil {
				t.Fatalf("CanonicalJSON expected: %v", err)
			}
			if gotCanon != wantCanon {
				t.Fatalf("parity mismatch in scenario %q:\nGOT:  %s\nWANT: %s", sc.Name, gotCanon, wantCanon)
			}
		})
	}
}
