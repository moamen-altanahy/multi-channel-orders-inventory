// The request and response the app hands around, in one place outside api/ so the compiled output
// of api/ stays exactly the deployed routes and nothing else.
import type { IncomingMessage, ServerResponse } from 'node:http';

// The host's runtime adds these helpers to the response; the local server adds the same ones, so a
// handler is written once against this shape.
export interface ApiResponse extends ServerResponse {
  status(code: number): ApiResponse;
  json(body: unknown): ApiResponse;
  send(body: unknown): ApiResponse;
}

export interface ApiRequest extends IncomingMessage {
  query?: Record<string, string>;
  body?: unknown;
}
