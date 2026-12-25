#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "sam_host.h"

sam_status flow_Triage(const sam_host *host, const char *reading, const char **result);

static sam_status fake_use(void *context, const char *agent, const char *prompt,
                           const char *schema, char *answer, size_t size) {
  (void)agent; (void)prompt; (void)schema;
  int written = snprintf(answer, size, "%s", (const char *)context);
  return written >= 0 && (size_t)written < size ? SAM_OK : SAM_ERR_TOO_LARGE;
}

int main(void) {
  char quiet[] = "{\"alarm\":false}", loud[] = "{\"alarm\":true}", junk[] = "maybe";
  const char *result = NULL;
  sam_host host = {quiet, fake_use, NULL};
  assert(flow_Triage(&host, "21C", &result) == SAM_OK && strcmp(result, "normal") == 0);
  host.context = loud;
  assert(flow_Triage(&host, "90C", &result) == SAM_ERR_DENIED);
  host.context = junk;
  assert(flow_Triage(&host, "?", &result) == SAM_OK && strcmp(result, "unknown") == 0);
  char big[400]; memset(big, 'x', sizeof big - 1); big[sizeof big - 1] = 0;
  assert(flow_Triage(&host, big, &result) == SAM_ERR_TOO_LARGE);
  puts("ok");
  return 0;
}
