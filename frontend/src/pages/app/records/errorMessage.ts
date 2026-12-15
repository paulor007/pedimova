import { ServiceError } from "../../../services/serviceCall";

/**
 * What a screen says about a failure: the message of the service, written
 * for the person, or a general one for a mistake of the code, whose cause
 * stays out of the screen.
 */
export function errorMessage(
  error: unknown,
  fallback = "Não foi possível carregar agora.",
): string {
  return error instanceof ServiceError ? error.message : fallback;
}
