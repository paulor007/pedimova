/**
 * Answer of a business rule: the new value, or why it was refused. A refusal
 * is an expected answer (a person's choice that the rules forbid, an event
 * that arrived late), not an error; mistakes in the code still throw.
 */
export type RuleResult<Value, Refusal extends string> =
  | Readonly<{ ok: true; value: Value }>
  | Readonly<{ ok: false; refusal: Refusal }>;

export function accepted<Value>(value: Value): RuleResult<Value, never> {
  return { ok: true, value };
}

export function refused<Refusal extends string>(
  refusal: Refusal,
): RuleResult<never, Refusal> {
  return { ok: false, refusal };
}

/**
 * For code that only runs rules it knows to be valid, such as tests and the
 * demonstration data: there, a refusal is a mistake in the code.
 */
export function valueOrThrow<Value>(result: RuleResult<Value, string>): Value {
  if (!result.ok) {
    throw new Error(`Rule refused: ${result.refusal}`);
  }
  return result.value;
}

/**
 * RN23: a change made from an older version is refused, so the person can
 * look at the current data before trying again.
 */
export function checkVersion<Entity extends Readonly<{ version: number }>>(
  entity: Entity,
  expected: number,
): RuleResult<Entity, "VERSION_CONFLICT"> {
  return entity.version === expected
    ? accepted(entity)
    : refused("VERSION_CONFLICT");
}
