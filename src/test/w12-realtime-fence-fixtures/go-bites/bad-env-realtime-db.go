package bad

import "os"

func BadEnv() string {
	return os.Getenv("REALTIME_GAME_DATABASE_URL")
}
