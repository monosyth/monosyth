import type { BagChange, Feed, ImageKind, PushResult } from "./model";
import type { Person } from "./people";

export class BagRequestError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export type BagFeed = Feed & { owner: boolean; admin: boolean };

export function createBagClient(getToken: () => Promise<string>) {
  async function call<T>(path: string, body?: unknown): Promise<T> {
    const token = await getToken();
    const response = await fetch(`/api/bags${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: "no-store",
    });
    const result = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) throw new BagRequestError(result.error ?? "Your bags could not be reached.", response.status);
    return result as T;
  }
  return {
    feed: (after: number) => call<BagFeed>(`?after=${after}`),
    push: (changes: BagChange[]) => call<PushResult>("", { changes }),
    image: async (kind: ImageKind, id: string) => (await call<{ data: string | null }>(`/images?kind=${kind}&id=${encodeURIComponent(id)}`)).data,
    saveImage: (kind: ImageKind, id: string, data: string) => call<{ ok: true }>("/images", { kind, id, data }),
    people: async () => (await call<{ people: Person[] }>("/people")).people,
    changePeople: async (action: "add" | "remove", email: string) => (await call<{ people: Person[] }>("/people", { action, email })).people,
  };
}

export type BagClient = ReturnType<typeof createBagClient>;
