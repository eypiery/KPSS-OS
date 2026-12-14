package bad

import "net/http"

func AttachBadCaller(req *http.Request) {
	req.Header.Set("x-service-caller", "core")
}
