/** An error whose message is safe and useful to show to the person using the app. */
export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

export const notFound = () =>
  new AppError(404, "This document doesn't exist, or you don't have access to it.");
