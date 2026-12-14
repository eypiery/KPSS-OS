package config

const forbiddenEnvSuffix = "DATABASE_URL"

func IsForbiddenEnvName(name string) bool {
	return len(name) >= len(forbiddenEnvSuffix) && name[len(name)-len(forbiddenEnvSuffix):] == forbiddenEnvSuffix
}
