import { SOONEST } from "@/features/widgets/countdown-snapshot";
import { LANGUAGES, resources } from "@/lib/i18n/instance";

import { nameDefault } from "../../plugins/with-named-countdown-default";

const NAME = "Soonest upcoming";

describe("nameDefault", () => {
  it("replaces the raw default everywhere with its translated name", () => {
    const swift = `Option(name: "${NAME}", value: "${SOONEST}")\nreturn "${SOONEST}"`;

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
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { ios } = require(`../../locales/${language}.json`);

  expect(ios["Localizable.strings"]?.[NAME] ?? NAME).toBe(
    resources[language].app.widget.countdown.soonest,
  );
});
