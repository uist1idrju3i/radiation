#include <wasi/api.h>

__wasi_errno_t __wrap___wasi_fd_write(__wasi_fd_t fd, const __wasi_ciovec_t *iov,
                                     size_t iovcnt, size_t *nwritten) {
  (void)fd;
  (void)iov;
  (void)iovcnt;
  (void)nwritten;
  return __WASI_ERRNO_BADF;
}

__wasi_errno_t __wrap___wasi_fd_seek(__wasi_fd_t fd, __wasi_filedelta_t offset,
                                    __wasi_whence_t whence, __wasi_filesize_t *result) {
  (void)fd;
  (void)offset;
  (void)whence;
  (void)result;
  return __WASI_ERRNO_BADF;
}

__wasi_errno_t __wrap___wasi_fd_close(__wasi_fd_t fd) {
  (void)fd;
  return __WASI_ERRNO_BADF;
}
