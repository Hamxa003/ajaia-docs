import { wrapInList } from "@tiptap/pm/schema-list";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { connectEmbedded, migrate, type Db } from "@/lib/db";
import {
  createDocument,
  getDocument,
  openDocument,
  setVisibility,
  shareDocument,
  syncDocument,
} from "@/lib/documents";
import { contentSchema } from "@/lib/content";
import { fromBase64 } from "@/lib/ydoc";
import { Browser } from "./browser";

let db: Db;
let id: string;
let maya: Browser;
let omar: Browser;

const paragraphs = (...texts: string[]) => ({
  type: "doc",
  content: texts.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
});
const saved = async () => JSON.stringify((await getDocument(db, "maya", id)).content);

/** Both send and receive everything, then must show the same document as the server. */
async function settle(...order: Browser[]) {
  for (let round = 0; round < 2; round++) for (const browser of order) await browser.sync();
  expect(maya.node.toJSON()).toEqual(omar.node.toJSON());
  expect((await getDocument(db, "maya", id)).content).toEqual(maya.node.toJSON());
}

beforeAll(async () => {
  db = await connectEmbedded();
  await migrate(db);
});
beforeEach(async () => {
  id = await createDocument(db, "maya", {
    title: "Draft",
    content: paragraphs("Hello world", "Second line"),
  });
  await shareDocument(db, "maya", id, { email: "omar@example.com", role: "editor" });
  [maya, omar] = await Promise.all([
    Browser.open(db, "maya", id),
    Browser.open(db, "omar", id),
  ]);
});

describe("editing at the same time", () => {
  it("keeps both people's typing, in one paragraph and in different ones", async () => {
    maya.type("Hello", 5, " dear");
    omar.type("Hello", 11, "!");
    omar.type("Second", 11, " too");
    await settle(maya, omar);
    expect(maya.lines).toEqual(["paragraph: Hello dear world!", "paragraph: Second line too"]);
  });

  it("keeps both people's changes to the title", async () => {
    maya.rename("Final Draft");
    omar.rename("Draft 2");
    await settle(maya, omar);
    expect((await getDocument(db, "maya", id)).title).toBe("Final Draft 2");
  });

  it("keeps edits made offline for a long time", async () => {
    omar.type("Second", 0, "Offline ");
    for (let i = 0; i < 5; i++) {
      maya.type("Hello", 0, `${i} `);
      await maya.sync();
    }
    await settle(omar, maya);
    expect(maya.lines).toEqual([
      "paragraph: 4 3 2 1 0 Hello world",
      "paragraph: Offline Second line",
    ]);
  });

  it("ignores a request that is sent twice", async () => {
    maya.type("Hello", 5, "!");
    const sent = await maya.sync();
    const { version } = maya;
    maya.pending = sent;
    await maya.sync();
    expect(maya.version).toBe(version);
    expect(maya.lines[0]).toBe("paragraph: Hello! world");
  });
});

// The editor carries out each of these by deleting a block and inserting a copy.
describe.each(["typing arrives first", "typing arrives last"])("typing in a block, %s", (order) => {
  const run = async (change: () => void) => {
    change();
    omar.type("Second", 6, "XYZ");
    await settle(...(order.endsWith("first") ? [omar, maya] : [maya, omar]));
  };

  it("that becomes a heading", async () => {
    await run(() =>
      maya.edit((tr) => {
        const at = tr.doc.child(0).nodeSize;
        tr.setBlockType(at + 1, at + 1, contentSchema.nodes.heading, { level: 2 });
      }),
    );
    expect(maya.lines).toEqual(["paragraph: Hello world", "heading: SecondXYZ line"]);
  });

  it("that becomes a list", async () => {
    await run(() => {
      const list = contentSchema.nodes.bulletList;
      maya.edit((tr, state) => {
        const at = tr.doc.child(0).nodeSize + 1;
        const Selection = state.selection.constructor as unknown as {
          near(position: unknown): typeof state.selection;
        };
        const selected = state.apply(state.tr.setSelection(Selection.near(state.doc.resolve(at))));
        wrapInList(list)(selected, (wrapped) => wrapped.steps.forEach((step) => tr.step(step)));
      });
    });
    expect(maya.node.child(1).type.name).toBe("bulletList");
    expect(maya.lines).toEqual(["paragraph: Hello world", "paragraph: SecondXYZ line"]);
  });

  it("that is joined to the one before", async () => {
    await run(() => maya.edit((tr) => tr.join(tr.doc.child(0).nodeSize)));
    expect(maya.lines).toEqual(["paragraph: Hello worldSecondXYZ line"]);
  });

  it("that is split", async () => {
    await run(() => maya.edit((tr) => tr.split(tr.doc.child(0).nodeSize + 4)));
    expect(maya.lines.join()).toContain("XYZ");
  });

  it("that is deleted", async () => {
    await run(() =>
      maya.edit((tr) => tr.delete(tr.doc.child(0).nodeSize, tr.doc.content.size)),
    );
    expect(maya.lines).toEqual(["paragraph: Hello world", "paragraph: XYZ"]);
  });
});

it("puts typing back into a block that both people have worked on", async () => {
  for (let i = 0; i < 8; i++) {
    omar.type("Second", 11 + 2 * i, String(i));
    maya.type("Second", 0, "-");
    maya.type("Hello", 5, "+");
    await settle(maya, omar);
  }
  const place = maya.find("Second") + 1;
  maya.edit((tr) => tr.setBlockType(place, place, contentSchema.nodes.heading, { level: 2 }));
  omar.type("Second", 27, "X");
  await omar.sync();
  omar.type("Second", 28, "Y");
  await omar.sync();
  await maya.sync();
  await settle(omar, maya);
  expect(maya.lines).toEqual([
    "paragraph: Hello++++++++ world",
    "heading: --------Second line01234567XY",
  ]);
});

it("keeps what is typed while the request that deletes the block is on its way", async () => {
  maya.edit((tr) => tr.delete(tr.doc.child(0).nodeSize, tr.doc.content.size));
  await maya.sync();
  await omar.sync(() => omar.type("Second", 6, "XYZ"));
  expect(omar.lines).toEqual(["paragraph: Hello world"]);
  await settle(omar, maya);
  expect(maya.lines).toEqual(["paragraph: Hello world", "paragraph: XYZ"]);
});

it("still deletes what people delete themselves", async () => {
  omar.type("Second", 6, "XYZ");
  await settle(omar, maya);
  maya.edit((tr) => tr.delete(tr.doc.child(0).nodeSize, tr.doc.content.size));
  omar.type("Hello", 0, "Oh. ");
  await settle(maya, omar);
  expect(maya.lines).toEqual(["paragraph: Oh. Hello world"]);
});

it.each([1, 2, 3, 4, 5, 6])("never loses typed text in random simultaneous edits, run %i", async (run) => {
  let seed = run * 7919;
  const random = (below: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % below;
  };
  const typed: string[] = [];
  for (let step = 0; step < 250; step++) {
    const browser = random(2) ? maya : omar;
    const blocks: number[] = [];
    browser.node.forEach((_node, offset) => blocks.push(offset));
    const index = random(blocks.length);
    const at = blocks[index];
    switch (random(6)) {
      case 0:
      case 1:
      case 2: {
        // A different character every time, so that each can be found again.
        const character = String.fromCodePoint(0x4e00 + step);
        typed.push(character);
        browser.edit((tr) => {
          tr.insertText(character, at + 1 + random(tr.doc.child(index).content.size + 1));
        });
        break;
      }
      case 3:
        browser.edit((tr) => {
          const heading = tr.doc.child(index).type.name === "heading";
          tr.setBlockType(
            at + 1,
            at + 1,
            heading ? contentSchema.nodes.paragraph : contentSchema.nodes.heading,
          );
        });
        break;
      case 4:
        if (index > 0) browser.edit((tr) => tr.join(at));
        break;
      case 5:
        browser.edit((tr) => tr.insert(at, contentSchema.nodes.paragraph.create()));
    }
    if (random(3) === 0) await browser.sync();
  }
  await settle(maya, omar);
  const text = maya.lines.join("\n");
  expect(typed.filter((character) => !text.includes(character))).toEqual([]);
});

describe("live access", () => {
  const vector = Y.encodeStateVector(new Y.Doc());
  const anyEdit = () => {
    maya.type("Hello", 0, "x");
    return Y.mergeUpdates(maya.pending);
  };

  it("lets viewers follow but not edit, and hides the document from others", async () => {
    await shareDocument(db, "maya", id, { email: "priya@example.com", role: "viewer" });
    const priya = await Browser.open(db, "priya", id);
    maya.type("Hello", 0, "Live: ");
    await maya.sync();
    await priya.sync();
    expect(priya.lines[0]).toBe("paragraph: Live: Hello world");

    const update = anyEdit();
    await expect(syncDocument(db, "priya", id, { version: 1, vector, update })).rejects.toMatchObject(
      { status: 403 },
    );
    const other = await createDocument(db, "maya", {});
    await setVisibility(db, "maya", other, true);
    for (const input of [{ version: 1, vector }, { version: 1, vector, update }]) {
      await expect(syncDocument(db, "omar", other, input)).rejects.toMatchObject({ status: 404 });
    }
    await expect(openDocument(db, "omar", other)).rejects.toMatchObject({ status: 404 });
  });

  it("never sends deleted text to a browser", async () => {
    maya.type("Hello", 5, " secret");
    await maya.sync();
    maya.edit((tr) => tr.delete(6, 13));
    await maya.sync();
    expect(maya.lines[0]).toBe("paragraph: Hello world");
    const { state } = await openDocument(db, "omar", id);
    expect(Buffer.from(fromBase64(state)).toString("latin1")).toContain("world");
    expect(Buffer.from(fromBase64(state)).toString("latin1")).not.toContain("secret");
  });

  it("refuses broken updates, edits with gaps and unsafe links", async () => {
    const before = await saved();
    const refused = (update: Uint8Array) =>
      expect(syncDocument(db, "maya", id, { version: 1, vector, update })).rejects.toMatchObject({
        status: 400,
      });
    await refused(new Uint8Array([9, 9, 9]));

    maya.type("Hello", 0, "a");
    maya.type("Hello", 0, "b");
    await refused(maya.pending[1]);

    const link = contentSchema.marks.link.create({ href: "javascript:alert(1)" });
    omar.edit((tr) => tr.addMark(1, 5, link));
    await refused(Y.mergeUpdates(omar.pending));
    expect(await saved()).toBe(before);
  });
});
