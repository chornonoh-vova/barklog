const expoPreset = require("jest-expo/ios/jest-preset");

// Packages that ship untranspiled ESM on top of the ones jest-expo already
// transforms. Each entry is a package the app imports that Jest's CommonJS
// runtime cannot load as published.
const ESM_PACKAGES = ["@formatjs", "@clerk"];

// Jest skips a file if any pattern matches, so another pattern cannot
// un-ignore these: they join the preset's own negative lookahead instead.
const [presetIgnore, ...otherIgnores] = expoPreset.transformIgnorePatterns;
const transformIgnore = presetIgnore.replace("(?!(", `(?!(${ESM_PACKAGES.join("|")}|`);
if (transformIgnore === presetIgnore) {
  throw new Error("jest-expo's transformIgnorePatterns changed shape; update ESM_PACKAGES' splice");
}

/** @type {import("jest").Config} */
module.exports = {
  // iOS, not the universal preset: the app ships only there, so `Platform.OS`
  // and `.ios.tsx` resolution match the device.
  preset: "jest-expo/ios",
  // A fixed path, so CI can keep the transform cache between runs: the
  // jest-expo, expo-router and React Native graph is slow to transform cold.
  cacheDirectory: "<rootDir>/node_modules/.cache/jest",
  // Call history resets per test, and `jest.spyOn` spies are restored, so a
  // spy (say, on `fetch` or `Alert.alert`) never outlives its test.
  clearMocks: true,
  restoreMocks: true,
  setupFiles: ["<rootDir>/test/env.ts"],
  setupFilesAfterEnv: ["<rootDir>/test/setup.ts"],
  moduleNameMapper: {
    // Mirrors the `@/*` paths in tsconfig.json so tests and source agree.
    "^@/assets/(.*)$": "<rootDir>/assets/$1",
    "^@test/(.*)$": "<rootDir>/test/$1",
    "^@/(.*)$": "<rootDir>/src/$1",
  },
  transformIgnorePatterns: [transformIgnore, ...otherIgnores],
  roots: ["<rootDir>/src", "<rootDir>/test"],
  testPathIgnorePatterns: [
    "/node_modules/",
    "<rootDir>/ios/",
    "<rootDir>/dist/",
    "<rootDir>/.expo/",
  ],
  collectCoverageFrom: [
    "src/**/*.{ts,tsx}",
    "!src/**/*.d.ts",
    "!src/**/*.test.{ts,tsx}",
    // The `'widget'` directive compiles the view to a string for the widget
    // extension's runtime, so Jest never runs it. Its data is covered through
    // the snapshots and links.ts; the drawing is a device check.
    "!src/features/widgets/backlog-widget.tsx",
    "!src/features/widgets/countdown-widget.tsx",
  ],
  coverageReporters: ["text-summary", "json-summary", "lcov"],
  // Set just under what the suite reaches (100% lines, ~98% branches), so a
  // real slip fails CI but one new defensive branch does not.
  coverageThreshold: {
    global: { statements: 95, lines: 95, functions: 95, branches: 90 },
  },
};
