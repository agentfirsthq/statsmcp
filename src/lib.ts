export class HttpError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 422 | 503,
    override readonly name: string,
    message: string,
  ) {
    super(message);
  }
}

export const DAY = 86_400_000;
