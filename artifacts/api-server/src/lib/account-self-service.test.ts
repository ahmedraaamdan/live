import assert from "node:assert/strict";
import { mkdtemp, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("users change their password and delete their own account; teachers remove chat messages", async () => {
  assert.ok(!process.env.DATABASE_URL, "Use an isolated database");
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
  const tmp = path.join(root, "tmp");
  await mkdir(tmp, { recursive: true });
  const dir = await mkdtemp(path.join(tmp, "self-service-test-"));
  const originalCwd = process.cwd();
  process.chdir(dir);
  Object.assign(process.env, { NODE_ENV: "test", PAYMENT_PROVIDER: "mock", SMTP_HOST: "", SMTP_USER: "", SMTP_PASS: "", LOG_LEVEL: "silent", SCHEDULER: "off" });
  const database = await import("@workspace/db");
  await database.initDb({ migrationsFolder: path.join(root, "lib/db/drizzle") });
  const { db, usersTable } = database;
  const { eq } = await import("drizzle-orm");
  const { default: app } = await import("../app");
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
  const post = (route: string, body: object, token?: string) => fetch(base + route, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  try {
    const email = "self@example.test";
    const signup = await post("/auth/signup", { role: "student", name: "طالب", email, password: "first-pass-1" });
    assert.equal(signup.status, 201);
    const { token } = await signup.json() as { token: string };
    const other = await (await post("/auth/login", { email, password: "first-pass-1" })).json() as { token: string };

    assert.equal((await post("/me/password", { current: "wrong-pass", next: "second-pass-2" }, token)).status, 400);
    assert.equal((await post("/me/password", { current: "first-pass-1", next: "short" }, token)).status, 400);
    assert.equal((await post("/me/password", { current: "first-pass-1", next: "second-pass-2" }, token)).status, 200);
    assert.equal((await fetch(base + "/me", { headers: { Authorization: `Bearer ${token}` } })).status, 200, "this device stays signed in");
    assert.equal((await fetch(base + "/me", { headers: { Authorization: `Bearer ${other.token}` } })).status, 401, "other devices are signed out");
    assert.equal((await post("/auth/login", { email, password: "second-pass-2" })).status, 200);

    assert.equal((await post("/me/delete", { password: "first-pass-1" }, token)).status, 400);
    assert.equal((await post("/me/delete", { password: "second-pass-2" }, token)).status, 200);
    assert.equal(await db.query.usersTable.findFirst({ where: eq(usersTable.email, email) }), undefined, "personal details are gone");
    assert.equal((await post("/auth/login", { email, password: "second-pass-2" })).status, 401);

    // Chat moderation: the class teacher removes a student's message and its replies; nobody else can.
    const teacher = await (await post("/auth/signup", { role: "teacher", name: "مدرس", email: "teacher@example.test", password: "teacher-pass-1", subject: "physics" })).json() as { token: string };
    const student = await (await post("/auth/signup", { role: "student", name: "طالب", email: "student2@example.test", password: "student-pass-1" })).json() as { token: string };
    const lecture = await post("/lectures", { title: "حصة الشات", subject: "physics", grade: "g12", startsAt: new Date(Date.now() + 86_400_000).toISOString(), durationMin: 60, priceCents: 0 }, teacher.token);
    assert.equal(lecture.status, 201, await lecture.clone().text());
    const { id: lectureId } = await lecture.json() as { id: string };
    assert.equal((await post(`/lectures/${lectureId}/book`, {}, student.token)).status, 201);
    const question = await (await post(`/lectures/${lectureId}/messages`, { kind: "question", body: "سؤال" }, student.token)).json() as { id: string };
    await post(`/lectures/${lectureId}/messages`, { body: "رد", parentId: question.id }, teacher.token);
    const remove = (token: string) => fetch(`${base}/messages/${question.id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
    assert.equal((await remove(student.token)).status, 403);
    const removed = await remove(teacher.token);
    assert.equal(removed.status, 200);
    assert.equal((await removed.json() as { ids: string[] }).ids.length, 2, "the reply goes with the question");
    const left = await (await fetch(`${base}/lectures/${lectureId}/messages`, { headers: { Authorization: `Bearer ${teacher.token}` } })).json() as unknown[];
    assert.equal(left.length, 0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    process.chdir(originalCwd);
  }
});
