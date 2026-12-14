package bad

import "os"

func ReadDB() string {
	return os.Getenv("GAME_DATABASE_URL")
}
