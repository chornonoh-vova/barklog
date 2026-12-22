import app from "../../app.json";
import theme from "../../clerk-theme.json";
import { Brand } from "@/ui/theme";

it("gives Clerk's screens the brand tint in both appearances", () => {
  expect(theme.colors.primary).toBe(Brand.tint);
  expect(theme.darkColors.primary).toBe(Brand.tint);
});

// The plugin only warns when the file is missing.
it("is the file the config plugin reads", () => {
  expect(app.expo.plugins).toContainEqual([
    "@clerk/expo-native-components",
    { theme: "./clerk-theme.json" },
  ]);
});
