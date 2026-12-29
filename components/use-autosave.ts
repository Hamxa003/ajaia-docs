"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, messageOf, RequestError } from "@/lib/client";
import type { DocumentDetail } from "@/lib/types";

export type SaveStatus = "saved" | "unsaved" | "saving" | "retrying" | "conflict" | "blocked";
type Draft = Partial<Pick<DocumentDetail, "title" | "content">>;

const SAVE_DELAY = 800;
const RETRY_DELAY = 4000;

/**
 * Saves changes shortly after typing stops, one request at a time. Each save carries the
 * version it was based on. If the server has moved on, saving stops and the person decides.
 */
export function useAutosave(documentId: string, initialVersion: number) {
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [error, setError] = useState("");
  const version = useRef(initialVersion);
  const draft = useRef<Draft>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const running = useRef<Promise<void> | null>(null);
  const halted = useRef(false);

  const isDirty = useCallback(
    () => running.current !== null || Object.keys(draft.current).length > 0,
    [],
  );

  const flush = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    if (running.current) return running.current;
    if (halted.current || !isDirty()) return Promise.resolve();

    const save = async () => {
      while (Object.keys(draft.current).length > 0) {
        const sending = draft.current;
        draft.current = {};
        setStatus("saving");
        try {
          const saved = await api<{ version: number }>(`/documents/${documentId}`, "PATCH", {
            ...sending,
            version: version.current,
          });
          version.current = saved.version;
          setError("");
        } catch (cause) {
          // Put it back; anything typed since then wins.
          draft.current = { ...sending, ...draft.current };
          const code = cause instanceof RequestError ? cause.status : 0;
          setError(messageOf(cause));
          if (code === 409) {
            halted.current = true;
            setStatus("conflict");
          } else if (code >= 400 && code < 500) {
            halted.current = true; // retrying the same request cannot help
            setStatus("blocked");
          } else {
            setStatus("retrying");
            timer.current = setTimeout(() => void flush(), RETRY_DELAY);
          }
          return;
        }
      }
      setStatus("saved");
    };
    running.current = save().finally(() => {
      running.current = null;
    });
    return running.current;
  }, [documentId, isDirty]);

  const queue = useCallback(
    (change: Draft) => {
      draft.current = { ...draft.current, ...change };
      if (halted.current) return;
      setStatus("unsaved");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SAVE_DELAY);
    },
    [flush],
  );

  /** Continue from a version loaded from the server, dropping or keeping the local draft. */
  const resume = useCallback(
    (serverVersion: number, keepDraft: boolean) => {
      version.current = serverVersion;
      halted.current = false;
      setError("");
      if (!keepDraft) draft.current = {};
      setStatus("saved");
      return flush();
    },
    [flush],
  );

  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && void flush();
    const onLeave = (event: BeforeUnloadEvent) => {
      if (isDirty()) event.preventDefault(); // browser asks before discarding
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onLeave);
      void flush();
    };
  }, [flush, isDirty]);

  return { status, error, version, queue, flush, resume, isDirty };
}
