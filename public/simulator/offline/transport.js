/*
 * TM4C123 Simulator — offline edition: in-page transport.
 *
 * Original project code. The page (app.js) talks to the simulator with
 * fetch("/api/…") and EventSource("/api/sessions/…/events"). In the offline
 * edition those requests go to the engine in this page instead of a server;
 * every other request is left to the browser. app.js itself is unchanged.
 */
import { OfflineEngine } from "./engine.js";

const assets = globalThis.__TM4C123_OFFLINE_ASSETS__;
if (!assets) {
  throw new Error("The offline edition was built without its assets (examples and headers).");
}

export const engine = new OfflineEngine(assets);

const STATUS_TEXT = { 200: "OK", 201: "Created", 400: "Bad Request", 404: "Not Found", 409: "Conflict", 500: "Internal Server Error" };
const isApi = (url) => typeof url === "string" && url.startsWith("/api/");

const nativeFetch = globalThis.fetch?.bind(globalThis);
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === "string" ? input : input?.url;
  if (!isApi(url)) {
    return nativeFetch(input, init);
  }
  const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
  const { status, body: reply } = await engine.request(init.method ?? "GET", url, body);
  return new Response(JSON.stringify(reply), { status, statusText: STATUS_TEXT[status] ?? "", headers: { "content-type": "application/json" } });
};

/** The event stream of one session, as EventSource delivers it (`onopen`, `onmessage` with `data`, `onerror`). */
class EngineEventSource {
  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.onopen = null;
    this.onmessage = null;
    this.onerror = null;
    setTimeout(() => this.open(), 0);
  }

  open() {
    if (this.readyState === 2) {
      return;
    }
    const match = /^\/api\/sessions\/([^/?]+)\/events(?:\?after=(\d+))?$/.exec(this.url);
    const stop = match ? engine.subscribe(match[1], Number(match[2] ?? 0), (message) => {
      this.onmessage?.({ data: JSON.stringify(message) });
    }) : null;
    if (!stop) {
      this.readyState = 2;
      this.onerror?.({ type: "error" });
      return;
    }
    this.stop = stop;
    this.readyState = 1;
    this.onopen?.({ type: "open" });
  }

  close() {
    this.readyState = 2;
    this.stop?.();
  }
}

const NativeEventSource = globalThis.EventSource;
globalThis.EventSource = function EventSource(url, options) {
  return isApi(String(url)) ? new EngineEventSource(String(url)) : new NativeEventSource(url, options);
};
