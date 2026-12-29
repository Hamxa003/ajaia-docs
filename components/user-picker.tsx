"use client";

import { useEffect, useRef, useState } from "react";
import { api, messageOf } from "@/lib/client";
import type { PeoplePage, User } from "@/lib/types";
import { Avatar } from "./avatar";

type Props = { documentId: string; value: string; onChange: (email: string) => void };

/** Email field with a list of people that loads more as it is scrolled. */
export function UserPicker({ documentId, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState<User[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [active, setActive] = useState(-1);
  const latest = useRef(0); // answers to older searches are ignored
  const busy = useRef(false);
  const list = useRef<HTMLUListElement>(null);

  async function load(after: string | null) {
    const request = ++latest.current;
    busy.current = true;
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({ search: value.trim() });
      if (after) query.set("cursor", after);
      const page = await api<PeoplePage>(`/documents/${documentId}/people?${query}`);
      if (request !== latest.current) return;
      setPeople((current) => (after ? [...current, ...page.people] : page.people));
      setCursor(page.nextCursor);
    } catch (cause) {
      if (request === latest.current) setError(messageOf(cause));
    } finally {
      if (request === latest.current) {
        busy.current = false;
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    if (!open) return;
    setActive(-1);
    setCursor(null); // belongs to the previous search
    const timer = setTimeout(() => {
      list.current?.scrollTo(0, 0);
      void load(null);
    }, 200);
    return () => {
      clearTimeout(timer);
      latest.current++;
      busy.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, value, documentId]);

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function choose(person: User) {
    onChange(person.email);
    setOpen(false);
  }

  return (
    <div className="picker">
      <input
        type="email"
        required
        role="combobox"
        aria-label="Email address"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls="picker-list"
        aria-activedescendant={open && active >= 0 ? `picker-${active}` : undefined}
        autoComplete="off"
        placeholder="Name or email address"
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!open) return setOpen(true);
            const step = event.key === "ArrowDown" ? 1 : -1;
            setActive((index) => Math.max(0, Math.min(people.length - 1, index + step)));
          } else if (event.key === "Enter" && open && people[active]) {
            event.preventDefault();
            choose(people[active]);
          } else if (event.key === "Escape" && open) {
            event.preventDefault(); // close the list, not the dialog
            setOpen(false);
          }
        }}
      />
      {open && (
        <ul
          ref={list}
          id="picker-list"
          role="listbox"
          aria-label="People"
          className="picker-list"
          // Keeps focus in the field, so a click or a scroll doesn't close the list.
          onMouseDown={(event) => event.preventDefault()}
          onScroll={(event) => {
            const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
            const nearEnd = scrollHeight - scrollTop - clientHeight < 60;
            if (nearEnd && cursor && !busy.current) void load(cursor);
          }}
        >
          {people.map((person, index) => (
            <li
              key={person.id}
              id={`picker-${index}`}
              role="option"
              aria-selected={index === active}
              onClick={() => choose(person)}
            >
              <Avatar name={person.name} />
              <span className="person">
                <strong>{person.name}</strong>
                <span className="muted">{person.email}</span>
              </span>
            </li>
          ))}
          {(loading || error || people.length === 0) && (
            <li role="presentation" className={error ? "note error" : "note muted"}>
              {error || (loading ? "Loading…" : "No one else to share with matches.")}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
