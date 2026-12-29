import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { connectEmbedded, migrate, type Db } from "@/lib/db";
import {
  createDocument,
  deleteDocument,
  getDocument,
  getPublicDocument,
  listCollaborators,
  listDocuments,
  listPeopleToShareWith,
  setVisibility,
  shareDocument,
  unshareDocument,
  updateDocument,
} from "@/lib/documents";

// Runs the real SQL against an in-memory Postgres.
let db: Db;
let id: string;

const content = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Hi" }] },
    { type: "paragraph", content: [{ type: "text", text: "b", marks: [{ type: "bold" }] }] },
  ],
};
const share = (email: string, role: "viewer" | "editor") =>
  shareDocument(db, "maya", id, { email, role });
const allDocuments = async (userId: string) =>
  (await listDocuments(db, userId, { page: 1, pageSize: 1000 })).documents;

beforeAll(async () => {
  db = await connectEmbedded();
  await migrate(db);
});
beforeEach(async () => {
  id = await createDocument(db, "maya", { title: "Draft" });
});

describe("saving", () => {
  it("returns the title and formatting exactly as saved", async () => {
    await updateDocument(db, "maya", id, { version: 1, title: "Final", content });
    expect(await getDocument(db, "maya", id)).toMatchObject({ title: "Final", content, version: 2 });
  });

  it("refuses a save based on an old version and keeps the newer one", async () => {
    await share("omar@example.com", "editor");
    await updateDocument(db, "omar", id, { version: 1, title: "Omar's" });
    await expect(
      updateDocument(db, "maya", id, { version: 1, title: "Maya's" }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await getDocument(db, "maya", id)).toMatchObject({
      title: "Omar's",
      updatedByName: "Omar Haddad",
    });
  });
});

describe("access", () => {
  it("hides a document from people it isn't shared with", async () => {
    const hidden = { status: 404 };
    await expect(getDocument(db, "omar", id)).rejects.toMatchObject(hidden);
    await expect(listCollaborators(db, "omar", id)).rejects.toMatchObject(hidden);
    await expect(updateDocument(db, "omar", id, { version: 1, title: "x" })).rejects.toMatchObject(hidden);
    await expect(deleteDocument(db, "omar", id)).rejects.toMatchObject(hidden);
    expect((await allDocuments("omar")).map((d) => d.id)).not.toContain(id);
  });

  it("lets viewers read only", async () => {
    await share("priya@example.com", "viewer");
    expect((await getDocument(db, "priya", id)).role).toBe("viewer");
    await expect(updateDocument(db, "priya", id, { version: 1, title: "x" })).rejects.toMatchObject({ status: 403 });
  });

  it("lets editors edit, but not share, unshare or delete", async () => {
    await share("omar@example.com", "editor");
    await updateDocument(db, "omar", id, { version: 1, title: "Edited" });
    const denied = { status: 403 };
    await expect(
      shareDocument(db, "omar", id, { email: "priya@example.com", role: "viewer" }),
    ).rejects.toMatchObject(denied);
    await expect(unshareDocument(db, "omar", id, "omar")).rejects.toMatchObject(denied);
    await expect(deleteDocument(db, "omar", id)).rejects.toMatchObject(denied);
  });

  it("changes a role in place, then revokes access", async () => {
    await share("omar@example.com", "viewer");
    await share(" OMAR@example.com ", "editor");
    const find = async () => (await allDocuments("omar")).find((d) => d.id === id);
    expect(await find()).toMatchObject({ role: "editor", ownerName: "Maya Chen", shareCount: 1 });
    await unshareDocument(db, "maya", id, "omar");
    expect(await find()).toBeUndefined();
    await expect(getDocument(db, "omar", id)).rejects.toMatchObject({ status: 404 });
  });

  it("rejects sharing with yourself or an unknown person", async () => {
    await expect(share("maya@example.com", "viewer")).rejects.toMatchObject({ status: 400 });
    await expect(share("nobody@example.com", "viewer")).rejects.toMatchObject({ status: 404 });
  });

  it("deletes for everyone, and treats malformed ids as missing", async () => {
    await share("omar@example.com", "editor");
    await deleteDocument(db, "maya", id);
    await expect(getDocument(db, "omar", id)).rejects.toMatchObject({ status: 404 });
    await expect(getDocument(db, "maya", "not-a-uuid")).rejects.toMatchObject({ status: 404 });
  });
});

describe("public link", () => {
  const hidden = { status: 404 };

  it("is off for new documents", async () => {
    expect(await getDocument(db, "maya", id)).toMatchObject({ isPublic: false });
    await expect(getPublicDocument(db, id)).rejects.toMatchObject(hidden);
    await expect(getPublicDocument(db, "not-a-uuid")).rejects.toMatchObject(hidden);
  });

  it("lets anyone read, and nothing more, until it is turned off", async () => {
    await updateDocument(db, "maya", id, { version: 1, content });
    await setVisibility(db, "maya", id, true);
    expect(await getPublicDocument(db, id)).toEqual({
      title: "Draft",
      content,
      ownerName: "Maya Chen",
    });
    await expect(listCollaborators(db, "omar", id)).rejects.toMatchObject(hidden);
    await expect(updateDocument(db, "omar", id, { version: 2, title: "x" })).rejects.toMatchObject(hidden);
    expect((await allDocuments("omar")).map((d) => d.id)).not.toContain(id);

    await setVisibility(db, "maya", id, false);
    await expect(getPublicDocument(db, id)).rejects.toMatchObject(hidden);
  });

  it("can only be changed by the owner, and does not disturb editing", async () => {
    await share("omar@example.com", "editor");
    await expect(setVisibility(db, "omar", id, true)).rejects.toMatchObject({ status: 403 });
    await expect(setVisibility(db, "priya", id, true)).rejects.toMatchObject(hidden);
    await setVisibility(db, "maya", id, true);
    await updateDocument(db, "omar", id, { version: 1, title: "Still saves" });
  });
});

describe("documents list", () => {
  it("merges owned and shared documents, newest first, one page at a time", async () => {
    // Priya starts with one shared document. Alternate who owns the new ones.
    const created: string[] = [];
    for (let i = 0; i < 5; i++) {
      const owner = i % 2 ? "maya" : "priya";
      const next = await createDocument(db, owner, { title: `Doc ${i}` });
      if (owner === "maya") {
        await shareDocument(db, "maya", next, { email: "priya@example.com", role: "viewer" });
      }
      // Set by hand: documents created this quickly can get the same time.
      await db.query("UPDATE documents SET created_at = now() + $2::interval WHERE id = $1", [
        next, `${i + 1} minutes`,
      ]);
      created.unshift(next);
    }
    // Editing an old document must not move it.
    await updateDocument(db, "priya", created[4], { version: 1, title: "Edited" });

    const get = (page: number) => listDocuments(db, "priya", { page, pageSize: 2 });
    const pages = [await get(1), await get(2), await get(3)];
    const total = pages[0].total;
    expect(pages.map((p) => p.documents.length)).toEqual([2, 2, 2]);
    expect(pages.flatMap((p) => p.documents.map((d) => d.id)).slice(0, 5)).toEqual(created);
    expect(pages[0].documents.map((d) => d.role)).toEqual(["owner", "viewer"]);

    // Past the end gives the last page instead of an empty one.
    const last = Math.ceil(total / 2);
    expect(await get(999)).toEqual(await get(last));
  });

  it("gives an empty first page to someone with no documents", async () => {
    await db.query("INSERT INTO users VALUES ('zed', 'Zed', 'zed@example.com')");
    expect(await listDocuments(db, "zed", { page: 1, pageSize: 10 })).toEqual({
      documents: [], page: 1, pageSize: 10, total: 0,
    });
    await db.query("DELETE FROM users WHERE id = 'zed'");
  });
});

describe("people to share with", () => {
  beforeAll(async () => {
    // Two people share a name, so the cursor has to fall back to the id.
    for (const n of ["a1", "a2", "b1", "c1", "d1"]) {
      await db.query("INSERT INTO users VALUES ($1, $2, $3)", [
        `t-${n}`, `Test ${n[0].toUpperCase()}`, `${n}@test.example`,
      ]);
    }
  });
  afterAll(async () => {
    await db.query("DELETE FROM document_shares WHERE user_id LIKE 't-%'");
    await db.query("DELETE FROM users WHERE id LIKE 't-%'");
  });
  const get = (cursor?: string | null, search = "test") =>
    listPeopleToShareWith(db, "maya", id, { search, cursor: cursor ?? undefined, limit: 2 });

  it("follows the cursor through everyone once, even if people are added meanwhile", async () => {
    const first = await get();
    await db.query("INSERT INTO users VALUES ('t-a0', 'Test A', 'a0@test.example')");
    const second = await get(first.nextCursor);
    const third = await get(second.nextCursor);
    expect([first, second, third].map((p) => p.people.map((u) => u.id))).toEqual([
      ["t-a1", "t-a2"], ["t-b1", "t-c1"], ["t-d1"],
    ]);
    expect(third.nextCursor).toBeNull();
  });

  it("leaves out the owner and people who already have access", async () => {
    await share("b1@test.example", "viewer");
    expect((await get(null, "b1@")).people).toEqual([]);
    expect((await get(null, "MAYA")).people).toEqual([]);
    expect((await get(null, "OMAR")).people.map((u) => u.id)).toEqual(["omar"]);
  });

  it("is for the owner only, and rejects a broken cursor", async () => {
    await share("omar@example.com", "editor");
    const ask = (userId: string) => listPeopleToShareWith(db, userId, id, { limit: 2 });
    await expect(ask("omar")).rejects.toMatchObject({ status: 403 });
    await expect(ask("priya")).rejects.toMatchObject({ status: 404 });
    await expect(get("nonsense")).rejects.toMatchObject({ status: 400 });
  });
});

it("setting up twice does not duplicate the demo data", async () => {
  await migrate(db);
  expect(await db.query("SELECT id FROM users")).toHaveLength(3);
});
