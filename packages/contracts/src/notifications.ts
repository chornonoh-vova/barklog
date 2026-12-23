/**
 * What the worker puts in a push notification and the app reads back. Installed
 * app versions keep the names they shipped with, so never rename a released one.
 */
export const NOTIFICATION_CATEGORIES = {
  /** Carries the "Start Playing" action. */
  releaseDay: "release-day",
  releaseUpdate: "release-update",
} as const;

export interface NotificationData {
  url: string;
  gameId: number;
  /** The Clerk id of the account it was sent to. */
  userId: string;
}
