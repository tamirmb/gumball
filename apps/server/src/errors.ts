import type { ContentfulStatusCode } from "hono/utils/http-status";

/** An expected failure, sent to the client as `{ "error": code }`. */
export class RequestError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
  ) {
    super(code);
  }
}

export const forbidden = () => new RequestError(403, "forbidden");
export const notFound = () => new RequestError(404, "not_found");
