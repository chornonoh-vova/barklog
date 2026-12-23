import { getLogger } from "@logtape/logtape";
import {
  deletePushTickets,
  deleteStalePushDevice,
  listPushTickets,
  savePushTickets,
  type PushTicket,
  type schema,
} from "@repo/db";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { ExpoPushErrorReceipt, ExpoPushTicket } from "expo-server-sdk";

import { messageOf, RECEIPTS_PER_REQUEST, type PushClient } from "./expo.js";

const log = getLogger(["worker", "alerts"]);

const MINUTE = 60_000;
/** Expo's advice: a receipt may take this long to be ready, and is kept for about a day. */
const READY_AFTER = 15 * MINUTE;
const GONE_AFTER = 24 * 60 * MINUTE;

type Db = NodePgDatabase<typeof schema>;

/** Never throws: the notifications are already out, and a retry would send them twice. */
export async function recordTickets(
  db: Db,
  results: { token: string; ticket: ExpoPushTicket }[],
  sentAt: Date,
): Promise<void> {
  try {
    const accepted: { id: string; token: string }[] = [];

    for (const { token, ticket } of results) {
      if (ticket.status === "ok") accepted.push({ id: ticket.id, token });
      else await pruneIfUnregistered(db, { token, sentAt }, ticket);
    }
    await savePushTickets(db, accepted, sentAt);
  } catch (error) {
    log.warn("Saving push tickets failed: {message}", { message: messageOf(error) });
  }
}

/** Reads the receipts of earlier sends and deletes devices that no longer take notifications. */
export async function checkReceipts(deps: {
  db: Db;
  push: PushClient;
  now: () => Date;
}): Promise<{ checked: number; pruned: number }> {
  const { db, push } = deps;
  const now = deps.now().getTime();
  const tickets = await listPushTickets(db, new Date(now - READY_AFTER));
  const counts = { checked: 0, pruned: 0 };

  for (let start = 0; start < tickets.length; start += RECEIPTS_PER_REQUEST) {
    const batch = tickets.slice(start, start + RECEIPTS_PER_REQUEST);
    const receipts = await fetchReceipts(push, batch);
    const finished: string[] = [];

    for (const { id, token, createdAt } of batch) {
      const receipt = receipts[id];

      if (!receipt) {
        if (createdAt.getTime() <= now - GONE_AFTER) finished.push(id);
        continue;
      }

      finished.push(id);
      counts.checked += 1;
      if (receipt.status === "error") {
        const pruned = await pruneIfUnregistered(db, { token, sentAt: createdAt }, receipt);
        if (pruned) counts.pruned += 1;
      }
    }
    await deletePushTickets(db, finished);
  }

  if (tickets.length > 0) {
    log.info("Push receipts checked: {checked} read, {pruned} devices deleted.", counts);
  }
  return counts;
}

async function fetchReceipts(push: PushClient, tickets: PushTicket[]) {
  try {
    return await push.receipts(tickets.map(({ id }) => id));
  } catch (error) {
    log.warn("Fetching push receipts failed: {message}", { message: messageOf(error) });
    return {};
  }
}

async function pruneIfUnregistered(
  db: Db,
  { token, sentAt }: { token: string; sentAt: Date },
  error: ExpoPushErrorReceipt,
): Promise<boolean> {
  const code = error.details?.error;
  log.warn("Expo could not deliver a notification: {error}", { error: code ?? messageOf(error) });

  if (code !== "DeviceNotRegistered") return false;
  return deleteStalePushDevice(db, token, sentAt);
}
