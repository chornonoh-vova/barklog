import {
  Expo,
  type ExpoPushMessage,
  type ExpoPushReceipt,
  type ExpoPushTicket,
} from "expo-server-sdk";

export const RECEIPTS_PER_REQUEST = Expo.pushNotificationReceiptChunkSizeLimit;

export interface PushClient {
  /** One ticket per message, in order. */
  send(messages: ExpoPushMessage[]): Promise<ExpoPushTicket[]>;
  /** By ticket id; one that is not ready yet is missing. Takes up to `RECEIPTS_PER_REQUEST`. */
  receipts(ids: string[]): Promise<Record<string, ExpoPushReceipt>>;
}

export function createPushClient(accessToken: string): PushClient {
  const expo = new Expo({ accessToken });

  return {
    send: (messages) => expo.sendPushNotificationsAsync(messages),
    receipts: (ids) => expo.getPushNotificationReceiptsAsync(ids),
  };
}

/** Expo quotes push tokens in its messages; they must stay out of the logs. */
export function messageOf(error: unknown): string {
  const { message } = error as { message: string };
  return message.replace(/Expo(nent)?PushToken\[[^\]]*\]/g, "[push token]");
}
