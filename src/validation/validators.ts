import { validationError } from "../services/errors.js";

export function assertNonEmptyString(value: string, fieldName: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw validationError(`${fieldName} must not be empty.`);
  }
  return trimmed;
}

export function assertMaxLength(value: string, fieldName: string, max: number): string {
  if (value.length > max) {
    throw validationError(`${fieldName} must be at most ${max} characters.`);
  }
  return value;
}

export function assertValidEmail(value: string): string {
  const trimmed = value.trim().toLowerCase();
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailPattern.test(trimmed)) {
    throw validationError("A valid email address is required.");
  }
  return trimmed;
}

export function assertMinLength(value: string, fieldName: string, min: number): string {
  if (value.length < min) {
    throw validationError(`${fieldName} must be at least ${min} characters.`);
  }
  return value;
}
