import { LANGUAGES, resources } from "@/lib/i18n/instance";

import { nameDefault } from "../../plugins/with-named-countdown-default";

/* eslint-disable @typescript-eslint/no-require-imports */
type Named = { name: string };

const { plugins } = require("../../app.json").expo;
const [, { widgets }] = plugins.find(([name]: string) => name === "expo-widgets");
const countdown = widgets.find(({ name }: Named) => name === "CountdownWidget");
const [{ name: NAME, value: RAW }] = countdown.ios.configuration.parameters.game.values;

describe("nameDefault", () => {
  it("replaces the raw default everywhere with its translated name", () => {
    const swift = `Option(name: "${NAME}", value: "${RAW}")\nreturn "${RAW}"`;

    expect(nameDefault(swift)).toBe(
      `Option(name: "${NAME}", value: String(localized: "${NAME}"))\nreturn String(localized: "${NAME}")`,
    );
  });

  it("stops the prebuild when expo-widgets no longer generates that default", () => {
    expect(() => nameDefault("struct CountdownWidget {}")).toThrow("CountdownWidget.swift");
  });
});

// The saved default is ticked in the picker only if both spell it the same.
it.each(LANGUAGES)("the native and app names of the default agree in %s", (language) => {
  const { ios } = require(`../../locales/${language}.json`);

  expect(ios["Localizable.strings"]?.[NAME] ?? NAME).toBe(
    resources[language].app.widget.countdown.soonest,
  );
});
