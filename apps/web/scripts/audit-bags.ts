import assert from "node:assert/strict";
import { test } from "node:test";
import { createBagHandlers, type BagBackend, type Claims } from "../src/lib/bags/http";
import { MAX_BODY_BYTES, MAX_LIVE_BAGS, cleanBag, validId, type BagChange, type BagItem } from "../src/lib/bags/model";
import { escapeHref, inAppBrowser } from "../src/lib/bags/in-app";
import { canonicalEmail, findPerson, validEmail, type Person } from "../src/lib/bags/people";
import { emptyMeta, mergeBag, outgoing, receive, same, sameBag, syncOnce, type SyncAccount, type SyncDevice, type SyncMeta } from "../src/lib/bags/sync";
import type { SavedBagDesign } from "../src/lib/sewing/bag-studio-storage";
import { parseBagStudioState } from "../src/lib/sewing/bag-studio-storage";
import { defaultStudioSnapshot, starters } from "../src/components/app/bag-studio/constants";

const at = (n: number) => new Date(Date.UTC(2026, 10, 1) + n * 1000).toISOString();
let ids = 0;
const bag = (id = `bag-${(ids += 1)}`, width = 18.5, name = "Tote"): SavedBagDesign => cleanBag({
  name, createdAt: at(0), updatedAt: at(0), snapshot: { ...defaultStudioSnapshot, draft: { ...defaultStudioSnapshot.draft, cutWidth: width } }, progress: { cut: [], sewn: [] },
}, id);
const wider = (item: SavedBagDesign, width: number): SavedBagDesign => ({ ...item, updatedAt: at(width * 10), snapshot: { ...item.snapshot, draft: { ...item.snapshot.draft, cutWidth: width } } });
const width = (item?: SavedBagDesign) => item?.snapshot.draft.cutWidth;

/** Mirrors the Firestore transaction in server.ts. */
function account(limit = MAX_LIVE_BAGS) {
  const bags = new Map<string, BagItem>(), thumbs = new Map<string, number>();
  let seq = 0;
  return {
    bags,
    reset() { bags.clear(); seq = 0; },
    feed: async (after: number) => ({
      seq, bags: [...bags.values()].filter((item) => item.seq > (after > seq ? 0 : after)).sort((a, b) => a.seq - b.seq), thumbs: [...thumbs].filter(([, n]) => n > after).map(([id]) => id),
    }),
    push: async (changes: BagChange[]) => {
      const result = { seq, applied: [] as { id: string; rev: number }[], conflicts: [] as BagItem[], full: [] as string[] };
      for (const change of changes) {
        const current = bags.get(change.id);
        if ((current?.rev ?? 0) !== change.baseRev) { result.conflicts.push(current ?? { id: change.id, rev: 0, seq: 0, bag: null }); continue; }
        if (!current?.bag && !change.bag) { result.applied.push({ id: change.id, rev: current?.rev ?? 0 }); continue; }
        if (!current?.bag && change.bag && [...bags.values()].filter((item) => item.bag).length >= limit) { result.full.push(change.id); continue; }
        seq += 1;
        const rev = (current?.rev ?? 0) + 1;
        bags.set(change.id, { id: change.id, rev, seq, bag: change.bag ? cleanBag(JSON.parse(JSON.stringify(change.bag)), change.id) : null });
        result.applied.push({ id: change.id, rev });
      }
      return { ...result, seq };
    },
  };
}

function device(start: SavedBagDesign[] = []) {
  const state = { bags: start, meta: emptyMeta() as SyncMeta };
  // Every read and write passes through JSON, as local storage does.
  const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
  const api: SyncDevice = {
    load: () => copy({ bags: parseBagStudioState(JSON.stringify({ savedBags: state.bags }), defaultStudioSnapshot).savedBags, meta: state.meta }),
    store: (local) => { state.bags = copy(local.bags); state.meta = copy(local.meta); return true; },
  };
  return {
    state, api,
    get: (id: string) => state.bags.find((item) => item.id === id),
    edit(id: string, change: (item: SavedBagDesign) => SavedBagDesign) { state.bags = state.bags.map((item) => (item.id === id ? change(item) : item)); },
    add(item: SavedBagDesign) { state.bags = [item, ...state.bags]; },
    remove(id: string) { state.bags = state.bags.filter((item) => item.id !== id); state.meta.deleted.push(id); },
    sync: (to: SyncAccount) => syncOnce(api, to),
  };
}

test("bags move between devices, both ways", async () => {
  const cloud = account(), laptop = device(), tablet = device();
  const a = bag(), b = bag();
  laptop.add(a); tablet.add(b);
  await laptop.sync(cloud); await tablet.sync(cloud); await laptop.sync(cloud);
  assert.deepEqual(new Set(laptop.state.bags.map((item) => item.id)), new Set([a.id, b.id]));
  assert.deepEqual(new Set(tablet.state.bags.map((item) => item.id)), new Set([a.id, b.id]));
  laptop.edit(a.id, (item) => wider(item, 22));
  await laptop.sync(cloud); await tablet.sync(cloud);
  assert.equal(width(tablet.get(a.id)), 22);
});

test("every starting bag survives the trip unchanged", async () => {
  const cloud = account(), laptop = device(), tablet = device();
  for (const { id, name, snapshot } of starters) laptop.add(cleanBag({ name, createdAt: at(0), updatedAt: at(1), snapshot, progress: { cut: ["x"], sewn: ["y"] } }, `starter-${id}`));
  await laptop.sync(cloud); await tablet.sync(cloud);
  for (const item of laptop.state.bags) assert.ok(same(item, tablet.get(item.id)), item.name);
  const quiet = await laptop.sync(cloud);
  assert.deepEqual(quiet.received, []);
  assert.equal(outgoing({ bags: laptop.state.bags, meta: laptop.state.meta }).length, 0, "nothing is sent twice");
});

test("a design changed in two places keeps both versions", async () => {
  const cloud = account(), laptop = device(), tablet = device(), a = bag();
  laptop.add(a); await laptop.sync(cloud); await tablet.sync(cloud);
  laptop.edit(a.id, (item) => wider(item, 20)); tablet.edit(a.id, (item) => wider(item, 30));
  await laptop.sync(cloud); await tablet.sync(cloud); await laptop.sync(cloud);
  for (const one of [laptop, tablet]) {
    assert.equal(width(one.get(a.id)), 20);
    assert.ok(one.state.bags.some((item) => width(item) === 30 && item.name === "Tote (other version)"));
    assert.equal(one.state.bags.length, 2);
  }
});

test("changes to different parts of one bag combine", () => {
  const base = { ...bag(), progress: { cut: ["a", "b"], sewn: [] } };
  const mine = { ...base, name: "Gift tote", progress: { cut: ["a", "b", "c"], sewn: [] }, snapshot: { ...base.snapshot, previewYaw: 200 } };
  const theirs = { ...wider(base, 24), progress: { cut: ["b"], sewn: ["step"] } };
  const { bag: merged, copy } = mergeBag(base, mine, theirs, () => "copy");
  assert.equal(copy, null);
  assert.equal(merged.name, "Gift tote");
  assert.equal(width(merged), 24);
  assert.deepEqual(merged.progress, { cut: ["b", "c"], sewn: ["step"] });
  assert.equal(merged.snapshot.previewYaw, 200, "each device keeps its own view angle");
  assert.ok(sameBag(base, { ...base, snapshot: { ...base.snapshot, previewYaw: 10 } }), "turning the model is not a change");
});

test("deleting works, but never over someone's newer work", async () => {
  const cloud = account(), laptop = device(), tablet = device(), a = bag(), b = bag(), c = bag();
  [a, b, c].forEach((item) => laptop.add(item)); await laptop.sync(cloud); await tablet.sync(cloud);
  laptop.remove(a.id); await laptop.sync(cloud); await tablet.sync(cloud);
  assert.equal(tablet.get(a.id), undefined);
  // Deleted there, edited here.
  laptop.remove(b.id); await laptop.sync(cloud); tablet.edit(b.id, (item) => wider(item, 25)); await tablet.sync(cloud); await laptop.sync(cloud);
  assert.equal(width(laptop.get(b.id)), 25);
  // Edited there first, then deleted here without having seen it.
  tablet.edit(c.id, (item) => wider(item, 26)); await tablet.sync(cloud); laptop.remove(c.id); await laptop.sync(cloud);
  assert.equal(width(laptop.get(c.id)), 26);
  assert.deepEqual(laptop.state.meta.deleted, []);
  // Never reached the account at all.
  const d = bag(); laptop.add(d); laptop.remove(d.id); await laptop.sync(cloud);
  assert.deepEqual(laptop.state.meta.deleted, []);
});

test("a bag that goes missing is put back, not deleted everywhere", async () => {
  const cloud = account(), laptop = device(), a = bag();
  laptop.add(a); await laptop.sync(cloud);
  laptop.state.bags = [];
  await laptop.sync(cloud);
  assert.equal(laptop.state.bags.length, 1);
  laptop.state.bags = []; laptop.state.meta = emptyMeta();
  await laptop.sync(cloud);
  assert.equal(laptop.state.bags.length, 1, "cleared site data comes back from the account");
  assert.ok(cloud.bags.get(a.id)?.bag);
});

test("bags already on two devices join one account without being lost or doubled", async () => {
  const cloud = account(), shared = bag("same-id"), laptop = device([shared, bag()]), tablet = device([shared, bag()]);
  await laptop.sync(cloud); await tablet.sync(cloud); await laptop.sync(cloud);
  assert.equal(laptop.state.bags.length, 3); assert.equal(tablet.state.bags.length, 3);
  const many = account(), one = device(Array.from({ length: 60 }, () => bag())), two = device(Array.from({ length: 60 }, () => bag()));
  await one.sync(many); await two.sync(many); await one.sync(many);
  assert.equal(one.state.bags.length, 120); assert.equal(two.state.bags.length, 120);
});

test("an account that loses its data is refilled from the devices", async () => {
  const cloud = account(), laptop = device([bag(), bag()]);
  await laptop.sync(cloud); cloud.reset(); await laptop.sync(cloud);
  assert.equal([...cloud.bags.values()].filter((item) => item.bag).length, 2);
  assert.equal(laptop.state.bags.length, 2);
});

test("a full account refuses new bags without dropping them or looping", async () => {
  const cloud = account(2), laptop = device([bag(), bag(), bag()]);
  const outcome = await laptop.sync(cloud);
  assert.ok(outcome.full && !outcome.synced);
  assert.equal(laptop.state.bags.length, 3);
});

test("a dropped connection or a full device leaves everything as it was", async () => {
  const cloud = account(), laptop = device([bag()]);
  await assert.rejects(laptop.sync({ ...cloud, push: async () => { throw new Error("offline"); } }));
  assert.equal(laptop.state.bags.length, 1);
  // The reply is lost after the account has saved: the retry must not duplicate or conflict.
  await assert.rejects(laptop.sync({ ...cloud, push: async (changes) => { await cloud.push(changes); throw new Error("lost"); } }));
  const outcome = await laptop.sync(cloud);
  assert.ok(outcome.synced); assert.equal(laptop.state.bags.length, 1); assert.equal(cloud.bags.size, 1);
  const full = device(); full.api.store = () => false;
  assert.equal((await full.sync(cloud)).synced, false);
  assert.equal(full.state.meta.seq, 0, "it asks again rather than skipping what it could not keep");
});

test("an edit made while waiting on the network is never overwritten", async () => {
  const cloud = account(), laptop = device([bag("x")]), tablet = device();
  await laptop.sync(cloud); await tablet.sync(cloud);
  tablet.edit("x", (item) => ({ ...item, name: "Renamed" })); await tablet.sync(cloud);
  await laptop.sync({ feed: async (after) => { const reply = await cloud.feed(after); laptop.edit("x", (item) => wider(item, 27)); return reply; }, push: cloud.push });
  assert.equal(width(laptop.get("x")), 27); assert.equal(laptop.get("x")?.name, "Renamed");
  // Edited again while its own change is being sent.
  laptop.edit("x", (item) => wider(item, 28));
  let once = true;
  await laptop.sync({ feed: cloud.feed, push: async (changes) => { const reply = await cloud.push(changes); if (once) { once = false; laptop.edit("x", (item) => wider(item, 29)); } return reply; } });
  assert.equal(width(cloud.bags.get("x")?.bag ?? undefined), 29);
});

test("three devices in random use always agree, and no design is ever lost", async () => {
  let seed = 7;
  const random = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Math.floor((seed / 0x7fffffff) * n) % n; };
  for (let run = 0; run < 250; run += 1) {
    const cloud = account(), devices = [device(), device(), device()];
    // A design must survive unless someone saw it and then changed or deleted it.
    const live = new Set<number>();
    let next = 100;
    for (let step = 0; step < 40; step += 1) {
      const one = devices[random(3)], action = random(10);
      const target = one.state.bags[random(Math.max(1, one.state.bags.length))];
      if (action < 2 || !target) { next += 1; one.add(bag(`r${run}-${step}`, next)); live.add(next); }
      else if (action < 5) { live.delete(width(target)!); next += 1; const size = next; one.edit(target.id, (item) => wider(item, size)); live.add(size); }
      else if (action < 6) { live.delete(width(target)!); one.remove(target.id); }
      else if (action < 7) one.edit(target.id, (item) => ({ ...item, progress: { cut: [...(item.progress?.cut ?? []), `p${step}`], sewn: [] } }));
      else if (action < 8) await one.sync({ feed: cloud.feed, push: async (changes) => { const reply = await cloud.push(changes); if (random(3) === 0) throw new Error("lost"); return reply; } }).catch(() => undefined);
      else await one.sync(cloud);
    }
    for (let round = 0; round < 4; round += 1) for (const one of devices) await one.sync(cloud);
    const view = (one: ReturnType<typeof device>) => [...one.state.bags].sort((a, b) => (a.id < b.id ? -1 : 1)).map(({ id, name, snapshot, progress }) => ({ id, name, snapshot: { ...snapshot, previewYaw: 0 }, progress: { cut: [...(progress?.cut ?? [])].sort(), sewn: progress?.sewn ?? [] } }));
    assert.ok(same(view(devices[0]), view(devices[1])) && same(view(devices[1]), view(devices[2])), `run ${run} converges`);
    const widths = new Set(devices[0].state.bags.map((item) => width(item)));
    for (const size of live) assert.ok(widths.has(size), `run ${run} keeps design ${size}`);
    for (const one of devices) assert.equal(outgoing({ bags: one.state.bags, meta: one.state.meta }).length, 0, `run ${run} settles`);
  }
});

test("large shelves go up in pieces, and bad ids cannot jam the line", async () => {
  const heavy = () => ({ ...bag(), progress: { cut: Array.from({ length: 120 }, (_, n) => `${n}`.padEnd(80, "x")), sewn: [] } });
  const cloud = account(), laptop = device(Array.from({ length: 60 }, heavy));
  let largest = 0;
  const outcome = await laptop.sync({ feed: cloud.feed, push: (changes) => { largest = Math.max(largest, JSON.stringify({ changes }).length); return cloud.push(changes); } });
  assert.ok(outcome.synced); assert.ok(largest < MAX_BODY_BYTES, `${largest} bytes`);
  assert.equal(cloud.bags.size, 60);
  const [safe] = parseBagStudioState(JSON.stringify({ savedBags: [{ ...bag(), id: "bad_id/../1" }] }), defaultStudioSnapshot).savedBags;
  assert.ok(validId(safe.id), safe.id);
  assert.deepEqual(outgoing({ bags: [], meta: { ...emptyMeta(), deleted: ["bad_id_1", "../x"] } }), []);
});

test("a deletion that lost to newer work is forgotten for good", async () => {
  const cloud = account(), laptop = device(), a = bag();
  laptop.add(a); await laptop.sync(cloud);
  // One tab asked to delete it while another kept editing: it is on the shelf and marked deleted.
  laptop.state.meta.deleted.push(a.id); laptop.edit(a.id, (item) => wider(item, 33));
  await laptop.sync(cloud);
  assert.deepEqual(laptop.state.meta.deleted, []);
  laptop.state.bags = []; await laptop.sync(cloud);
  assert.equal(width(laptop.get(a.id)), 33, "so going missing later restores it instead of deleting it");
});

test("an item already taken is ignored", () => {
  const a = bag(), item: BagItem = { id: a.id, rev: 2, seq: 5, bag: a };
  const first = receive({ bags: [], meta: emptyMeta() }, item);
  const again = receive(first, { ...item, rev: 1, bag: wider(a, 40) });
  assert.equal(again.changed, false); assert.equal(width(again.bags[0]), width(a));
});

// ---- Who gets in

const google = { email_verified: true, firebase: { sign_in_provider: "google.com" } };
function backend(claims: Partial<Claims> | Error, start: Person[] = [{ email: "friend@gmail.com", addedAt: at(0) }]) {
  let people = start;
  const calls: string[] = [];
  const api: BagBackend = {
    verify: async () => { if (claims instanceof Error) throw claims; return { uid: "u1", ...claims } as Claims; },
    isOwner: (email) => email === "owner@example.com",
    isAdmin: (email) => ["owner@example.com", "second@example.com"].includes(email),
    people: async () => people,
    changePeople: async (change) => (people = change(people)),
    feed: async (uid, after) => { calls.push(`feed ${uid} ${after}`); return { seq: 0, bags: [], thumbs: [] }; },
    push: async (uid, changes) => { calls.push(`push ${uid} ${changes.length}`); return { seq: 1, applied: [], conflicts: [], full: [] }; },
    image: async (uid, kind, id) => { calls.push(`image ${uid} ${kind} ${id}`); return null; },
    saveImage: async (uid, kind, id) => { calls.push(`save ${uid} ${kind} ${id}`); },
    now: () => at(9),
  };
  return { handlers: createBagHandlers(api), calls, people: () => people };
}
const ask = (path = "", init: RequestInit = {}) => new Request(`https://example.test/api/bags${path}`, { headers: { authorization: "Bearer t" }, ...init });
const send = (body: unknown, headers: Record<string, string> = {}) => ask("", { method: "POST", headers: { authorization: "Bearer t", "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });

test("only invited Google accounts and administrators get in", async () => {
  const status = async (claims: Partial<Claims> | Error, request = ask()) => (await backend(claims).handlers.feed(request)).status;
  assert.equal(await status({ ...google, email: "friend@gmail.com" }), 200);
  assert.equal(await status({ ...google, email: "FRIEND@GMAIL.COM" }), 200);
  assert.equal(await status({ ...google, email: "owner@example.com" }), 200);
  assert.equal(await status({ ...google, email: "second@example.com" }), 200);
  assert.equal(await status({ ...google, email: "stranger@gmail.com" }), 403);
  assert.equal(await status({ ...google, email: "friend@gmail.com.example.org" }), 403);
  assert.equal(await status({ ...google, email: "friend@gmail.com", email_verified: false }), 403);
  assert.equal(await status({ email: "friend@gmail.com", email_verified: true, firebase: { sign_in_provider: "password" } }), 403);
  assert.equal(await status({ email: "owner@example.com", email_verified: true, firebase: { sign_in_provider: "password" } }), 403);
  assert.equal(await status({ ...google }), 403);
  assert.equal(await status({ ...google, email: "friend@gmail.com", uid: "a/b" }), 403);
  assert.equal(await status(new Error("forged")), 401);
  assert.equal(await status({ ...google, email: "friend@gmail.com" }, new Request("https://example.test/api/bags")), 401);
});

test("every route is guarded", async () => {
  const { handlers, calls } = backend({ ...google, email: "stranger@gmail.com" });
  for (const handler of Object.values(handlers)) {
    const response = await handler(send({ changes: [{ id: "a", baseRev: 0, bag: null }], kind: "thumb", id: "a", data: "x", action: "add", email: "a@b.co" }));
    assert.equal(response.status, 403);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  }
  assert.deepEqual(calls, []);
});

test("only the owner sees or changes the list", async () => {
  for (const email of ["friend@gmail.com", "second@example.com"]) {
    const { handlers, people } = backend({ ...google, email });
    assert.equal((await handlers.people(ask())).status, 403);
    assert.equal((await handlers.changePeople(send({ action: "add", email: "new@gmail.com" }))).status, 403);
    assert.equal(people().length, 1);
  }
  const { handlers, people } = backend({ ...google, email: "owner@example.com" });
  assert.equal((await handlers.changePeople(send({ action: "add", email: "New@Gmail.com " }))).status, 200);
  assert.equal((await handlers.changePeople(send({ action: "add", email: "n.e.w@gmail.com" }))).status, 200);
  assert.deepEqual(people().map((person) => person.email), ["friend@gmail.com", "new@gmail.com"]);
  assert.equal((await handlers.changePeople(send({ action: "add", email: "not an email" }))).status, 400);
  assert.equal((await handlers.changePeople(send({ action: "promote", email: "new@gmail.com" }))).status, 400);
  await handlers.changePeople(send({ action: "remove", email: "ne.w@gmail.com" }));
  assert.deepEqual(people().map((person) => person.email), ["friend@gmail.com"]);
});

test("the first visit is noted once, and addresses match the way Gmail does", async () => {
  const { handlers, people } = backend({ ...google, email: "fri.end@gmail.com" });
  await handlers.feed(ask()); await handlers.feed(ask());
  assert.equal(people()[0].joinedAt, at(9));
  assert.equal(canonicalEmail("J.Doe+bags@GoogleMail.com"), "jdoe@gmail.com");
  assert.equal(canonicalEmail("j.doe+bags@example.com"), "j.doe+bags@example.com");
  assert.equal(findPerson([{ email: "jdoe@example.com", addedAt: "" }], "j.doe@example.com"), undefined);
  assert.ok(!validEmail("a@b") && !validEmail("a b@c.co") && !validEmail("a@b.co,c@d.co") && validEmail("a.b+c@d.co"));
});

test("requests cannot name another account or store anything unexpected", async () => {
  const { handlers, calls } = backend({ ...google, email: "friend@gmail.com" });
  const good = { id: "bag-1", baseRev: 0, bag: { ...bag("bag-1"), uid: "someone-else", extra: "<script>" } };
  assert.equal((await handlers.push(send({ uid: "someone-else", changes: [good] }))).status, 200);
  assert.deepEqual(calls, ["push u1 1"]);
  assert.ok(!JSON.stringify(cleanBag(good.bag, "bag-1")).match(/someone-else|script/));
  assert.equal((await handlers.push(send({ changes: [{ ...good, id: "../people" }] }))).status, 400);
  assert.equal((await handlers.push(send({ changes: [good, good] }))).status, 400);
  assert.equal((await handlers.push(send({ changes: [{ ...good, baseRev: -1 }] }))).status, 400);
  assert.equal((await handlers.push(send({ changes: [{ ...good, bag: undefined }] }))).status, 400);
  assert.equal((await handlers.push(send({ changes: [] }))).status, 400);
  assert.equal((await handlers.push(send("{"))).status, 400);
  assert.equal((await handlers.push(send({ changes: [good] }, { "content-type": "text/plain" }))).status, 415);
  assert.equal((await handlers.push(send(JSON.stringify({ changes: [good], pad: "x".repeat(1_000_000) })))).status, 413);
  assert.equal((await handlers.feed(ask("?after=-1"))).status, 400);
  assert.equal((await handlers.feed(ask("?after=abc"))).status, 400);
  const png = "data:image/png;base64,iVBORw0KGgo=";
  assert.equal((await handlers.saveImage(send({ kind: "photo", id: "photo-1", data: png }))).status, 200);
  for (const body of [{ kind: "thumb", id: "a/b", data: png }, { kind: "other", id: "a", data: png }, { kind: "photo", id: "a", data: "data:image/svg+xml;base64,PHN2Zz4=" }, { kind: "photo", id: "a", data: "javascript:alert(1)" }, { kind: "photo", id: "a", data: `${png}" onerror="x` }]) {
    assert.equal((await handlers.saveImage(send(body))).status, 400);
  }
  assert.equal((await handlers.saveImage(send({ kind: "thumb", id: "a", data: `data:image/png;base64,${"A".repeat(200_000)}` }))).status, 413);
  assert.equal((await handlers.image(ask("?kind=people&id=access"))).status, 404);
});

test("a server fault says the bags are safe and leaks nothing", async () => {
  const { handlers } = backend({ ...google, email: "friend@gmail.com" });
  const broken = createBagHandlers({ ...backend({ ...google, email: "friend@gmail.com" }), verify: async () => ({ uid: "u", ...google, email: "owner@example.com" }), isOwner: () => true, isAdmin: () => true, people: async () => [], changePeople: async () => [], feed: async () => { throw new Error("secret path"); }, push: async () => { throw new Error(); }, image: async () => null, saveImage: async () => undefined });
  const log = console.error; console.error = () => undefined;
  const response = await broken.feed(ask()); console.error = log;
  assert.equal(response.status, 503); assert.ok(!(await response.text()).includes("secret"));
  assert.ok(handlers);
});

test("links opened inside chat apps are sent to a real browser, and real browsers are left alone", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
  const pixel = "Mozilla/5.0 (Linux; Android 16; Pixel 10";
  const cases: [string, "ios" | "android" | null][] = [
    [`${iphone} Mobile/15E148 [FBAN/MessengerForiOS;FBAV/530.0;FBDV/iPhone17,1]`, "ios"],
    [`${iphone} Mobile/15E148 Instagram 400.0.0.1`, "ios"],
    [`${iphone} Mobile/15E148`, "ios"],
    [`${iphone} Version/19.1 Mobile/15E148 Safari/604.1`, null],
    [`${iphone} CriOS/142.0 Mobile/15E148 Safari/604.1`, null],
    [`${pixel}; wv) AppleWebKit/537.36 Version/4.0 Chrome/142.0 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/530.0;]`, "android"],
    [`${pixel}; wv) AppleWebKit/537.36 Chrome/142.0 Mobile Safari/537.36`, "android"],
    [`${pixel}) AppleWebKit/537.36 Chrome/142.0 Mobile Safari/537.36`, null],
    [`${pixel}) AppleWebKit/537.36 SamsungBrowser/29.0 Chrome/136.0 Mobile Safari/537.36`, null],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/19.1 Safari/605.1.15", null],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/142.0 Safari/537.36", null],
  ];
  for (const [agent, expected] of cases) assert.equal(inAppBrowser(agent), expected, agent);
  assert.equal(escapeHref("ios", "https://monosyth.com/bag-studio#bag=abc"), "x-safari-https://monosyth.com/bag-studio#bag=abc");
  const intent = escapeHref("android", "https://monosyth.com/bag-studio#bag=abc");
  assert.ok(intent.startsWith("intent://monosyth.com/bag-studio#bag=abc#Intent;scheme=https;") && intent.includes(encodeURIComponent("https://monosyth.com/bag-studio#bag=abc")));
  // What Android makes of it: everything before the last # is the address.
  const address = (href: string) => href.slice(0, href.lastIndexOf("#")).replace("intent://", "https://");
  assert.equal(address(intent), "https://monosyth.com/bag-studio#bag=abc");
  assert.equal(address(escapeHref("android", "https://monosyth.com/bag-studio")), "https://monosyth.com/bag-studio");
});
