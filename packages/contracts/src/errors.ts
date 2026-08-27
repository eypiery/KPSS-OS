/**
 * @fileoverview Standard cross-service error contracts.
 * Conforms to RFC 7807 (Problem Details for HTTP APIs) principles.
 */

export type ErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "UNPROCESSABLE_ENTITY"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "SERVICE_UNAVAILABLE"
  | "GATEWAY_TIMEOUT";

export interface ErrorDetail {
  field?: string;
  message: string;
  code?: string;
}

export interface ServiceErrorResponse {
  success: false;
  error: {
    code: ErrorCode;
    message: string;
    statusCode: number;
    details?: ErrorDetail[];
    requestId?: string;
    timestamp: string;
  };
}

export class ServiceError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: ErrorDetail[];
  public readonly requestId?: string;
  public readonly isOperational: boolean;

  constructor(options: {
    code: ErrorCode;
    message: string;
    statusCode: number;
    details?: ErrorDetail[];
    requestId?: string;
    isOperational?: boolean;
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = "ServiceError";
    this.code = options.code;
    this.statusCode = options.statusCode;
    this.details = options.details;
    this.requestId = options.requestId;
    this.isOperational = options.isOperational ?? true;

    // Maintain proper prototype chain
    Object.setPrototypeOf(this, ServiceError.prototype);
  }

  public toJSON(): ServiceErrorResponse {
    return {
      success: false,
      error: {
        code: this.code,
        message: this.message,
        statusCode: this.statusCode,
        details: this.details,
        requestId: this.requestId,
        timestamp: new Date().toISOString(),
      },
    };
  }
}

export function isServiceError(error: unknown): error is ServiceError {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name: string }).name === "ServiceError" &&
    "code" in error &&
    "statusCode" in error
  );
}

export function createBadRequestError(
  message: string,
  detailsOrRequestId?: ErrorDetail[] | string,
  maybeRequestId?: string
): ServiceError {
  let details: ErrorDetail[] | undefined;
  let requestId: string | undefined;

  if (typeof detailsOrRequestId === "string") {
    requestId = detailsOrRequestId;
  } else {
    details = detailsOrRequestId;
    requestId = maybeRequestId;
  }

  return new ServiceError({
    code: "BAD_REQUEST",
    message,
    statusCode: 400,
    details,
    requestId,
  });
}

export function createUnauthorizedError(message = "Unauthorized: Missing or invalid token", requestId?: string): ServiceError {
  return new ServiceError({
    code: "UNAUTHORIZED",
    message,
    statusCode: 401,
    requestId,
  });
}

export function createForbiddenError(message = "Forbidden: Insufficient permissions", requestId?: string): ServiceError {
  return new ServiceError({
    code: "FORBIDDEN",
    message,
    statusCode: 403,
    requestId,
  });
}

export function createNotFoundError(message: string, requestId?: string): ServiceError {
  return new ServiceError({
    code: "NOT_FOUND",
    message,
    statusCode: 404,
    requestId,
  });
}

export function createConflictError(message: string, requestId?: string): ServiceError {
  return new ServiceError({
    code: "CONFLICT",
    message,
    statusCode: 409,
    requestId,
  });
}

export function createServiceUnavailableError(
  message = "Service temporarily unavailable",
  requestId?: string
): ServiceError {
  return new ServiceError({
    code: "SERVICE_UNAVAILABLE",
    message,
    statusCode: 503,
    requestId,
  });
}
