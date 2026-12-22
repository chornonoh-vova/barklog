import { router } from "expo-router";

export function openReleaseAlert(gameId: number): void {
  router.push(`/release-alert/${gameId}`);
}
