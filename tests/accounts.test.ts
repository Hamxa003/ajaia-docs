import { beforeAll, describe, expect, it } from "vitest";
import { checkCredentials, createUser, credentials, registration } from "@/lib/accounts";
import { connectEmbedded, migrate, type Db } from "@/lib/db";
import { createDocument, listDocuments, shareDocument } from "@/lib/documents";
import { DEMO_PASSWORD } from "@/lib/schema";

let db: Db;
const form = {
  name: " Nora Lind ",
  email: " Nora@Example.com ",
  password: "correct horse",
  confirmPassword: "correct horse",
};
const wrong = { status: 401, message: "The email or password is incorrect." };

beforeAll(async () => {
  db = await connectEmbedded();
  await migrate(db);
});

describe("registration", () => {
  it("creates an account that can sign in, own documents and be shared with", async () => {
    const input = registration.parse(form);
    expect(input).toMatchObject({ name: "Nora Lind", email: "nora@example.com" });
    const id = await createUser(db, input);
    const signIn = credentials.parse({ email: "NORA@example.com", password: form.password });
    expect(await checkCredentials(db, signIn)).toBe(id);

    await createDocument(db, id, { title: "Mine" });
    const shared = await createDocument(db, "maya", { title: "Maya's" });
    await shareDocument(db, "maya", shared, { email: "nora@example.com", role: "viewer" });
    expect((await listDocuments(db, id, { page: 1, pageSize: 10 })).total).toBe(2);
  });

  it("never stores the password itself", async () => {
    const [row] = await db.query<{ password_hash: string }>(
      "SELECT password_hash FROM users WHERE email = 'nora@example.com'",
    );
    expect(row.password_hash).toMatch(/^[\w-]{22}\.[\w-]{43}$/);
  });

  it("refuses an email that is taken, and leaves that account alone", async () => {
    const taken = registration.parse({ ...form, email: "MAYA@example.com" });
    await expect(createUser(db, taken)).rejects.toMatchObject({ status: 409 });
    await expect(checkCredentials(db, taken)).rejects.toMatchObject(wrong);
  });

  it.each([
    [{ name: "  " }, "Enter your name."],
    [{ email: "nora" }, "Enter a valid email address."],
    [{ password: "short", confirmPassword: "short" }, "Use a password of at least 8 characters."],
    [{ confirmPassword: "different" }, "The passwords don't match."],
    [{ confirmPassword: undefined }, "Enter the password again."],
  ])("explains what is wrong with %o", (change, message) => {
    const result = registration.safeParse({ ...form, ...change });
    expect(result.error?.issues[0].message).toBe(message);
  });
});

describe("signing in", () => {
  it("gives the same answer for a wrong password, an unknown email and no password set", async () => {
    await db.query("INSERT INTO users (id, name, email) VALUES ('old', 'Old', 'old@example.com')");
    for (const email of ["maya@example.com", "nobody@example.com", "old@example.com"]) {
      await expect(checkCredentials(db, { email, password: "wrong" })).rejects.toMatchObject(wrong);
    }
  });

  it("gives existing demo accounts the demo password, but never resets one", async () => {
    const signIn = { email: "omar@example.com", password: DEMO_PASSWORD };
    await db.query("ALTER TABLE users DROP COLUMN password_hash"); // as before this feature
    await migrate(db);
    expect(await checkCredentials(db, signIn)).toBe("omar");

    const hash = () => db.query("SELECT password_hash FROM users WHERE id = 'omar'");
    const before = await hash();
    await migrate(db);
    expect(await hash()).toEqual(before);
  });
});
