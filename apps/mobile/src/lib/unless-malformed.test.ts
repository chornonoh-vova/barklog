import { unlessMalformed } from "@/lib/unless-malformed";

it("is null for a malformed date, and lets any other error through", () => {
  expect(unlessMalformed(() => "2027")).toBe("2027");
  expect(
    unlessMalformed(() => {
      throw new RangeError("bad date");
    }),
  ).toBeNull();
  expect(() =>
    unlessMalformed(() => {
      throw new TypeError("bug");
    }),
  ).toThrow(TypeError);
});
