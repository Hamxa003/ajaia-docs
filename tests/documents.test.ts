import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { connectEmbedded, migrate, type Db } from "@/lib/db";
import {
  createDocument,
  deleteDocument,
  getDocument,
  getPublicDocument,
  listCollaborators,
  listDocuments,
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
    expect((await listDocuments(db, "omar")).map((d) => d.id)).not.toContain(id);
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
    const find = async () => (await listDocuments(db, "omar")).find((d) => d.id === id);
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
    expect((await listDocuments(db, "omar")).map((d) => d.id)).not.toContain(id);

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

it("setting up twice does not duplicate the demo data", async () => {
  await migrate(db);
  expect(await db.query("SELECT id FROM users")).toHaveLength(3);
});
