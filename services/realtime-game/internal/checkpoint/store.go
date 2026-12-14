package checkpoint

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
)

var (
	// ErrIntegrityMismatch indicates persisted checkpoint bytes did not match their recorded SHA-256 digest.
	ErrIntegrityMismatch = errors.New("checkpoint integrity mismatch")
	// ErrInvalidSessionID indicates a session ID that cannot be mapped safely to a local file name.
	ErrInvalidSessionID = errors.New("invalid checkpoint session id")
)

// Store persists and restores §RT22 Class-C checkpoints.
type Store interface {
	Save(ctx context.Context, cp Checkpoint) error
	Load(ctx context.Context, sessionID string) (Checkpoint, bool, error)
	Delete(ctx context.Context, sessionID string) error
	List(ctx context.Context) ([]Checkpoint, error)
}

// MemoryStore is a concurrency-safe in-memory checkpoint store.
type MemoryStore struct {
	mu   sync.RWMutex
	data map[string]Checkpoint
}

// NewMemoryStore creates an initialized MemoryStore.
func NewMemoryStore() *MemoryStore {
	return &MemoryStore{data: make(map[string]Checkpoint)}
}

func (m *MemoryStore) Save(ctx context.Context, cp Checkpoint) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if cp.SessionID == "" {
		return ErrInvalidSessionID
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.data[cp.SessionID] = CloneCheckpoint(cp)
	return nil
}

func (m *MemoryStore) Load(ctx context.Context, sessionID string) (Checkpoint, bool, error) {
	if err := ctx.Err(); err != nil {
		return Checkpoint{}, false, err
	}
	m.mu.RLock()
	defer m.mu.RUnlock()
	cp, ok := m.data[sessionID]
	if !ok {
		return Checkpoint{}, false, nil
	}
	return CloneCheckpoint(cp), true, nil
}

func (m *MemoryStore) Delete(ctx context.Context, sessionID string) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.data, sessionID)
	return nil
}

func (m *MemoryStore) List(ctx context.Context) ([]Checkpoint, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	m.mu.RLock()
	defer m.mu.RUnlock()
	keys := make([]string, 0, len(m.data))
	for k := range m.data {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	out := make([]Checkpoint, 0, len(keys))
	for _, k := range keys {
		out = append(out, CloneCheckpoint(m.data[k]))
	}
	return out, nil
}

type persistedEnvelope struct {
	Version    int        `json:"version"`
	SHA256     string     `json:"sha256"`
	Checkpoint Checkpoint `json:"checkpoint"`
}

// FileStore persists §RT22 Class-C checkpoints in a local directory with SHA-256 integrity checks.
type FileStore struct {
	dir string
	mu  sync.Mutex
}

// NewFileStore creates a directory-backed FileStore (creating dir if needed).
func NewFileStore(dir string) (*FileStore, error) {
	if strings.TrimSpace(dir) == "" {
		return nil, errors.New("checkpoint directory must be non-empty")
	}
	if err := os.MkdirAll(dir, 0o750); err != nil {
		return nil, fmt.Errorf("create checkpoint dir: %w", err)
	}
	return &FileStore{dir: dir}, nil
}

func (f *FileStore) pathFor(sessionID string) (string, error) {
	if sessionID == "" || strings.ContainsAny(sessionID, `/\`) || sessionID == "." || sessionID == ".." || strings.Contains(sessionID, "..") {
		return "", fmt.Errorf("%w: %q", ErrInvalidSessionID, sessionID)
	}
	for _, r := range sessionID {
		if !((r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' || r == '.') {
			return "", fmt.Errorf("%w: %q", ErrInvalidSessionID, sessionID)
		}
	}
	return filepath.Join(f.dir, sessionID+".json"), nil
}

func envelopeSHA(cp Checkpoint) (string, error) {
	canon, err := CanonicalJSON(CloneCheckpoint(cp))
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256([]byte(canon))
	return hex.EncodeToString(sum[:]), nil
}

func (f *FileStore) Save(ctx context.Context, cp Checkpoint) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	dst, err := f.pathFor(cp.SessionID)
	if err != nil {
		return err
	}
	cloned := CloneCheckpoint(cp)
	digest, err := envelopeSHA(cloned)
	if err != nil {
		return err
	}
	env := persistedEnvelope{
		Version:    1,
		SHA256:     digest,
		Checkpoint: cloned,
	}
	encoded, err := json.MarshalIndent(env, "", "  ")
	if err != nil {
		return fmt.Errorf("marshal checkpoint envelope: %w", err)
	}
	encoded = append(encoded, '\n')

	f.mu.Lock()
	defer f.mu.Unlock()

	tmp, err := os.CreateTemp(f.dir, cp.SessionID+".*.tmp")
	if err != nil {
		return fmt.Errorf("create checkpoint temp file: %w", err)
	}
	tmpPath := tmp.Name()
	cleanupTmp := true
	defer func() {
		if cleanupTmp {
			_ = os.Remove(tmpPath)
		}
	}()

	if _, err := tmp.Write(encoded); err != nil {
		_ = tmp.Close()
		return fmt.Errorf("write checkpoint temp file: %w", err)
	}
	if err := tmp.Sync(); err != nil {
		_ = tmp.Close()
		return fmt.Errorf("sync checkpoint temp file: %w", err)
	}
	if err := tmp.Close(); err != nil {
		return fmt.Errorf("close checkpoint temp file: %w", err)
	}
	if err := os.Rename(tmpPath, dst); err != nil {
		return fmt.Errorf("rename checkpoint file: %w", err)
	}
	cleanupTmp = false
	return nil
}

func (f *FileStore) Load(ctx context.Context, sessionID string) (Checkpoint, bool, error) {
	if err := ctx.Err(); err != nil {
		return Checkpoint{}, false, err
	}
	dst, err := f.pathFor(sessionID)
	if err != nil {
		return Checkpoint{}, false, err
	}
	f.mu.Lock()
	defer f.mu.Unlock()

	raw, err := os.ReadFile(dst)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return Checkpoint{}, false, nil
		}
		return Checkpoint{}, false, fmt.Errorf("read checkpoint file: %w", err)
	}
	var env persistedEnvelope
	if err := json.Unmarshal(raw, &env); err != nil {
		return Checkpoint{}, false, fmt.Errorf("%w: invalid json: %v", ErrIntegrityMismatch, err)
	}
	if env.Version != 1 || env.SHA256 == "" {
		return Checkpoint{}, false, fmt.Errorf("%w: unsupported envelope", ErrIntegrityMismatch)
	}
	actual, err := envelopeSHA(env.Checkpoint)
	if err != nil {
		return Checkpoint{}, false, err
	}
	if actual != env.SHA256 {
		return Checkpoint{}, false, fmt.Errorf("%w: expected %s got %s", ErrIntegrityMismatch, env.SHA256, actual)
	}
	return CloneCheckpoint(env.Checkpoint), true, nil
}

func (f *FileStore) Delete(ctx context.Context, sessionID string) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	dst, err := f.pathFor(sessionID)
	if err != nil {
		return err
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	if err := os.Remove(dst); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}

func (f *FileStore) List(ctx context.Context) ([]Checkpoint, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	f.mu.Lock()
	entries, err := os.ReadDir(f.dir)
	f.mu.Unlock()
	if err != nil {
		return nil, err
	}
	var ids []string
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		name := entry.Name()
		if strings.HasSuffix(name, ".json") {
			ids = append(ids, strings.TrimSuffix(name, ".json"))
		}
	}
	sort.Strings(ids)
	out := make([]Checkpoint, 0, len(ids))
	for _, id := range ids {
		cp, ok, err := f.Load(ctx, id)
		if err != nil {
			return nil, err
		}
		if ok {
			out = append(out, cp)
		}
	}
	return out, nil
}
