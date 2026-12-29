import { BACKLOG_STATUSES } from "@repo/contracts";

import { statusLabel, statusSymbol } from "@/lib/status";

describe("statusLabel", () => {
  it("titlecases every status", () => {
    expect(statusLabel("waiting")).toBe("Waiting");
    expect(statusLabel("playing")).toBe("Playing");
    expect(statusLabel("completed")).toBe("Completed");
    expect(statusLabel("abandoned")).toBe("Abandoned");
  });

  it("has a label for every status in the enum", () => {
    for (const status of BACKLOG_STATUSES) {
      expect(statusLabel(status)).not.toBe("");
    }
  });
});

describe("statusSymbol", () => {
  it("pins the symbol for each status", () => {
    expect(statusSymbol("waiting")).toBe("clock");
    expect(statusSymbol("playing")).toBe("gamecontroller");
    expect(statusSymbol("completed")).toBe("checkmark.seal");
    expect(statusSymbol("abandoned")).toBe("xmark.bin");
  });

  it("gives every status in the enum its own symbol", () => {
    const symbols = BACKLOG_STATUSES.map((status) => statusSymbol(status));

    expect(new Set(symbols).size).toBe(symbols.length);
    expect(symbols).not.toContain("plus");
  });
});
