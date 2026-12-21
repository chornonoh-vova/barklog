import { useTranslation } from "react-i18next";

import { GameShelf } from "@/features/game/game-shelf";
import { useGameExpansions, useSimilarGames } from "@/lib/api/hooks";

type ShelfProps = { gameId: number; onPressGame: (id: number) => void };

export function SimilarGames({ gameId, onPressGame }: ShelfProps) {
  const similar = useSimilarGames(gameId);
  const { t } = useTranslation();

  return (
    <GameShelf
      title={t("game.similarGames")}
      items={similar.data?.items ?? []}
      onPressGame={onPressGame}
    />
  );
}

/** The game's DLC and expansions, oldest first. */
export function Expansions({ gameId, onPressGame }: ShelfProps) {
  const expansions = useGameExpansions(gameId);
  const { t } = useTranslation();

  return (
    <GameShelf
      title={t("game.expansions")}
      items={expansions.data?.items ?? []}
      onPressGame={onPressGame}
    />
  );
}
