package config

import "github.com/jackc/pgx/v5"

const forbiddenEnvSuffix = "DATABASE_URL"

var _ = pgx.ErrNoRows
