//go:build windows

package lease

import (
	"errors"
	"os"
	"syscall"
)

const (
	winErrAccessDenied     syscall.Errno = 5
	winErrSharingViolation syscall.Errno = 32
	winErrLockViolation    syscall.Errno = 33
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
		return errno == winErrSharingViolation || errno == winErrLockViolation || errno == winErrAccessDenied
	}
	return false
}
