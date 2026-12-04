import { useContext, useEffect, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { ConversationSummary, SafeUserInfo, TournamentInfo } from "@gamenite/shared";
import { LoginContext } from "../../../src/contexts/LoginContext.ts";
import { TimeContext } from "../../../src/contexts/TimeContext.tsx";
import { ViewerThemeContext } from "../../../src/contexts/ViewerThemeContext.ts";
import AwardCeremonyLink from "../../../src/components/AwardCeremonyLink.tsx";
import useConversations from "../../../src/hooks/useConversations.ts";
import useInvitePicker, { type InvitePicker } from "../../../src/hooks/useInvitePicker.ts";
import useMessageTime from "../../../src/hooks/useMessageTime.ts";
import useNewThreadForm from "../../../src/hooks/useNewThreadForm.ts";
import usePresenceActive from "../../../src/hooks/usePresenceActive.ts";
import useSocketsForChat from "../../../src/hooks/useSocketsForChat.ts";
import useTournamentList from "../../../src/hooks/useTournamentList.ts";
import type { GameSocket } from "../../../src/util/types.ts";

type Listener = (...args: unknown[]) => void;

/** A recorded call to `emit` on the fake socket */
interface EmitRecord {
  event: string;
  payload: unknown;
}

/**
 * A stand-in for the Socket.IO client. With `leaky`, taking a listener off the
 * chat events does nothing, as if the page had forgotten to.
 */
class FakeSocket {
  emitted: EmitRecord[] = [];
  leaky = false;
  private _listeners = new Map<string, Set<Listener>>();

  on(event: string, listener: Listener) {
    const set = this._listeners.get(event) ?? new Set<Listener>();
    set.add(listener);
    this._listeners.set(event, set);
    return this;
  }

  off(event: string, listener: Listener) {
    if (
      this.leaky &&
      (event === "chatNewMessage" || event === "chatMessageUpdated" || event === "chatUserJoined")
    ) {
      return this;
    }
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
    return true;
  }
}

/** What the tests can drive from outside the page */
export interface CovLastApi {
  socket: FakeSocket;
  picker?: InvitePicker;
  form?: ReturnType<typeof useNewThreadForm>;
  trigger: (event: string, ...args: unknown[]) => void;
  emitted: () => EmitRecord[];
  listenerCount: (event: string) => number;
  rerender: (props: Record<string, unknown>) => void;
}

declare global {
  interface Window {
    covLast?: CovLastApi;
  }
}

const viewer: SafeUserInfo = {
  username: "cov-viewer",
  display: "Cov Viewer",
  createdAt: new Date(),
};

let root: Root | null = null;

/** Replaces the page with an empty container, and makes the API for a new probe */
function start(leaky = false) {
  root?.unmount();
  const container = document.createElement("div");
  document.body.replaceChildren(container);
  root = createRoot(container);
  const socket = new FakeSocket();
  socket.leaky = leaky;
  const api: CovLastApi = {
    socket,
    trigger: (event, ...args) => socket.trigger(event, ...args),
    emitted: () => socket.emitted,
    listenerCount: (event) => socket.listenerCount(event),
    rerender: () => {},
  };
  window.covLast = api;
  return { root, api, socket };
}

/** Puts the probe inside a login context that uses the fake socket */
function withLogin(socket: FakeSocket, children: ReactNode) {
  return (
    <LoginContext.Provider
      value={{
        socket: socket as unknown as GameSocket,
        user: viewer,
        pass: "cov-pass",
        reset: () => {},
      }}
    >
      {children}
    </LoginContext.Provider>
  );
}

/** Uses the viewer theme with no provider around it, so it gets the default */
function ThemeProbe() {
  const { theme, setTheme } = useContext(ViewerThemeContext);
  return (
    <div>
      <output aria-label="Theme">{theme ?? "default"}</output>
      <button type="button" onClick={() => setTheme("neon")}>
        Pick neon
      </button>
    </div>
  );
}

/** Mounts something that reads the viewer theme outside of the app's provider */
export function mountTheme() {
  start().root.render(<ThemeProbe />);
}

function TimeProbe({ now, twoDaysAgo }: { now: Date; twoDaysAgo: Date }) {
  const formatTime = useMessageTime();
  return (
    <div>
      <output aria-label="Just now">{formatTime(now)}</output>
      <output aria-label="Two days ago">{formatTime(twoDaysAgo)}</output>
    </div>
  );
}

/** Mounts message times with a time context that holds no time at all */
export function mountTime(provided: "none" | "fixed") {
  const fixed = new Date(2020, 5, 15, 12, 0, 0);
  start().root.render(
    <TimeContext.Provider value={provided === "none" ? (null as unknown as Date) : fixed}>
      <TimeProbe now={new Date()} twoDaysAgo={new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)} />
    </TimeContext.Provider>,
  );
}

/**
 * Mounts the award ceremony button inside a router, with a stand-in ceremony
 * page, for a tournament whose schedule has finished or is still being played
 */
export function mountAwardLink(state: "finished" | "playing") {
  const tournament = {
    tournamentId: "cov-tournament",
    tournamentName: "Cov Cup",
    schedule: { done: state === "finished" },
  } as unknown as TournamentInfo;
  start().root.render(
    <MemoryRouter>
      <AwardCeremonyLink tournament={tournament} />
      <Routes>
        <Route path="/" element={<p>Tournament page</p>} />
        <Route path="/tournament/:id/ceremony" element={<p>Ceremony page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

function ChatProbe({ chatId, showJoins }: { chatId: string; showJoins?: boolean }) {
  // An undefined `showJoins` is the same as leaving the argument out
  const { messages } = useSocketsForChat(chatId, showJoins);
  return (
    <div>
      <output aria-label="State">
        {messages === null ? "loading" : `${messages.length} items`}
      </output>
      <ul>
        {(messages ?? []).map((message) => (
          <li key={message.messageId}>
            {"meta" in message ? `${message.user.username} ${message.meta}` : message.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Mounts a chat hook on a fake socket. Pass `showJoins: undefined` to leave
 * out the argument, as most callers can.
 */
export function mountChat(config: { chatId: string; showJoins?: boolean; leaky?: boolean }) {
  const { root: r, api, socket } = start(config.leaky);
  const render = (props: { chatId: string; showJoins?: boolean }) =>
    r.render(withLogin(socket, <ChatProbe {...props} />));
  api.rerender = (props) => render(props as { chatId: string; showJoins?: boolean });
  render(config);
}

function PresenceProbe() {
  usePresenceActive();
  return <p>Watching presence</p>;
}

/** Mounts the presence hook on a fake socket */
export function mountPresence() {
  const { root: r, socket } = start();
  r.render(withLogin(socket, <PresenceProbe />));
  window.covLast!.rerender = () => r.render(<p>Gone</p>);
}

function ConversationsProbe() {
  const { conversations, error } = useConversations();
  return (
    <div>
      <output aria-label="Conversations">
        {conversations === null ? "loading" : `${conversations.length} conversations`}
      </output>
      <output aria-label="Error">{error ?? "no error"}</output>
    </div>
  );
}

/** Mounts the conversation list on a fake socket (its requests go to the real API) */
export function mountConversations() {
  const { root: r, socket } = start();
  r.render(withLogin(socket, <ConversationsProbe />));
}

function PickerProbe({ already }: { already?: string[] }) {
  const picker = useInvitePicker(already);
  useEffect(() => {
    window.covLast!.picker = picker;
  });
  return (
    <div>
      <output aria-label="Invited groups">
        {picker.invitedGroups.map((g) => g.chatId).join(",")}
      </output>
      <output aria-label="Blocked group">{picker.blockedGroup ?? "none"}</output>
    </div>
  );
}

/** Mounts the invite picker on a fake socket; `already` is left out when undefined */
export function mountPicker(already?: string[]) {
  const { root: r, socket } = start();
  r.render(withLogin(socket, <PickerProbe already={already} />));
}

function TournamentsProbe({ max }: { max?: number }) {
  const list = useTournamentList(max);
  return (
    <ul aria-label="Tournaments">
      {"message" in list ? (
        <li>{list.message}</li>
      ) : (
        list.map((tournament) => <li key={tournament.tournamentId}>{tournament.tournamentName}</li>)
      )}
    </ul>
  );
}

/** Mounts the tournament list hook (its request goes to the API) */
export function mountTournaments(max?: number) {
  start().root.render(<TournamentsProbe max={max} />);
}

function ThreadFormProbe() {
  const form = useNewThreadForm();
  useEffect(() => {
    window.covLast!.form = form;
  });
  return (
    <div>
      <output aria-label="Title">{form.title || "(empty)"}</output>
      <output aria-label="Contents">{form.contents || "(empty)"}</output>
      <output aria-label="Form error">{form.err ?? "no error"}</output>
    </div>
  );
}

/** Mounts the new thread form hook on a fake socket, inside a router */
export function mountThreadForm() {
  const { root: r, socket } = start();
  r.render(<MemoryRouter>{withLogin(socket, <ThreadFormProbe />)}</MemoryRouter>);
}

/** A group chat to invite */
export function makeGroup(chatId: string, usernames: string[]): ConversationSummary {
  return {
    chatId,
    kind: "group",
    members: usernames.map((username) => ({ username, display: username, createdAt: new Date() })),
  } as unknown as ConversationSummary;
}
