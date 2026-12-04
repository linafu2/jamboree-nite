import { useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { BoardGameAction, BoardGameView, GameInfo, SafeUserInfo } from "@gamenite/shared";
import { LoginContext } from "../../../src/contexts/LoginContext.ts";
import type { GameSocket } from "../../../src/util/types.ts";
import GamePanel from "../../../src/components/GamePanel.tsx";
import JamboreeGame from "../../../src/games/JamboreeGame.tsx";
import JamboreeMiniGame from "../../../src/games/JamboreeMiniGame.tsx";

/** How the fake server answers a move that expects an acknowledgement */
export type AckMode = "ok" | "reject" | "timeout" | "silent";

type Listener = (...args: unknown[]) => void;

/** A recorded call to `emit` on the fake socket */
interface EmitRecord {
  event: string;
  payload: unknown;
}

/**
 * A stand-in for the Socket.IO client, so game components can be exercised without a server.
 * The page's own controls emit through it, and the test pushes server events with `trigger`.
 */
class FakeSocket {
  connected = true;
  ackMode: AckMode = "ok";
  emitted: EmitRecord[] = [];
  private _listeners = new Map<string, Set<Listener>>();

  on(event: string, listener: Listener) {
    const set = this._listeners.get(event) ?? new Set<Listener>();
    set.add(listener);
    this._listeners.set(event, set);
    return this;
  }

  off(event: string, listener: Listener) {
    this._listeners.get(event)?.delete(listener);
    return this;
  }

  listenerCount(event: string) {
    return this._listeners.get(event)?.size ?? 0;
  }

  trigger(event: string, ...args: unknown[]) {
    for (const listener of [...(this._listeners.get(event) ?? [])]) listener(...args);
  }

  emit(event: string, ...args: unknown[]) {
    this.emitted.push({ event, payload: args[0] });
    const ack = args.at(-1);
    if (typeof ack === "function") (ack as (accepted: boolean) => void)(this.ackMode !== "reject");
    return true;
  }

  timeout(_ms: number) {
    return {
      emit: (event: string, payload: unknown, ack: (error: Error | null, ok?: boolean) => void) => {
        this.emitted.push({ event, payload });
        if (this.ackMode === "timeout") ack(new Error("operation has timed out"));
        else if (this.ackMode === "reject") ack(null, false);
        else if (this.ackMode === "ok") ack(null, true);
      },
    };
  }

  get volatile() {
    return { timeout: (ms: number) => this.timeout(ms) };
  }
}

/**
 * Values the page cannot know ahead of time (clock times) are written as `{ $rel: ms }` and
 * become `Date.now() + ms` once they reach the page.
 */
function resolveRel(value: unknown, now: number): unknown {
  if (Array.isArray(value)) return value.map((item) => resolveRel(item, now));
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const record = value as Record<string, unknown>;
    if (typeof record.$rel === "number") return now + record.$rel;
    return Object.fromEntries(
      Object.entries(record).map(([key, item]) => [key, resolveRel(item, now)]),
    );
  }
  return value;
}

/** What the tests can drive from outside the page */
export interface CovApi {
  socket: FakeSocket;
  /** Moves made through `makeMove` of the directly mounted Jamboree components */
  moves: { action: BoardGameAction; acknowledged: boolean }[];
  /** `onPlayingChange` notifications from the panel */
  playing: boolean[];
  ackResult: boolean;
  trigger: (event: string, ...args: unknown[]) => void;
  setView: (view: unknown) => void;
  setAckMode: (mode: AckMode) => void;
  setConnected: (connected: boolean) => void;
  emitted: () => EmitRecord[];
}

declare global {
  interface Window {
    cov?: CovApi;
  }
}

let root: Root | null = null;
let setViewHook: ((view: BoardGameView) => void) | null = null;

function makeContainer() {
  root?.unmount();
  const container = document.createElement("div");
  container.style.cssText = "width:100%;height:100vh";
  document.body.replaceChildren(container);
  document.body.style.margin = "0";
  root = createRoot(container);
  return root;
}

function makeApi(socket: FakeSocket): CovApi {
  const api: CovApi = {
    socket,
    moves: [],
    playing: [],
    ackResult: true,
    trigger: (event, ...args) => {
      socket.trigger(event, ...(resolveRel(args, Date.now()) as unknown[]));
    },
    setView: (view) => setViewHook?.(resolveRel(view, Date.now()) as BoardGameView),
    setAckMode: (mode) => {
      socket.ackMode = mode;
    },
    setConnected: (connected) => {
      socket.connected = connected;
    },
    emitted: () => socket.emitted,
  };
  window.cov = api;
  return api;
}

/** Mounts a GamePanel (and so GameDispatch and useSocketsForGame) on a fake socket */
export function mountPanel(config: {
  game: GameInfo;
  user: SafeUserInfo;
  ackMode?: AckMode;
  connected?: boolean;
}) {
  const socket = new FakeSocket();
  socket.ackMode = config.ackMode ?? "ok";
  socket.connected = config.connected ?? true;
  const api = makeApi(socket);
  const game = resolveRel(config.game, Date.now()) as GameInfo;
  makeContainer().render(
    <LoginContext.Provider
      value={{
        socket: socket as unknown as GameSocket,
        user: config.user,
        pass: "pass",
        reset: () => {},
      }}
    >
      <GamePanel {...game} onPlayingChange={(playing) => api.playing.push(playing)} />
    </LoginContext.Provider>,
  );
}

function ViewHolder({
  initial,
  userPlayerIndex,
  isHost,
  players,
  miniGameOnly,
}: {
  initial: BoardGameView;
  userPlayerIndex: number;
  isHost: boolean;
  players: SafeUserInfo[];
  miniGameOnly: boolean;
}) {
  const [view, setView] = useState(initial);
  useEffect(() => {
    setViewHook = setView;
    return () => {
      setViewHook = null;
    };
  }, []);
  const makeMove = (action: BoardGameAction, acknowledge?: (accepted: boolean) => void) => {
    const api = window.cov!;
    api.moves.push({ action, acknowledged: !!acknowledge });
    acknowledge?.(api.ackResult);
  };
  return miniGameOnly ? (
    <JamboreeMiniGame
      view={view}
      players={players}
      userPlayerIndex={userPlayerIndex}
      makeMove={makeMove}
    />
  ) : (
    <JamboreeGame
      view={view}
      players={players}
      userPlayerIndex={userPlayerIndex}
      isHost={isHost}
      makeMove={makeMove}
    />
  );
}

/** Mounts JamboreeGame (or only its minigame) directly on a hand-made view */
export function mountBoard(config: {
  view: unknown;
  userPlayerIndex?: number;
  isHost?: boolean;
  players?: SafeUserInfo[];
  miniGameOnly?: boolean;
}) {
  makeApi(new FakeSocket());
  const view = resolveRel(config.view, Date.now()) as BoardGameView;
  makeContainer().render(
    <ViewHolder
      initial={view}
      userPlayerIndex={config.userPlayerIndex ?? 0}
      isHost={config.isHost ?? false}
      players={config.players ?? []}
      miniGameOnly={config.miniGameOnly ?? false}
    />,
  );
}
