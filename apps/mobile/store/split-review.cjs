const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const CONFIG = path.join(root, "store.config.json");
const REVIEW = path.join(root, "store.review.json");

/** Only these review fields may be in the public store.config.json. */
const PUBLIC_REVIEW_FIELDS = ["demoRequired", "notes"];

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const writeJson = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

// `eas metadata:pull` writes the review contact and demo sign-in into store.config.json.
function splitReview() {
  const config = readJson(CONFIG);
  const entries = Object.entries(config.apple.review ?? {});
  const isPublic = ([field]) => PUBLIC_REVIEW_FIELDS.includes(field);
  const contact = Object.fromEntries(entries.filter((entry) => !isPublic(entry)));

  if (Object.keys(contact).length === 0) return;

  const saved = fs.existsSync(REVIEW) ? readJson(REVIEW) : {};
  writeJson(REVIEW, { ...saved, ...contact });
  config.apple.review = Object.fromEntries(entries.filter(isPublic));
  writeJson(CONFIG, config);
}

module.exports = { CONFIG, PUBLIC_REVIEW_FIELDS, REVIEW, readJson };

if (require.main === module) splitReview();
