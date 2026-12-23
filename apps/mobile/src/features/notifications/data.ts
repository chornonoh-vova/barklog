import type { NotificationData } from "@repo/contracts";
import type { Notification } from "expo-notifications";

/** Comes from outside the app, so each value still needs checking. */
export type ReceivedData = Partial<Record<keyof NotificationData, unknown>>;

export const receivedData = ({ request }: Notification): ReceivedData => request.content.data ?? {};
