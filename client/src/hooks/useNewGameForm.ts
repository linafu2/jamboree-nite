import type {
  BoardGameBotCount,
  BoardGameRoundCount,
  GameCreatePayload,
  GameKey,
} from "@gamenite/shared";
import { type ChangeEvent, type SubmitEvent, useState } from "react";
import useAuth from "./useAuth.ts";
import { useNavigate } from "react-router-dom";
import { createGame } from "../services/gameService.ts";

/**
 * Custom hook to manage game creation form logic
 * @throws if outside a LoginContext
 * @returns an object containing
 *  - Form value `gameKey`
 *  - Possibly-null error message `err`
 *  - Form handlers `handleInputChange` and `handleSubmit`
 */
export default function useNewGameForm() {
  const [gameKey, setGameKey] = useState<GameKey | "">("");
  const [rounds, setRounds] = useState<BoardGameRoundCount>(5);
  const [botCount, setBotCount] = useState<BoardGameBotCount>(0);
  const [err, setErr] = useState<string | null>(null);
  const auth = useAuth();
  const navigate = useNavigate();

  const handleInputChange = (e: ChangeEvent<HTMLSelectElement>) => {
    setErr(null);

    // type assertion is safe because NewGame.tsx only allows selection of
    // valid game keys
    setGameKey(e.target.value as GameKey | "");
  };

  const handleRoundsChange = (e: ChangeEvent<HTMLSelectElement>) => {
    setRounds(Number(e.target.value) as BoardGameRoundCount);
  };

  const handleBotCountChange = (e: ChangeEvent<HTMLSelectElement>) => {
    setBotCount(Number(e.target.value));
  };

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (gameKey === "") {
      setErr("Please select a game");
      return;
    }
    setErr(null);
    try {
      const payload: GameCreatePayload =
        gameKey === "jamboree" || gameKey === "jamboreeDummy"
          ? {
              type: gameKey,
              lobby: {
                rounds,
                boardLayoutId: "classic",
                characterIds: [null, null, null, null],
                botCount,
              },
            }
          : gameKey;
      const game = await createGame(auth, payload);
      await navigate(`/game/${game.gameId}`);
    } catch (err) {
      setErr(`${err}`);
    }
  };

  return {
    gameKey,
    rounds,
    botCount,
    err,
    handleInputChange,
    handleRoundsChange,
    handleBotCountChange,
    handleSubmit,
  };
}
