/**
 * Maximum retries the runtime performs for one provider request.
 *
 * @remarks
 * An agent's `retries` is clamped to this value, so declaring more has no
 * effect. The analyzer warns about the mismatch instead of letting the
 * declaration silently disagree with behavior.
 */
export const RETRY_LIMIT = 5;
