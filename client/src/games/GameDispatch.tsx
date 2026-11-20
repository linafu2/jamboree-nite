import type { SafeUserInfo, TaggedGameView } from "@gamenite/shared";
import NimGame from "./NimGame.tsx";
import GuessGame from "./GuessGame.tsx";
import JamboreeGame from "./JamboreeGame.tsx";
import JamboreeDummyGame from "./JamboreeDummyGame.tsx";
import type { JSX } from "react";
import useLoginContext from "../hooks/useLoginContext.ts";
import useAuth from "../hooks/useAuth.ts";

interface GameDispatchProps {
  userPlayerIndex: number;
  players: SafeUserInfo[];
  gameId: string;
  view: TaggedGameView;
  isHost: boolean;
}

export default function GameDispatch({
  userPlayerIndex,
  gameId,
  players,
  view,
  isHost,
}: GameDispatchProps): JSX.Element {
  const { socket } = useLoginContext();
  const auth = useAuth();

  function makeMove(move: unknown, acknowledge?: (accepted: boolean) => void) {
    if (!acknowledge) {
      socket.emit("gameMakeMove", { auth, payload: { gameId, move } }, (accepted) => {
        // eslint-disable-next-line no-console -- rejected moves need an explicit error
        if (!accepted) console.error("Game move was rejected by the server");
      });
      return;
    }
    if (!socket.connected) {
      // eslint-disable-next-line no-console -- report that movement cannot be sent
      console.error("Cannot send movement: game connection is offline");
      acknowledge(false);
      return;
    }
    socket.volatile
      .timeout(1500)
      .emit("gameMakeMove", { auth, payload: { gameId, move } }, (error, accepted) => {
        // eslint-disable-next-line no-console -- report connection failures
        if (error) console.error("Movement was not acknowledged", error);
        // eslint-disable-next-line no-console -- report rejected moves
        else if (!accepted) console.error("Movement was rejected by the server");
        acknowledge(!error && accepted);
      });
  }

  const childProps = { userPlayerIndex, players, makeMove };
  switch (view.type) {
    case "nim":
      return <NimGame {...{ ...childProps, view: view.view }} />;
    case "guess":
      return <GuessGame {...{ ...childProps, view: view.view }} />;
    case "jamboree":
      return <JamboreeGame {...{ ...childProps, view: view.view, isHost }} />;
    case "jamboreeDummy":
      return <JamboreeDummyGame {...{ ...childProps, view: view.view }} />;
  }
}
