import { BagError, MAX_BODY_BYTES, readChanges, readImage, validId, type BagChange, type Feed, type ImageKind, type PushResult } from "./model";
import { MAX_PEOPLE, addPerson, findPerson, removePerson, validEmail, type Person } from "./people";

export type Claims = { uid: string; email?: string; email_verified?: boolean; firebase?: { sign_in_provider?: string } };
export type BagUser = { uid: string; email: string; owner: boolean; admin: boolean };

export type BagBackend = {
  verify: (token: string) => Promise<Claims>;
  isOwner: (email: string) => boolean;
  isAdmin: (email: string) => boolean;
  people: () => Promise<Person[]>;
  /** Runs inside a transaction, so two edits to the list cannot erase each other. */
  changePeople: (change: (people: Person[]) => Person[]) => Promise<Person[]>;
  feed: (uid: string, after: number) => Promise<Feed>;
  push: (uid: string, changes: BagChange[]) => Promise<PushResult>;
  image: (uid: string, kind: ImageKind, id: string) => Promise<string | null>;
  saveImage: (uid: string, kind: ImageKind, id: string, data: string) => Promise<void>;
  now?: () => string;
};

const headers = { "Cache-Control": "private, no-store", Vary: "Authorization", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });

async function readBody(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new BagError("Send JSON.", 415);
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let text = "", bytes = 0;
  // Counted as it streams, so a missing Content-Length cannot get around the limit.
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > MAX_BODY_BYTES) { await reader.cancel(); throw new BagError("That is too much to save at once.", 413); }
    text += decoder.decode(value, { stream: true });
  }
  try { return JSON.parse(text + decoder.decode()); } catch { throw new BagError("That could not be read."); }
}

/** The account always comes from the verified token. Nothing a browser sends can name another one. */
export async function requireBagUser(request: Request, backend: BagBackend): Promise<BagUser> {
  const token = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) throw new BagError("Sign in to open your bags.", 401);
  let claims: Claims;
  try { claims = await backend.verify(token); } catch { throw new BagError("Your sign-in has expired. Please sign in again.", 401); }
  const email = claims.email?.trim().toLowerCase() ?? "";
  // Only Google vouches for who holds a Gmail address, so other sign-in methods never match an invitation.
  if (!claims.uid || claims.uid.includes("/") || !email || claims.email_verified !== true || claims.firebase?.sign_in_provider !== "google.com") {
    throw new BagError("Sign in with your Google account.", 403);
  }
  const owner = backend.isOwner(email), admin = owner || backend.isAdmin(email);
  if (!admin) {
    const person = findPerson(await backend.people(), email);
    if (!person) throw new BagError("This account has not been invited yet.", 403);
    if (!person.joinedAt) {
      const now = backend.now?.() ?? new Date().toISOString();
      await backend.changePeople((people) => people.map((item) => (item.email === person.email ? { ...item, joinedAt: item.joinedAt ?? now } : item)));
    }
  }
  return { uid: claims.uid, email, owner, admin };
}

type Handler = (request: Request) => Promise<Response>;

function guarded(backend: BagBackend, run: (request: Request, user: BagUser) => Promise<Response>): Handler {
  return async (request) => {
    try {
      return await run(request, await requireBagUser(request, backend));
    } catch (error) {
      if (error instanceof BagError) return reply({ error: error.message }, error.status);
      console.error("Bag studio request failed", error instanceof Error ? error.name : "Unknown error");
      return reply({ error: "Your bags could not be reached. They are still on this device." }, 503);
    }
  };
}

export function createBagHandlers(backend: BagBackend) {
  const ownerOnly = (user: BagUser) => { if (!user.owner) throw new BagError("Only the owner can change who is invited.", 403); };
  return {
    feed: guarded(backend, async (request, user) => {
      const after = Number(new URL(request.url).searchParams.get("after") ?? 0);
      if (!Number.isSafeInteger(after) || after < 0) throw new BagError("Send a valid position.");
      return reply({ ...(await backend.feed(user.uid, after)), owner: user.owner, admin: user.admin });
    }),
    push: guarded(backend, async (request, user) => reply(await backend.push(user.uid, readChanges(await readBody(request))))),
    image: guarded(backend, async (request, user) => {
      const params = new URL(request.url).searchParams;
      const kind = params.get("kind"), id = params.get("id");
      if ((kind !== "photo" && kind !== "thumb") || !validId(id)) throw new BagError("That picture could not be found.", 404);
      return reply({ data: await backend.image(user.uid, kind, id) });
    }),
    saveImage: guarded(backend, async (request, user) => {
      const { kind, id, data } = readImage(await readBody(request));
      await backend.saveImage(user.uid, kind, id, data);
      return reply({ ok: true });
    }),
    people: guarded(backend, async (_request, user) => { ownerOnly(user); return reply({ people: await backend.people() }); }),
    changePeople: guarded(backend, async (request, user) => {
      ownerOnly(user);
      const body = (await readBody(request)) as { action?: unknown; email?: unknown } | null;
      const email = typeof body?.email === "string" ? body.email : "";
      if (!validEmail(email)) throw new BagError("That does not look like an email address.");
      if (body?.action === "remove") return reply({ people: await backend.changePeople((people) => removePerson(people, email)) });
      if (body?.action !== "add") throw new BagError("Choose add or remove.");
      const now = backend.now?.() ?? new Date().toISOString();
      return reply({
        people: await backend.changePeople((people) => {
          if (people.length >= MAX_PEOPLE && !findPerson(people, email)) throw new BagError(`Up to ${MAX_PEOPLE} people can be invited.`);
          return addPerson(people, email, now);
        }),
      });
    }),
  };
}
