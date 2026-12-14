package config

import (
	"fmt"
	"sort"
	"strings"
)

const forbiddenEnvSuffix = "DATABASE_URL"

// IsForbiddenEnvName reports whether an environment variable name violates the
// W12-F / §SEC28.2 ban on database connection variables in realtime-game.
func IsForbiddenEnvName(name string) bool {
	normalized := strings.ToUpper(strings.TrimSpace(name))
	return strings.HasSuffix(normalized, forbiddenEnvSuffix)
}

// FindForbiddenEnvVars scans KEY=VALUE environment entries and returns the
// sorted names of any forbidden variables.
func FindForbiddenEnvVars(environ []string) []string {
	var bad []string
	seen := make(map[string]struct{})
	for _, entry := range environ {
		key, _, ok := strings.Cut(entry, "=")
		if !ok {
			key = entry
		}
		if IsForbiddenEnvName(key) {
			if _, exists := seen[key]; !exists {
				seen[key] = struct{}{}
				bad = append(bad, key)
			}
		}
	}
	sort.Strings(bad)
	return bad
}

// RejectForbiddenEnv returns a startup error naming every forbidden env var
// present in environ.
func RejectForbiddenEnv(environ []string) error {
	bad := FindForbiddenEnvVars(environ)
	if len(bad) == 0 {
		return nil
	}
	return fmt.Errorf("forbidden database environment variable(s) present at startup: %s", strings.Join(bad, ", "))
}
