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

/* Copies the result into the caller's buffer: the flow never hands out a pointer to memory it does not own. */
static sam_status keep(const char *text, char *result, size_t size) {
  int written = snprintf(result, size, "%s", text);
  if (written >= 0 && (size_t)written < size) return SAM_OK;
  if (size > 0) result[0] = '\0';
  return SAM_ERR_TOO_LARGE;
}

sam_status flow_Triage(const sam_host *host, const char *reading, char *result, size_t result_size) {
  char prompt[TRIAGE_PROMPT_MAX];
  char answer[TRIAGE_ANSWER_MAX];
  Verdict verdict;

  /* set before anything can fail, so the caller never reads what was there */
  if (result_size > 0) result[0] = '\0';

  int written = snprintf(prompt, sizeof prompt, "Reading: %s", reading);
  if (written < 0 || (size_t)written >= sizeof prompt) return SAM_ERR_TOO_LARGE;

  answer[0] = '\0';
  sam_status status = host->use(host->context, "Sensor", prompt, VERDICT_SCHEMA, answer, sizeof answer);
  /* a host that forgets the terminator must not make the reader run past the buffer */
  answer[sizeof answer - 1] = '\0';
  if (status == SAM_OK) status = parse_verdict(answer, &verdict);
  if (status != SAM_OK) return keep("unknown", result, result_size);

  if (verdict.alarm) {
    if (host->approve == NULL || !host->approve(host->context, "Sound the alarm?", reading)) return SAM_ERR_DENIED;
    return keep(reading, result, result_size);
  }
  return keep("normal", result, result_size);
}
