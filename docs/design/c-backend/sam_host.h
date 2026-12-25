#ifndef SAM_HOST_H
#define SAM_HOST_H
#include <stdbool.h>
#include <stddef.h>

typedef enum {
  SAM_OK = 0,
  SAM_ERR_TRANSPORT,  /* the host could not reach the model or service */
  SAM_ERR_TOO_LARGE,  /* something did not fit its buffer */
  SAM_ERR_INVALID,    /* the answer did not match the schema */
  SAM_ERR_DENIED      /* a person or a policy said no */
} sam_status;

/* What the device provides. No global state: one struct per running flow. */
typedef struct {
  void *context;
  /* Writes a NUL-terminated answer of fewer than `size` bytes. */
  sam_status (*use)(void *context, const char *agent, const char *prompt,
                    const char *schema_json, char *answer, size_t size);
  /* NULL means nobody can answer, so every question is denied. */
  bool (*approve)(void *context, const char *message, const char *data);
} sam_host;

#endif
