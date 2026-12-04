import { expect, type BrowserContext, type Page, type WebSocketRoute } from "@playwright/test";

/**
 * Sits between a page and the server on the page's socket, passing everything
 * through, so a test can make the server "say" something extra to that one page
 * (an event that would otherwise need a hard-to-arrange race), and see what the
 * page sends. Install it before the page loads.
 */
export class SocketTap {
  private _socket: WebSocketRoute | null = null;
  private readonly _sentEvents: string[] = [];
  private _beforeJoin: string[] = [];

  private readonly _page: Page;

  constructor(page: Page) {
    this._page = page;
  }

  /** Takes over the page's socket; call before `page.goto` */
  async install() {
    await this._page.routeWebSocket(/\/socket\.io\//, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((message) => {
        if (typeof message === "string" && message.startsWith("42")) {
          const [event] = JSON.parse(message.slice(2)) as [string];
          this._sentEvents.push(event);
          // Anything queued for the moment the page asks to join a chat arrives before the server's answer
          if (event === "chatJoin") {
            for (const frame of this._beforeJoin) ws.send(frame);
            this._beforeJoin = [];
          }
        }
        server.send(message);
      });
      server.onMessage((message) => ws.send(message));
      this._socket = ws;
    });
  }

  /** How many times the page has sent an event with this name */
  sentCount(event: string) {
    return this._sentEvents.filter((sent) => sent === event).length;
  }

  /**
   * Delivers a server event to the page, as if the server had sent it
   * @param event - The event's name, such as `chatNewMessage`
   * @param payload - The event's payload
   */
  async say(event: string, payload: unknown) {
    await expect.poll(() => this._socket !== null, { message: "page's socket" }).toBe(true);
    this._socket?.send(frame(event, payload));
  }

  /**
   * Has the server "say" something to the page right before it hears the page's next request to
   * join a chat, which is before it could have heard the server's answer
   */
  sayBeforeNextJoin(event: string, payload: unknown) {
    this._beforeJoin.push(frame(event, payload));
  }
}

/** A Socket.IO frame: "4" is an engine message, "2" an event */
const frame = (event: string, payload: unknown) => `42${JSON.stringify([event, payload])}`;

/**
 * Gives the pages of these contexts a moment to report what they ran, which
 * the coverage measurement collects every 120 milliseconds; call before closing them
 */
export async function flushCoverage(...contexts: BrowserContext[]) {
  await Promise.all(
    contexts.flatMap((context) => context.pages()).map((page) => page.waitForTimeout(250)),
  );
}
