package gamecore

import "net/http"

func AttachCaller(req *http.Request) {
	req.Header.Set("x-service-caller", "realtime-game")
}
