import { Expo, type ExpoPushMessage, type ExpoPushTicket } from "expo-server-sdk";

export interface PushClient {
  /** One ticket per message, in order. */
  send(messages: ExpoPushMessage[]): Promise<ExpoPushTicket[]>;
}

export function createPushClient(accessToken: string): PushClient {
  const expo = new Expo({ accessToken });

  return { send: (messages) => expo.sendPushNotificationsAsync(messages) };
}
