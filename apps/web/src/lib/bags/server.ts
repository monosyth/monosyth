import "server-only";
import { getFirebaseAdminAuth, getFirebaseAdminDb } from "@/lib/firebase/admin";
import { isMonosythAdminEmail } from "@/lib/auth/admin";
import { isTrackerOwner } from "@/lib/projects/auth";
import type { SavedBagDesign } from "@/lib/sewing/bag-studio-storage";
import { createBagHandlers, type BagBackend } from "./http";
import { BagError, MAX_BAG_RECORDS, MAX_LIVE_BAGS, MAX_PHOTOS, MAX_WRITES_PER_DAY, type BagItem, type PushResult } from "./model";
import { readPeople } from "./people";

// Firestore rules deny every client access to these collections. Only this authenticated API reaches them.
const userRef = (uid: string) => getFirebaseAdminDb().collection("bagStudioUsers").doc(uid);
const accessRef = () => getFirebaseAdminDb().collection("bagStudio").doc("access");

type StoredBag = { seq: number; rev: number; json: string | null };
const item = (id: string, data: StoredBag): BagItem => ({ id, rev: data.rev, seq: data.seq, bag: data.json === null ? null : (JSON.parse(data.json) as SavedBagDesign) });

type Head = { seq?: number; bags?: number; photos?: number; records?: number; day?: string; writes?: number };

/** Counts toward a daily allowance far above real use, so one account cannot run up the bill. */
function spend(head: Head, writes: number): Pick<Head, "day" | "writes"> {
  const day = new Date().toISOString().slice(0, 10);
  const used = (head.day === day ? Number(head.writes ?? 0) : 0) + writes;
  if (used > MAX_WRITES_PER_DAY) throw new BagError("That is a lot of saving for one day. It will continue tomorrow, and nothing is lost meanwhile.", 429);
  return { day, writes: used };
}

export const bagBackend: BagBackend = {
  // Checked for revocation, so ending someone's sessions takes effect at once.
  verify: (token) => getFirebaseAdminAuth().verifyIdToken(token, true),
  isOwner: (email) => isTrackerOwner({ email, email_verified: true }),
  isAdmin: isMonosythAdminEmail,
  people: async () => readPeople((await accessRef().get()).data()?.people),
  changePeople: (change) => getFirebaseAdminDb().runTransaction(async (transaction) => {
    const next = change(readPeople((await transaction.get(accessRef())).data()?.people));
    transaction.set(accessRef(), { people: next });
    return next;
  }),
  feed: async (uid, after) => {
    const ref = userRef(uid);
    const head = Number((await ref.get()).data()?.seq ?? 0);
    // Nothing new, or a device ahead of a restored database: start it over from the beginning.
    if (head === after) return { seq: head, bags: [], thumbs: [] };
    const from = after > head ? 0 : after;
    const [bags, thumbs] = await Promise.all([
      ref.collection("bags").where("seq", ">", from).where("seq", "<=", head).orderBy("seq").get(),
      ref.collection("thumbs").where("seq", ">", from).where("seq", "<=", head).orderBy("seq").select("seq").get(),
    ]);
    return { seq: head, bags: bags.docs.map((doc) => item(doc.id, doc.data() as StoredBag)), thumbs: thumbs.docs.map((doc) => doc.id) };
  },
  push: (uid, changes) => getFirebaseAdminDb().runTransaction(async (transaction) => {
    const ref = userRef(uid);
    const refs = changes.map((change) => ref.collection("bags").doc(change.id));
    const [head, ...docs] = await transaction.getAll(ref, ...refs);
    let seq = Number(head.data()?.seq ?? 0);
    let live = Number(head.data()?.bags ?? 0);
    let records = Number(head.data()?.records ?? 0);
    const result: PushResult = { seq, applied: [], conflicts: [], full: [] };
    changes.forEach((change, index) => {
      const current = docs[index].exists ? (docs[index].data() as StoredBag) : null;
      const rev = current?.rev ?? 0;
      if (rev !== change.baseRev) {
        if (current) result.conflicts.push(item(change.id, current));
        // Known to the device but not here: treat it as deleted at revision 0, and it will be sent again as new.
        else result.conflicts.push({ id: change.id, rev: 0, seq: 0, bag: null });
        return;
      }
      const was = current !== null && current.json !== null, will = change.bag !== null;
      if (!was && !will) { result.applied.push({ id: change.id, rev }); return; }
      if (!was && will && (live >= MAX_LIVE_BAGS || (!current && records >= MAX_BAG_RECORDS))) { result.full.push(change.id); return; }
      if (!current) records += 1;
      live += Number(will) - Number(was);
      seq += 1;
      transaction.set(refs[index], { seq, rev: rev + 1, json: change.bag ? JSON.stringify(change.bag) : null } satisfies StoredBag);
      if (!will) transaction.delete(ref.collection("thumbs").doc(change.id));
      result.applied.push({ id: change.id, rev: rev + 1 });
    });
    if (seq !== result.seq) transaction.set(ref, { seq, bags: live, records, ...spend(head.data() ?? {}, seq - result.seq) }, { merge: true });
    result.seq = seq;
    return result;
  }),
  image: async (uid, kind, id) => {
    const data = (await userRef(uid).collection(kind === "photo" ? "photos" : "thumbs").doc(id).get()).data()?.data;
    return typeof data === "string" ? data : null;
  },
  saveImage: (uid, kind, id, data) => getFirebaseAdminDb().runTransaction(async (transaction) => {
    const ref = userRef(uid);
    const target = ref.collection(kind === "photo" ? "photos" : "thumbs").doc(id);
    const bag = ref.collection("bags").doc(id);
    const [head, existing, owner] = await transaction.getAll(ref, target, bag);
    if (kind === "photo") {
      // Photo ids are never reused, so a second copy of one is just a retry.
      if (existing.exists) return;
      const count = Number(head.data()?.photos ?? 0);
      if (count >= MAX_PHOTOS) throw new BagError("There is no more room for fabric photos.", 409);
      transaction.set(target, { data });
      transaction.set(ref, { photos: count + 1, ...spend(head.data() ?? {}, 1) }, { merge: true });
      return;
    }
    if (!owner.exists || (owner.data() as StoredBag).json === null) return;
    const seq = Number(head.data()?.seq ?? 0) + 1;
    transaction.set(target, { data, seq });
    transaction.set(ref, { seq, ...spend(head.data() ?? {}, 1) }, { merge: true });
  }),
};

export const bagHandlers = createBagHandlers(bagBackend);
