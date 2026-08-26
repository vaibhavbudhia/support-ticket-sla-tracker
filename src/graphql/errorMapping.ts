import { createGraphQLError } from "graphql-yoga";
import { AppError } from "../services/errors.js";

/**
 * Wraps a resolver body so that our known, expected business errors (AppError)
 * become proper GraphQL errors carrying a machine-readable `code` extension,
 * instead of turning into unhandled 500s. Anything else (a genuine bug) is
 * re-thrown as-is and picked up by Yoga's default error masking.
 */
export async function guarded<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof AppError) {
      throw createGraphQLError(error.message, { extensions: { code: error.code } });
    }
    throw error;
  }
}
