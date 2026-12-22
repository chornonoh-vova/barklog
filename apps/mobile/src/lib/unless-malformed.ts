/** `@repo/release-dates` throws a `RangeError` on a malformed date, which would break a render. */
export function unlessMalformed<T>(read: () => T): T | null {
  try {
    return read();
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return null;
  }
}
