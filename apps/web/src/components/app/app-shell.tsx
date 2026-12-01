"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

import { useAuth } from "@/components/auth/auth-provider";
import { RecentBags } from "@/components/app/recent-bags";
import { ProfileEditor } from "@/components/app/profile-editor";
import { WeatherBackfill } from "@/components/app/weather-backfill";
import styles from "@/components/app/studio-home.module.css";
import type { Board, Project } from "@/lib/projects/model";

function Mark() {
  return (
    <svg viewBox="0 0 64 64" width="35" height="35" aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill="currentColor" />
      <path d="M32 13v38M13 32h38M18.6 18.6l26.8 26.8M18.6 45.4l26.8-26.8" fill="none" stroke="#f3ede3" strokeWidth="5.5" strokeLinecap="round" />
      <circle cx="32" cy="32" r="7" fill="#1f6e6c" stroke="currentColor" strokeWidth="3" />
    </svg>
  );
}

function Brand() {
  return <Link href="/" className={styles.brand} aria-label="monosyth.com home"><Mark /><span>monosyth</span><em>studio</em></Link>;
}

function formatTimestamp(value: string | null) {
  return value
    ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value))
    : "Not yet";
}

function greeting(hour: number) {
  return hour < 5 ? "Still up" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

/** The greeting depends on the visitor's clock, so it settles after the first paint. */
function useGreeting() {
  const [text, setText] = useState("Hello");
  useEffect(() => {
    const update = () => setText(greeting(new Date().getHours()));
    const frame = window.requestAnimationFrame(update);
    const timer = window.setInterval(update, 60_000);
    return () => { window.cancelAnimationFrame(frame); window.clearInterval(timer); };
  }, []);
  return text;
}

export function AppShell() {
  const { error, isConfigured, isWorking, profile, profileError, signInWithGoogle, signOut, status, user } = useAuth();
  const hello = useGreeting();

  if (status !== "signed_in") {
    return (
      <div className={styles.gate}>
        <Brand />
        <span className={styles.gateArt}><Image src="/app/bag-studio/patchwork.webp" alt="" width={560} height={560} unoptimized priority /></span>
        <div>
          <h1>Your studio</h1>
          <p>Bags, quilts, projects and weather, all in one place. Sign in with an approved Google account.</p>
          <div className={styles.gateActions}>
            <button type="button" className={styles.primary} onClick={() => void signInWithGoogle()} disabled={!isConfigured || isWorking || status === "loading"}>
              {status === "loading" ? "Checking your sign-in…" : isWorking ? "Working…" : "Sign in with Google"}
            </button>
            <Link href="/" className={styles.quiet}>Back to monosyth.com</Link>
          </div>
          {!isConfigured ? <p className={styles.error}>Firebase keys are missing. Add them in <code>apps/web/.env.local</code> and turn on Google sign-in.</p> : null}
          {error ? <p className={styles.error} role="alert">{error}</p> : null}
        </div>
      </div>
    );
  }

  const firstName = (profile?.displayName ?? user?.displayName ?? "").split(" ")[0];
  const links = (profile?.links ?? []).filter((link) => /^https?:\/\//i.test(link));

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <Brand />
        <button type="button" className={styles.quiet} onClick={() => void signOut()} disabled={isWorking}>{isWorking ? "Signing out…" : "Sign out"}</button>
      </header>

      <main className={styles.main}>
        <h1>{hello}{firstName ? `, ${firstName}` : ""}</h1>

        <div className={styles.grid}>
          <article className={`${styles.tile} ${styles.bags}`}>
            <Link href="/app/bag-studio" className={styles.cover} aria-label="Bag studio">
              <Image src="/app/bag-studio/patchwork.webp" alt="" width={560} height={560} unoptimized priority />
              <Image src="/app/bag-studio/dopp.webp" alt="" width={560} height={560} unoptimized priority />
            </Link>
            <div className={styles.tileText}>
              <h2><Link href="/app/bag-studio">Bag studio</Link></h2>
              <p>Design a bag, see it in 3D, then cut and sew it</p>
              <RecentBags owner={user?.uid ?? ""} />
            </div>
          </article>

          <JournalTile />

          <Tile href="/app/quilt-guide" title="Quilt field guide" detail="Precut math, block recipes and cutting plans" className={styles.quilt}>
            <Image src="/quilt-guide/block-sampler.png" alt="" width={768} height={512} sizes="(max-width: 820px) 100vw, 33vw" />
          </Tile>
          <Tile href="/weather" title="Weather" detail="The station, the birds and the window outside" className={styles.weather}>
            <CameraFrame />
          </Tile>
          <Tile href="/shop" title="Pattern shop" detail="Trellis quilts and Monosyth Type" className={styles.shop}>
            <Image src="/shop/seaside-trellis.jpg" alt="" width={724} height={543} sizes="(max-width: 820px) 100vw, 33vw" />
          </Tile>
          <Tile href="/app/possum-payday" title="Possum Payday" detail="Family fortune reels and the Goat Rodeo" className={styles.possum}>
            <Image src="/possum-payday/og.png" alt="" width={866} height={455} sizes="(max-width: 820px) 100vw, 50vw" />
          </Tile>
          <Tile href="/rsvp" title="Dallas in Vegas" detail="Guests, events and RSVPs" className={styles.vegas}>
            <Image src="/rsvp-images/dallas-hero.webp" alt="" width={660} height={891} sizes="(max-width: 820px) 100vw, 50vw" />
          </Tile>
        </div>

        {links.length || profile?.bio ? (
          <section className={styles.desk} aria-labelledby="desk-title">
            <h2 id="desk-title">On your desk</h2>
            {profile?.bio ? <p className={styles.notes}>{profile.bio}</p> : null}
            {links.length ? (
              <ul>{links.map((link) => <li key={link}><a href={link} target="_blank" rel="noreferrer">{link.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")}</a></li>)}</ul>
            ) : null}
          </section>
        ) : null}

        <section className={styles.settings} aria-label="Studio settings">
          <Drawer title="Notes and links">
            <ProfileEditor key={`${user?.uid ?? "guest"}:${profile?.updatedAt ?? profile?.createdAt ?? "new"}`} />
          </Drawer>
          <Drawer title="Weather archive"><WeatherBackfill /></Drawer>
          <Drawer title="Account">
            <dl className={styles.account}>
              <div><dt>Email</dt><dd>{profile?.email ?? user?.email ?? "Unknown"}</dd></div>
              <div><dt>Last sign-in</dt><dd>{formatTimestamp(profile?.lastLoginAt ?? null)}</dd></div>
              <div><dt>Created</dt><dd>{formatTimestamp(profile?.createdAt ?? null)}</dd></div>
              <div><dt>Signs in with</dt><dd>{profile?.providerIds.map((id) => id.replace("google.com", "Google")).join(", ") || "Google"}</dd></div>
              <div><dt>User ID</dt><dd>{profile?.uid ?? user?.uid ?? "Unknown"}</dd></div>
            </dl>
            {profileError ? <p className={styles.error}>{profileError}</p> : null}
          </Drawer>
        </section>
      </main>
    </div>
  );
}

function Tile({ href, title, detail, className, children }: { href: string; title: string; detail: string; className: string; children: ReactNode }) {
  return (
    <Link href={href} className={`${styles.tile} ${className}`}>
      <span className={styles.cover}>{children}</span>
      <span className={styles.tileText}>
        <strong>{title}</strong>
        <span>{detail}</span>
      </span>
    </Link>
  );
}

/** The station camera's latest daylight frame. A plain tile stands in when it is offline. */
function CameraFrame() {
  const [missing, setMissing] = useState(false);
  if (missing) return <span className={styles.sky} aria-hidden="true" />;
  // Live frame with its own short cache, so the image optimizer is left out.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/api/weather/station-camera?variant=thumbnail" alt="" onError={() => setMissing(true)} />;
}

/** The next useful step on whatever was worked on last. */
function JournalTile() {
  const { user } = useAuth();
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!user) return;
    let live = true;
    void (async () => {
      try {
        const token = await user.getIdToken();
        const response = await fetch("/api/projects", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
        if (!response.ok) throw new Error("Journal unavailable");
        const board = (await response.json()) as Board;
        if (live) setProjects(board.projects.filter((project) => project.nextStep.trim() && ["active", "waiting", "review"].includes(project.status)).slice(0, 4));
      } catch {
        if (live) setFailed(true);
      }
    })();
    return () => { live = false; };
  }, [user]);

  return (
    <Link href="/projects" className={`${styles.tile} ${styles.journal}`}>
      <strong>Project journal</strong>
      {failed || projects?.length === 0 ? (
        <span className={styles.journalEmpty}>Progress, decisions and the next useful step</span>
      ) : (
        <ul aria-busy={projects === null}>
          {(projects ?? [null, null, null]).map((project, index) => (
            <li key={project?.id ?? index}>
              {project ? <><b>{project.name}</b><span>{project.nextStep}</span></> : <><i /><i /></>}
            </li>
          ))}
        </ul>
      )}
    </Link>
  );
}

function Drawer({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className={styles.drawer}>
      <summary>{title}</summary>
      <div>{children}</div>
    </details>
  );
}
