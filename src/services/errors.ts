export type ErrorCode =
  | "VALIDATION_ERROR"
  | "TICKET_NOT_FOUND"
  | "USER_NOT_FOUND"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "INVALID_STATUS_TRANSITION"
  | "INVALID_PRIORITY"
  | "INVALID_COMMENT"
  | "INVALID_CREDENTIALS"
  | "EMAIL_ALREADY_REGISTERED";

export class AppError extends Error {
  public readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
  }
}

export function validationError(message: string): AppError {
  return new AppError("VALIDATION_ERROR", message);
}

export function ticketNotFound(ticketId: string): AppError {
  return new AppError("TICKET_NOT_FOUND", `Ticket ${ticketId} was not found.`);
}

export function userNotFound(userId: string): AppError {
  return new AppError("USER_NOT_FOUND", `User ${userId} was not found.`);
}

export function unauthorized(): AppError {
  return new AppError("UNAUTHORIZED", "You must be logged in to perform this action.");
}

export function forbidden(message = "You are not allowed to perform this action."): AppError {
  return new AppError("FORBIDDEN", message);
}

export function invalidStatusTransition(from: string, to: string): AppError {
  return new AppError(
    "INVALID_STATUS_TRANSITION",
    `Ticket cannot transition from ${from} to ${to}.`,
  );
}
