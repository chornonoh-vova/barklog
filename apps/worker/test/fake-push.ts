import type { ExpoPushMessage, ExpoPushReceipt, ExpoPushTicket } from "expo-server-sdk";

export const unregistered = {
  status: "error",
  message: '"ExponentPushToken[secret]" is not a registered push notification recipient',
  details: { error: "DeviceNotRegistered" },
} as const satisfies ExpoPushTicket;

export const rateLimited = {
  status: "error",
  message: "Rate exceeded for ExponentPushToken[secret]",
  details: { error: "MessageRateExceeded" },
} as const satisfies ExpoPushTicket;

type Answer = typeof unregistered | typeof rateLimited | Error | void;

let tickets = 0;

/** Accepts everything unless `respond` says otherwise; has no receipts unless given some. */
export function fakePush(
  respond?: (message: ExpoPushMessage) => Answer | Promise<void>,
  receipts: (ids: string[]) => Record<string, ExpoPushReceipt> = () => ({}),
) {
  const sent: ExpoPushMessage[] = [];
  const asked: string[][] = [];

  return {
    sent,
    asked,
    bodies: () => sent.map(({ title, body }) => `${title}: ${body}`),
    send: async (messages: ExpoPushMessage[]) => {
      sent.push(...messages);
      const answers: ExpoPushTicket[] = [];
      for (const message of messages) {
        const answer = await respond?.(message);
        if (answer instanceof Error) throw answer;
        answers.push(answer ?? { status: "ok", id: `ticket-${++tickets}` });
      }
      return answers;
    },
    receipts: async (ids: string[]) => {
      asked.push(ids);
      return receipts(ids);
    },
  };
}
