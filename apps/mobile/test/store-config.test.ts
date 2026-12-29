import { CONFIG, PUBLIC_REVIEW_FIELDS, readJson } from "../store/split-review.cjs";

// The repository is public: contact details and the demo sign-in belong in store.review.json.
it("keeps the App Review contact and demo sign-in out of store.config.json", () => {
  expect(Object.keys(readJson(CONFIG).apple.review).sort()).toEqual(PUBLIC_REVIEW_FIELDS);
});
