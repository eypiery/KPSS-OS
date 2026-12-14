//go:build !windows

package lease

import (
	"errors"
	"os"
	"syscall"
)

func isTransientSharingOrAccessError(err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, ErrSharingViolation) || errors.Is(err, os.ErrPermission) {
		return true
	}
	var errno syscall.Errno
	if errors.As(err, &errno) {
		return errno == syscall.EACCES || errno == syscall.EAGAIN || errno == syscall.EBUSY
	}
	return false
}
