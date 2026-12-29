// Config plugins are loaded by `expo prebuild` as CommonJS, before any bundler runs.
/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("fs");
const path = require("path");

const { withDangerousMod } = require("expo/config-plugins");

// iOS shows a widget setting's untouched default as its raw value, so a new
// Countdown widget would read "soonest" in every language. expo-widgets accepts
// only a Swift identifier there, so the generated source gets the translated name.
// Drop this once expo-widgets takes any string as a dynamic parameter's default.
//
// Must be listed BEFORE expo-widgets in app.json: the earliest-listed plugin's mod
// runs last, once the file exists.
const FILE = "ExpoWidgetsTarget/CountdownWidget.swift";
const RAW = '"soonest"';
const NAMED = 'String(localized: "Soonest upcoming")';

/** @param {string} swift */
function nameDefault(swift) {
  if (!swift.includes(RAW)) throw new Error(`${FILE} has no ${RAW} default to name`);
  return swift.replaceAll(RAW, NAMED);
}

/** @type {import("expo/config-plugins").ConfigPlugin} */
const withNamedCountdownDefault = (config) =>
  withDangerousMod(config, [
    "ios",
    (modConfig) => {
      const file = path.join(modConfig.modRequest.platformProjectRoot, FILE);
      fs.writeFileSync(file, nameDefault(fs.readFileSync(file, "utf8")));
      return modConfig;
    },
  ]);

module.exports = withNamedCountdownDefault;
module.exports.nameDefault = nameDefault;
