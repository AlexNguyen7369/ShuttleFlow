/** A business-rule failure with the HTTP status it maps to; the message is safe to show the user. */
export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export const invalidRequest = (message: string) => new ApiError(400, message);
export const malformedRequest = () => new ApiError(400, "Malformed request.");
export const invalidValue = (name: string) => new ApiError(400, `Invalid value for '${name}'.`);
export const unsupportedMediaType = () => new ApiError(415, "Unsupported Media Type");
export const unauthorized = (message = "Authentication is required.") => new ApiError(401, message);
export const forbidden = () => new ApiError(403, "You do not have permission to perform this action.");
export const notFound = (message: string) => new ApiError(404, message);
export const conflict = (message: string) => new ApiError(409, message);
export const bookingConflict = () => new ApiError(409, "Court is already booked.");
export const aiUnavailable = () =>
  new ApiError(503, "The AI assistant is unavailable right now. Please try again later.");

export const isBookingConflict = (error: unknown) =>
  error instanceof ApiError && error.message === "Court is already booked.";
