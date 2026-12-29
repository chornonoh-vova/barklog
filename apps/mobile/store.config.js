const fs = require("node:fs");

const { CONFIG, REVIEW, readJson } = require("./store/split-review.cjs");

/** The public listing plus the App Review contact and demo sign-in, which stay out of git. */
module.exports = () => {
  if (!fs.existsSync(REVIEW)) {
    throw new Error(
      "store.review.json is missing. Create it with `pnpm --filter mobile store:pull`.",
    );
  }

  const config = readJson(CONFIG);
  return {
    ...config,
    apple: { ...config.apple, review: { ...config.apple.review, ...readJson(REVIEW) } },
  };
};
