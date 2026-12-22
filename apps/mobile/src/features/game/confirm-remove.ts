import { Alert } from "react-native";

import { i18n } from "@/lib/i18n/instance";

export function removeConfirmCopy(name: string, alertOn: boolean) {
  return {
    title: i18n.t("game.removeTitle", { name }),
    message: i18n.t(alertOn ? "game.removeMessageWithAlert" : "game.removeMessage"),
    confirm: i18n.t("game.removeConfirm"),
    cancel: i18n.t("common.cancel"),
  };
}

/**
 * The one path to removing a game — the toolbar and the row menu both come
 * through here, so they both confirm. Undo was rejected: iOS has no system
 * toast to host it.
 */
export function confirmRemove(
  gameName: string,
  { alertOn, onConfirm }: { alertOn: boolean; onConfirm: () => void },
): void {
  const copy = removeConfirmCopy(gameName, alertOn);

  Alert.alert(copy.title, copy.message, [
    { text: copy.cancel, style: "cancel" },
    { text: copy.confirm, style: "destructive", onPress: onConfirm },
  ]);
}
