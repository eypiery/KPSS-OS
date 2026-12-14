# services/realtime-game

Go realtime active-session WebSocket tier (`hizli-tur` live session runtime, Wave 12, D-W12-1 / D-W12-10b / §RT5 / §RT14 / §SEC28.2).

## Constraints

- **Go stdlib only** (`go 1.27.4`, zero external `require` entries in `go.mod`; allow-list `docs/architecture/WAVE12_GO_MODULES.json` = `[]`).
- **No database drivers or credentials** (`W12-F`): Go communicates with Game Core exclusively over authenticated HTTP internal commands (`x-service-caller: realtime-game`).
- **Off by default**: started only by `go test ./...` or `T12/go-cross/**` during DEV_READY(12).

## Packages

- `cmd/realtime-game`: HTTP + WebSocket server entrypoint and graceful drain wiring.
- `internal/config`: `REALTIME_GAME_*` env configuration and `forbidden_env.go` startup refusal.
- `internal/auth`: local JWKS ES256/RS256 bearer verification (HS256 explicitly refused).
- `internal/caps`: per-node concurrent session capacity limiter.
- `internal/drain`: graceful drain controller and signal channel watcher (`D-W12-21`).
- `internal/health`: `/health/live` and `/health/ready` HTTP handlers.
- `internal/telemetry`: stdlib OTel-shaped §O22 span/metric recorder and in-memory exporter.
- `internal/protocol`: strict closed wire structs and codec mirroring `contracts/schema/shared/realtime-game-protocol.v1.json`.
- `internal/transport`: stdlib RFC 6455 WebSocket framer, query-token refusal, handshake deadline, and `SessionPort` boundary.
