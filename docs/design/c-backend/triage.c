/* What `sam build --target c` would write for:
 *
 *   flow Triage(reading: string) {
 *     let verdict = use Sensor<Verdict>(`Reading: ${reading}`)
 *     if (!verdict.ok) { return "unknown" }
 *     if (verdict.value.alarm) { return approve "Sound the alarm?" (reading) }
 *     return "normal"
 *   }
 */
#include <stdio.h>
#include <string.h>
#include "sam_host.h"

#define TRIAGE_PROMPT_MAX 256
#define TRIAGE_ANSWER_MAX 128

typedef struct { bool alarm; } Verdict;

static const char VERDICT_SCHEMA[] =
    "{\"type\":\"object\",\"properties\":{\"alarm\":{\"type\":\"boolean\"}},\"required\":[\"alarm\"]}";

/* A real backend generates this on a JSON tokenizer; it accepts only the exact shape. */
static sam_status parse_verdict(const char *json, Verdict *out) {
  if (strcmp(json, "{\"alarm\":true}") == 0) { out->alarm = true; return SAM_OK; }
  if (strcmp(json, "{\"alarm\":false}") == 0) { out->alarm = false; return SAM_OK; }
  return SAM_ERR_INVALID;
}

sam_status flow_Triage(const sam_host *host, const char *reading, const char **result) {
  char prompt[TRIAGE_PROMPT_MAX];
  char answer[TRIAGE_ANSWER_MAX];
  Verdict verdict;

  int written = snprintf(prompt, sizeof prompt, "Reading: %s", reading);
  if (written < 0 || (size_t)written >= sizeof prompt) return SAM_ERR_TOO_LARGE;

  sam_status status = host->use(host->context, "Sensor", prompt, VERDICT_SCHEMA, answer, sizeof answer);
  if (status == SAM_OK) status = parse_verdict(answer, &verdict);
  if (status != SAM_OK) { *result = "unknown"; return SAM_OK; }

  if (verdict.alarm) {
    if (host->approve == NULL || !host->approve(host->context, "Sound the alarm?", reading)) return SAM_ERR_DENIED;
    *result = reading;
    return SAM_OK;
  }
  *result = "normal";
  return SAM_OK;
}
