import type { BacklogListItemWire, BacklogStatus } from "@repo/contracts";

import type { CalendarDay } from "@repo/release-dates";

import { useBacklogEntry } from "@/lib/api/hooks";
import { GameRow, type GameRowVariant } from "@/components/game-row";
import { BacklogRowMenu } from "@/features/backlog/backlog-row-menu";
import { confirmRemove } from "@/features/game/confirm-remove";
import { rowSubtitle, rowSubtitleSpoken } from "@/features/game/format";
import { shareGame } from "@/features/game/share-game";
import { alertState } from "@/features/release-alerts/alert-state";
import { openReleaseAlert } from "@/features/release-alerts/open-release-alert";

/**
 * A Home row with the backlog's own menu. A status pick is a move: the
 * rating stays, and the slot check runs in `useBacklogEntry`.
 */
export function BacklogGameRow({
  entry,
  variant,
  subtitleLines,
  today,
  onPress,
}: {
  entry: BacklogListItemWire;
  variant: GameRowVariant;
  subtitleLines: number;
  today: CalendarDay;
  onPress: (id: number) => void;
}) {
  const { move, remove, setReleaseAlert } = useBacklogEntry(entry.gameId);

  const alert = alertState(entry.game, entry.releaseAlert, today);
  const alertOn = alert?.on === true;

  const setStatus = (next: BacklogStatus) => {
    if (next === entry.status) return;

    move(next);
  };

  const askRemove = () => confirmRemove(entry.game.name, { alertOn, onConfirm: remove });

  return (
    <GameRow
      id={entry.gameId}
      title={entry.game.name}
      subtitle={rowSubtitle(entry)}
      spokenSubtitle={rowSubtitleSpoken(entry, alertOn)}
      subtitleSymbol={alertOn ? "bell.fill" : undefined}
      coverImageId={entry.game.coverImageId}
      variant={variant}
      subtitleLines={subtitleLines}
      onPress={onPress}
      menu={
        <BacklogRowMenu
          name={entry.game.name}
          status={entry.status}
          alert={alert}
          onStatus={setStatus}
          onEditAlert={() => openReleaseAlert(entry.gameId)}
          onTurnOffAlert={() => void setReleaseAlert(false)}
          onShare={() => shareGame(entry.game)}
          onRemove={askRemove}
        />
      }
    />
  );
}
