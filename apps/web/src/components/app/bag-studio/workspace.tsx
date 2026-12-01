"use client";

import Link from "next/link";
import { cloneElement, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type ReactElement, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { BagClient } from "@/lib/bags/client";
import type { Access } from "@/lib/bags/local";
import { MAX_SAVED_BAGS, encodeBagStudioShare, type SavedBagDesign } from "@/lib/sewing/bag-studio-storage";
import { starters } from "./constants";
import { CutView, Layout, groupColor } from "./cut-view";
import { deriveBag, fabricNeeds, planText, shoppingList } from "./derive";
import { DesignPanel, type DesignStep } from "./design-panel";
import { defaultFabrics } from "@/lib/sewing/fabric-look";
import { finishedSize, inches, pretty } from "./format";
import { BagGrid, StarterGrid } from "./gallery";
import { Icon } from "./glyphs";
import { People } from "./people-dialog";
import { patternPageCount, patternPages, patternSvg, type Paper } from "./print-pattern";
import { SewView } from "./sew-view";
import { StepDiagram } from "./step-diagram";
import { Stage, type StageView } from "./stage";
import { useStudio, type Studio } from "./use-studio";
import { photosUsed, useSync, type SyncState } from "./use-sync";
import styles from "./studio.module.css";

type View = "design" | "cut" | "sew";

function Mark() {
  return (
    <svg viewBox="0 0 64 64" width="30" height="30" aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill="currentColor" />
      <path d="M32 13v38M13 32h38M18.6 18.6l26.8 26.8M18.6 45.4l26.8-26.8" fill="none" stroke="#f3ede3" strokeWidth="5.5" strokeLinecap="round" />
      <circle cx="32" cy="32" r="7" fill="#1f6e6c" stroke="currentColor" strokeWidth="3" />
    </svg>
  );
}

export type BagAccount = {
  client: BagClient;
  email: string;
  access: Access;
  /** Only for the bags-only sign-in. Someone here through /app signs out there. */
  signOut: ((forget: { photos: string[]; bags: string[] } | null) => Promise<void>) | null;
};

type Session = BagAccount & { owner: string; sync: SyncState; leave: () => void; showPeople: () => void };

const saveText: Record<SyncState, string> = {
  waiting: "Saving…", synced: "Saved", offline: "Saved on this device", denied: "Saved on this device",
  full: "Your account is full", "device-full": "This device is out of room",
};

export function BagWorkspace({ owner, account, onAccess, onDenied }: { owner: string; account: BagAccount; onAccess: (access: Access) => void; onDenied: (message: string, expired: boolean) => void }) {
  const studio = useStudio(owner);
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  const sync = useSync({ owner, client: account.client, flush: studio.flush, version: studio.version, onAccess, onDenied,
    onCopy: (name) => setNotice({ text: `This bag also changed on another device. Your version is saved as “${name}”.` }) });
  const [people, setPeople] = useState(false);
  const [leaving, setLeaving] = useState<"checking" | "unsaved" | null>(null);
  const [confirm, setConfirm] = useState<SavedBagDesign | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 7000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function leave() {
    setLeaving("checking");
    const safe = await sync.run();
    if (safe && !(studio.current && !studio.current.id)) {
      await account.signOut?.({ photos: photosUsed(studio.bags), bags: studio.bags.map((bag) => bag.id) });
    } else setLeaving("unsaved");
  }
  const session: Session = { ...account, owner, sync: sync.state, leave: () => void leave(), showPeople: () => setPeople(true) };
  const say = (text: string) => setNotice({ text });

  return (
    <div className={styles.app}>
      {studio.current
        ? <Editor studio={studio} session={session} onNotice={say} onRemove={setConfirm} />
        : <Home studio={studio} session={session} onRemove={setConfirm} />}
      {people ? <Dialog title="People" onClose={() => setPeople(false)}><People client={account.client} onNotice={say} /></Dialog> : null}
      {leaving === "checking" ? <div className={styles.notice} role="status" data-show>Saving before you sign out…</div> : null}
      {leaving === "unsaved" ? (
        <ConfirmDialog title="Some changes are only on this device" body="They could not reach your account just now. You can sign out anyway: they stay in this browser, and are saved the next time you sign in here." action="Sign out" keep="Stay"
          onClose={() => setLeaving(null)} onConfirm={() => void account.signOut?.(null)} />
      ) : null}
      <div className={styles.notice} role="status" aria-live="polite" data-show={notice ? true : undefined}>{notice?.text}</div>
      {confirm ? (
        <ConfirmDialog title={`Delete “${confirm.name}”?`} body="This bag and its progress will be gone from all your devices." action="Delete bag"
          onClose={() => setConfirm(null)} onConfirm={() => { studio.remove(confirm.id); setNotice({ text: `Deleted ${confirm.name}` }); setConfirm(null); }} />
      ) : null}
    </div>
  );
}

function Home({ studio, session, onRemove }: { studio: Studio; session: Session; onRemove: (bag: SavedBagDesign) => void }) {
  const start = (id: string) => {
    const starter = starters.find((item) => item.id === id);
    if (starter) studio.start(starter.name, starter.snapshot);
  };
  return (
    <>
      <header className={styles.top}>
        <HomeLink session={session} />
        <strong className={styles.topTitle}>Bag studio</strong>
        <div className={styles.topActions}><AccountMenu session={session} /></div>
      </header>
      <main className={styles.home}>
        {studio.bags.length ? (
          <section aria-labelledby="mine">
            <h1 id="mine">Your bags</h1>
            {studio.full ? <p className={styles.lead}>The shelf is full at {MAX_SAVED_BAGS} bags. Delete one to save another.</p> : null}
            <BagGrid bags={studio.bags} owner={session.owner} full={studio.full} onOpen={studio.open} onDuplicate={studio.duplicate} onRemove={onRemove} />
          </section>
        ) : (
          <div className={styles.welcome}>
            <h1>What are you making?</h1>
            <p className={styles.lead}>Pick the closest bag. You can change every measurement, and the pattern, fabric and sewing steps follow along.</p>
          </div>
        )}
        <section aria-labelledby="start">
          {studio.bags.length ? <h2 id="start">Start a new one</h2> : <h2 id="start" className={styles.srOnly}>Starting points</h2>}
          <StarterGrid onStart={start} disabled={studio.full} />
        </section>
        <p className={styles.fine}>{session.sync === "synced" || session.sync === "waiting" ? "Bags save by themselves to your account, so they are on every device you sign in to." : "Bags are saved on this device, and will reach your account when it can be reached."}</p>
      </main>
    </>
  );
}

function Editor({ studio, session, onNotice, onRemove }: { studio: Studio; session: Session; onNotice: (text: string) => void; onRemove: (bag: SavedBagDesign) => void }) {
  const current = studio.current!;
  const { snapshot, progress } = current;
  const derived = useMemo(() => deriveBag(snapshot), [snapshot]);
  const [view, setView] = useState<View>("design");
  const [step, setStep] = useState<DesignStep>("size");
  const [stage, setStage] = useState<StageView>("bag");
  const [shelf, setShelf] = useState(false);
  const [menu, setMenu] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [leaving, setLeaving] = useState<{ run: () => void } | null>(null);
  const { undo, redo, tweak, edit } = studio;
  /** A bag the full shelf could not take is only lost if its owner says so. */
  const leave = (run: () => void) => { if (current.id) run(); else setLeaving({ run }); };

  // The gallery may have been scrolled; every bag opens at the top.
  useEffect(() => { window.scrollTo({ top: 0 }); }, [current.id]);
  const goTo = (next: View) => { setView(next); window.scrollTo({ top: 0 }); };

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target instanceof HTMLInputElement && !["range", "checkbox", "color"].includes(target.type);
      if (!(event.metaKey || event.ctrlKey) || event.altKey || typing || document.querySelector("dialog[open]")) return;
      const key = event.key.toLowerCase();
      if (key === "z") { event.preventDefault(); if (event.shiftKey) redo(); else undo(); }
      if (key === "y") { event.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [redo, undo]);

  const changeStep = (next: DesignStep) => {
    setStep(next);
    if (window.matchMedia("(max-width: 820px)").matches) window.scrollTo({ top: 0 });
    // Show the part being decided, without taking the flat pattern away from someone using it.
    setStage((now) => (now === "flat" ? now : next === "inside" ? "inside" : "bag"));
  };
  const onYaw = useCallback((previewYaw: number) => tweak({ previewYaw }), [tweak]);

  async function copy(text: string, done: string) {
    try { await navigator.clipboard.writeText(text); onNotice(done); } catch { onNotice("Copying was blocked by the browser"); }
  }
  const share = () => copy(`${window.location.origin}${window.location.pathname}#bag=${encodeBagStudioShare(snapshot, current.name)}`,
    Object.values(snapshot.fabrics ?? {}).some((look) => typeof look === "object" && "print" in look && look.print === "photo") ? "Link copied. Your fabric photos are not part of it." : "Link copied");
  const download = () => {
    const url = URL.createObjectURL(new Blob([patternSvg(snapshot, derived, current.name)], { type: "image/svg+xml" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(current.name || "bag").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "bag"}-panel.svg`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const local = { saving: "Saving…", saved: "", full: "Shelf is full, not saved", error: "Could not save in this browser" }[studio.status];
  const status = local || saveText[session.sync];
  const trouble = studio.status === "full" || studio.status === "error" || session.sync === "full" || session.sync === "device-full";
  const { owner } = session;

  return (
    <>
      <header className={styles.top}>
        <HomeLink session={session} />
        <button type="button" className={styles.shelfButton} onClick={() => setShelf(true)}>My bags</button>
        <div className={styles.name}>
          <input aria-label="Bag name" value={current.name} maxLength={80} placeholder="Name this bag" onChange={(event) => studio.rename(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
          <span data-trouble={trouble || undefined} role="status">{status}</span>
        </div>
        <nav className={styles.views} aria-label="Bag views">
          {([["design", "Design"], ["cut", "Cut"], ["sew", "Sew"]] as const).map(([id, label]) => (
            <button type="button" key={id} aria-current={view === id ? "page" : undefined} onClick={() => goTo(id)}>{label}</button>
          ))}
        </nav>
        <div className={styles.topActions} data-view={view}>
          <button type="button" className={styles.iconButton} aria-label="Undo" title="Undo" disabled={!studio.canUndo} onClick={undo}><Icon name="undo" /></button>
          <button type="button" className={styles.iconButton} aria-label="Redo" title="Redo" disabled={!studio.canRedo} onClick={redo}><Icon name="redo" /></button>
          <Menu open={menu} onOpen={setMenu} label="Print and share" trigger={<button type="button" className={styles.shareButton} aria-label="Print and share menu"><span>Print and share</span><Icon name="more" /></button>}>
            <button type="button" role="menuitem" onClick={() => { setMenu(false); setPrinting(true); }}><Icon name="print" />Print</button>
            <button type="button" role="menuitem" onClick={() => { setMenu(false); void share(); }}><Icon name="link" />Copy share link</button>
            <button type="button" role="menuitem" onClick={() => { setMenu(false); void copy(planText(current.name, snapshot, derived, fabricNeeds(snapshot, derived)), "Plan copied"); }}><Icon name="copy" />Copy plan as text</button>
            <button type="button" role="menuitem" disabled={!derived.ready} onClick={() => { setMenu(false); download(); }}><Icon name="download" />Download SVG</button>
            <button type="button" role="menuitem" disabled={!current.id || studio.full} onClick={() => { setMenu(false); if (current.id) { studio.duplicate(current.id); onNotice("Now editing a copy"); } }}><Icon name="plus" />Make a copy</button>
            <div className={styles.accountInMenu}><AccountItems session={session} close={() => setMenu(false)} /></div>
          </Menu>
          <AccountMenu session={session} />
        </div>
      </header>

      <main className={styles.main} data-view={view}>
        {view === "design" ? (
          <div className={styles.design}>
            <Stage snapshot={snapshot} derived={derived} view={stage} onView={setStage} onEdit={edit} onYaw={onYaw} owner={owner} bagId={current.id} />
            <DesignPanel snapshot={snapshot} derived={derived} onEdit={edit} step={step} onStep={changeStep} onDone={() => goTo("cut")} />
          </div>
        ) : null}
        {view === "cut" ? (
          <CutView snapshot={snapshot} derived={derived} progress={progress} onEdit={edit} onToggle={(id) => studio.toggleProgress("cut", id)} onClear={() => studio.clearProgress("cut")} onSew={() => goTo("sew")} />
        ) : null}
        {view === "sew" ? (
          <SewView key={current.id ?? "draft"} snapshot={snapshot} derived={derived} progress={progress} onToggle={(id, on) => studio.toggleProgress("sewn", id, on)} onClear={() => studio.clearProgress("sewn")} />
        ) : null}
      </main>

      {shelf ? (
        <Dialog title="My bags" onClose={() => setShelf(false)} wide>
          <button type="button" className={styles.primary} onClick={() => { setShelf(false); leave(() => studio.close()); }}><Icon name="plus" />New bag</button>
          {studio.full ? <p className={styles.lead}>The shelf is full at {MAX_SAVED_BAGS} bags. Delete one to save another.</p> : null}
          <BagGrid bags={studio.bags} owner={owner} openId={current.id} full={studio.full} onRemove={onRemove}
            onOpen={(id) => { setShelf(false); if (id !== current.id) leave(() => { studio.open(id); goTo("design"); }); }}
            onDuplicate={(id) => { setShelf(false); studio.duplicate(id); goTo("design"); onNotice("Now editing a copy"); }} />
        </Dialog>
      ) : null}
      {leaving ? (
        <ConfirmDialog title={`Leave “${current.name || "this bag"}” unsaved?`} body={`The shelf is full at ${MAX_SAVED_BAGS} bags, so this one has nowhere to go. Delete a bag from My bags to keep it.`} action="Leave it"
          onClose={() => setLeaving(null)} onConfirm={() => { const run = leaving.run; setLeaving(null); run(); }} />
      ) : null}
      {printing ? <PrintDialog studio={studio} onClose={() => setPrinting(false)} onNotice={onNotice} /> : null}
      <PrintSheet studio={studio} />
    </>
  );
}

function HomeLink({ session }: { session: Session }) {
  return session.access.admin
    ? <Link href="/app" className={styles.mark} aria-label="Back to your studio"><Mark /></Link>
    : <Link href="/" className={styles.mark} aria-label="monosyth.com"><Mark /></Link>;
}

function AccountMenu({ session }: { session: Session }) {
  const [open, setOpen] = useState(false);
  return (
    <Menu open={open} onOpen={setOpen} label="Account" trigger={<button type="button" className={styles.avatar} aria-label="Account"><span>{session.email.slice(0, 1).toUpperCase() || "•"}</span></button>}>
      <AccountItems session={session} close={() => setOpen(false)} />
    </Menu>
  );
}

function AccountItems({ session, close }: { session: Session; close: () => void }) {
  return (
    <>
      <p>{session.email}<small>{saveText[session.sync]}</small></p>
      {session.access.owner ? <button type="button" role="menuitem" onClick={() => { close(); session.showPeople(); }}><Icon name="plus" />People</button> : null}
      {session.access.admin ? <Link role="menuitem" href="/app"><Icon name="back" />Your studio</Link> : null}
      {session.signOut ? <button type="button" role="menuitem" onClick={() => { close(); session.leave(); }}><Icon name="next" />Sign out</button> : null}
    </>
  );
}

function Menu({ open, onOpen, label, trigger, children }: { open: boolean; onOpen: (open: boolean) => void; label: string; trigger: ReactElement<ButtonHTMLAttributes<HTMLButtonElement>>; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  // Hidden ones belong to another screen size.
  const items = () => [...(root.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not(:disabled)") ?? [])].filter((item) => item.offsetParent !== null);
  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>("[role=menuitem]:not(:disabled)")?.focus();
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) onOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [onOpen, open]);
  return (
    <div className={styles.menu} ref={root} onKeyDown={(event) => {
      if (!open) return;
      if (event.key === "Escape") { onOpen(false); root.current?.querySelector<HTMLElement>("button")?.focus(); }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const list = items();
        list[(list.indexOf(document.activeElement as HTMLElement) + (event.key === "ArrowDown" ? 1 : -1) + list.length) % list.length]?.focus();
      }
    }}>
      {cloneElement(trigger, { "aria-haspopup": "menu", "aria-expanded": open, onClick: () => onOpen(!open) })}
      {open ? <div role="menu" aria-label={label}>{children}</div> : null}
    </div>
  );
}

function Dialog({ title, wide, onClose, children }: { title: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={ref} className={styles.dialog} data-wide={wide || undefined} aria-label={title}
      onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div>
        <header><h2>{title}</h2><button type="button" className={styles.iconButton} aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>
        {children}
      </div>
    </dialog>
  );
}

function ConfirmDialog({ title, body, action, keep = "Keep it", onClose, onConfirm }: { title: string; body: string; action: string; keep?: string; onClose: () => void; onConfirm: () => void }) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p className={styles.lead}>{body}</p>
      <div className={styles.dialogActions}>
        <button type="button" className={styles.quiet} onClick={onClose}>{keep}</button>
        <button type="button" className={styles.danger} onClick={onConfirm}>{action}</button>
      </div>
    </Dialog>
  );
}

function PrintDialog({ studio, onClose, onNotice }: { studio: Studio; onClose: () => void; onNotice: (text: string) => void }) {
  const { snapshot, name } = studio.current!;
  const derived = useMemo(() => deriveBag(snapshot), [snapshot]);
  const [paper, setPaper] = useState<Paper>("letter");
  const pages = patternPageCount(derived, paper);

  const printPages = () => {
    const frame = document.createElement("iframe");
    frame.title = "Pattern pages";
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0";
    frame.srcdoc = patternPages(snapshot, derived, name, paper);
    frame.onload = () => {
      const target = frame.contentWindow;
      if (!target) { onNotice("The print window could not open"); return; }
      target.onafterprint = () => window.setTimeout(() => frame.remove(), 500);
      target.focus();
      target.print();
    };
    document.body.append(frame);
    onClose();
  };

  return (
    <Dialog title="Print" onClose={onClose}>
      <div className={styles.printChoice}>
        <div><h3>Cutting and sewing plan</h3><p>What to buy, what to cut, the fabric layout, and every sewing step with its drawing.</p></div>
        <button type="button" className={styles.primary} onClick={() => { onClose(); window.setTimeout(() => window.print(), 80); }}>Print plan</button>
      </div>
      <div className={styles.printChoice}>
        <div>
          <h3>Full-size pattern</h3>
          <p>The body panel on {pages.total} {pages.total === 1 ? "sheet" : "sheets"} to tape together{pages.total === 1 ? "" : `, ${pages.columns} across and ${pages.rows} down`}. Print at 100%.</p>
          <div className={styles.segmented} role="group" aria-label="Paper">
            {([["letter", "Letter"], ["a4", "A4"]] as const).map(([id, label]) => <button type="button" key={id} aria-pressed={paper === id} onClick={() => setPaper(id)}>{label}</button>)}
          </div>
        </div>
        <button type="button" className={styles.primary} disabled={!derived.ready} onClick={printPages}>Print pattern</button>
      </div>
    </Dialog>
  );
}

/** Only visible on paper. */
function PrintSheet({ studio }: { studio: Studio }) {
  const { name } = studio.current!;
  // Nobody is looking at this, so it waits for a pause before redrawing every step.
  const snapshot = useDeferredValue(studio.current!.snapshot);
  const [on, setOn] = useState(false);
  useEffect(() => {
    // Committed before the browser takes its picture of the page.
    const before = () => flushSync(() => setOn(true));
    const ready = () => setOn(true);
    const idle = window.setTimeout(ready, 600);
    window.addEventListener("beforeprint", before);
    return () => { window.clearTimeout(idle); window.removeEventListener("beforeprint", before); };
  }, []);
  const derived = useMemo(() => deriveBag(snapshot), [snapshot]);
  const needs = useMemo(() => (on ? fabricNeeds(snapshot, derived) : []), [derived, on, snapshot]);
  if (!on) return null;
  const fabrics = snapshot.fabrics ?? defaultFabrics;
  return (
    <div className={styles.print} aria-hidden="true">
      <h1>{name.trim() || "Untitled bag"}</h1>
      <p>{finishedSize(derived.plan, snapshot.bodyRecipe)}. {inches(derived.plan.seamAllowance)} seams.</p>
      {derived.problems.map((problem) => <p key={problem}><strong>Fix first: {problem}</strong></p>)}
      <h2>What to buy</h2>
      <table><tbody>{shoppingList(snapshot, derived, needs).map((item) => <tr key={item.id}><th>{item.label}</th><td>{item.amount}</td><td>{item.detail}</td></tr>)}</tbody></table>
      <h2>What to cut</h2>
      <table><tbody>{derived.pieces.map((piece) => <tr key={piece.id}><td><i className={styles.printBox} /></td><th>{piece.patch === undefined ? null : <i className={styles.printSwatch} style={{ background: groupColor("patchwork", fabrics, piece.patch) }} />}{piece.name}<small>{piece.group === "strap" ? "webbing" : piece.group}</small></th><td>Cut {piece.quantity}</td><td>{inches(piece.width)} × {inches(piece.height)}</td><td>{piece.note}</td></tr>)}</tbody></table>
      <h2>How it lays out</h2>
      <div className={styles.printLayouts}>{needs.map((need) => <Layout key={need.id} need={need} widest={Math.max(...needs.map((item) => item.bolt?.usableWidth ?? 0))} color={groupColor(need.group, fabrics, need.patch)} />)}</div>
      <section className={styles.printSew}>
        <h2>How to sew it</h2>
        {derived.steps.map((step, index) => (
          <article key={step.id} className={styles.printStep}>
            {index === 0 || derived.steps[index - 1].phase !== step.phase ? <h3>{step.phase}</h3> : null}
            <div className={styles.printArt}><StepDiagram kind={step.kind} snapshot={snapshot} derived={derived} fabrics={fabrics} /></div>
            <div className={styles.printText}>
              <h4><span>{index + 1}</span>{pretty(step.title)}<i aria-hidden="true" /></h4>
              {step.warning ? <p className={styles.printWarning}>{pretty(step.warning)}</p> : null}
              {step.body.map((line) => <p key={line}>{pretty(line)}</p>)}
              {step.checkpoint ? <p className={styles.printCheck}><strong>Check</strong>{pretty(step.checkpoint)}</p> : null}
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
