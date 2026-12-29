import { useCallback, useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import { api, messageOf, RequestError } from "@/lib/client";
import type { LiveDocument, SyncResult } from "@/lib/types";
import { fromBase64, toBase64 } from "@/lib/ydoc";

export type SaveStatus = "saved" | "unsaved" | "saving" | "retrying" | "blocked";

const SAVE_DELAY = 400;
const RETRY_DELAY = 4000;
/** How often to ask for other people's edits: often while anyone is typing, else less so. */
const BUSY_INTERVAL = 1000;
const IDLE_INTERVAL = 3000;
const BUSY_FOR = 30_000;

/** Marks edits that came from the server, so they are not sent back. */
const REMOTE = Symbol("remote");

/**
 * Keeps a Yjs document in step with the server, one request at a time. Each request sends the
 * edits made here and returns everyone else's. Edits stay queued until the server confirms them,
 * and sending the same ones twice is harmless.
 */
export function useLiveDocument(initial: LiveDocument) {
  const [doc] = useState(() => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, fromBase64(initial.state), REMOTE);
    return doc;
  });
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [error, setError] = useState("");
  const [access, setAccess] = useState({ role: initial.role, isPublic: initial.isPublic });
  const version = useRef(initial.version);
  const role = useRef(initial.role);
  // The original edits, rather than a difference worked out later: if someone deletes the block
  // being typed in, the document no longer has the typed text, but these still do.
  const pending = useRef<Uint8Array[]>([]);
  const running = useRef<Promise<void> | null>(null);
  const halted = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastActivity = useRef(0);

  const isDirty = useCallback(() => pending.current.length > 0, []);

  const sync = useCallback((): Promise<void> => {
    if (running.current) return running.current;
    if (halted.current) return Promise.resolve();
    clearTimeout(saveTimer.current);
    saveTimer.current = undefined;

    const run = async () => {
      do {
        // Left in the queue until confirmed, so that isDirty stays true.
        const count = pending.current.length;
        if (count > 0) setStatus("saving");
        try {
          const result = await api<SyncResult>(`/documents/${initial.id}/sync`, "POST", {
            version: version.current,
            vector: toBase64(Y.encodeStateVector(doc)),
            update: count > 0 ? toBase64(Y.mergeUpdates(pending.current.slice(0, count))) : undefined,
          });
          pending.current.splice(0, count);
          if (result.version !== version.current) lastActivity.current = Date.now();
          version.current = result.version;
          role.current = result.role;
          setAccess((now) =>
            now.role === result.role && now.isPublic === result.isPublic
              ? now
              : { role: result.role, isPublic: result.isPublic },
          );
          if (result.update) Y.applyUpdate(doc, fromBase64(result.update), REMOTE);
          setError("");
        } catch (cause) {
          // With nothing to save, a failed check is harmless: the next one will do.
          if (pending.current.length === 0) return;
          setError(messageOf(cause));
          const code = cause instanceof RequestError ? cause.status : 0;
          if (code >= 400 && code < 500 && code !== 408 && code !== 429) {
            halted.current = true; // retrying right away cannot help
            setStatus("blocked");
          } else {
            setStatus("retrying");
            saveTimer.current = setTimeout(() => void sync(), RETRY_DELAY);
          }
          return;
        }
      } while (pending.current.length > 0);
      setStatus("saved");
    };
    running.current = run().finally(() => {
      running.current = null;
    });
    return running.current;
  }, [doc, initial.id]);

  /** Sends everything typed so far. Check isDirty afterwards to see whether it worked. */
  const flush = useCallback(async () => {
    await running.current;
    if (isDirty()) await sync();
  }, [isDirty, sync]);

  useEffect(() => {
    const onUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === REMOTE || role.current === "viewer") return;
      pending.current.push(update);
      lastActivity.current = Date.now();
      if (halted.current) return;
      if (!running.current) setStatus((now) => (now === "retrying" ? now : "unsaved"));
      // Not restarted by further typing, so others see it while it is being typed.
      saveTimer.current ??= setTimeout(() => void sync(), SAVE_DELAY);
    };
    doc.on("update", onUpdate);
    return () => doc.off("update", onUpdate);
  }, [doc, sync]);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      clearTimeout(timer);
      // While retrying, the retry timer is in charge.
      if (document.visibilityState === "visible" && !isDirty()) await sync();
      if (!active) return;
      clearTimeout(timer);
      const busy = Date.now() - lastActivity.current < BUSY_FOR;
      timer = setTimeout(poll, busy ? BUSY_INTERVAL : IDLE_INTERVAL);
    };
    const onReturn = () => {
      if (document.visibilityState === "hidden") return void flush();
      // Signing in again in another tab, or getting access back, may have solved it.
      halted.current = false;
      void sync();
    };
    const onLeave = (event: BeforeUnloadEvent) => {
      if (isDirty()) event.preventDefault(); // browser asks before discarding
    };
    void poll();
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    window.addEventListener("online", onReturn);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("online", onReturn);
      window.removeEventListener("beforeunload", onLeave);
      void flush();
    };
  }, [flush, isDirty, sync]);

  return { doc, status, error, access, setAccess, sync, flush, isDirty };
}
