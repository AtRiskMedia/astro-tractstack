// A booking trace id is a ULID: 26 characters of Crockford base32, as the checkout
// makes them. The booking proxies check it before building a backend path, because a
// value such as `..` or one with `/` or `?` would reach another backend route.
const TRACE_ID_PATTERN = /^[0-9A-HJKMNP-TV-Z]{26}$/;

export function isTraceId(value: unknown): value is string {
  return typeof value === 'string' && TRACE_ID_PATTERN.test(value);
}
