import type { CSSProperties } from "react";
import Image from "next/image";
import { FeaturedPhoto, PhotoCollage } from "./photo-collage";
import { CopyButton } from "./copy-button";
import { honeymoonFund, newsletter } from "./content";
import { paymentLogos } from "./payment-logos";
import { FontPreloads } from "@/fonts";
import "@/fonts/letter.css";
import styles from "./page.module.css";

type PaymentName = keyof typeof paymentLogos;

function brand(name: PaymentName) {
  return { "--brand": paymentLogos[name].color } as CSSProperties;
}

function Logo({ name }: { name: PaymentName }) {
  const logo = paymentLogos[name];
  // Venmo's mark is its wordmark, so it stands alone; the others are symbols shown beside the name.
  if (name === "venmo") {
    return (
      <span className={styles.logo}>
        <svg className={styles.wordmark} viewBox="0 9.6 24 4.8" role="img" aria-label={logo.title} focusable="false"><path d={logo.path} fill={logo.color} /></svg>
      </span>
    );
  }
  return (
    <span className={styles.logo}>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={logo.path} fill={logo.color} /></svg>
      <span className={styles.methodName}>{logo.title}</span>
    </span>
  );
}

function Trees({ side }: { side: "left" | "right" }) {
  const id = `dots-${side}`;
  return (
    <svg className={`${styles.trees} ${side === "left" ? styles.treesLeft : styles.treesRight}`} viewBox="0 0 120 210" aria-hidden="true">
      <defs>
        <pattern id={id} width="4" height="4" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="0.7" fill="rgb(0 0 0 / 0.28)" />
        </pattern>
      </defs>
      {side === "left" ? (
        <>
          <polygon points="4,210 18,82 30,210" fill="#2f6f62" />
          <polygon points="4,210 18,82 30,210" fill={`url(#${id})`} />
          <polygon points="28,210 52,40 74,210" fill="#1f4a37" />
          <polygon points="28,210 52,40 74,210" fill={`url(#${id})`} />
          <polygon points="72,210 86,112 100,210" fill="#c9a24a" />
          <polygon points="72,210 86,112 100,210" fill={`url(#${id})`} />
          <g className={styles.star} transform="translate(52 22)"><path d="M0 -14 L2 -2 L14 0 L2 2 L0 14 L-2 2 L-14 0 L-2 -2 Z" /></g>
        </>
      ) : (
        <>
          <polygon points="20,210 34,120 48,210" fill="#c9a24a" />
          <polygon points="20,210 34,120 48,210" fill={`url(#${id})`} />
          <polygon points="44,210 66,40 88,210" fill="#2f6f62" />
          <polygon points="44,210 66,40 88,210" fill={`url(#${id})`} />
          <polygon points="86,210 100,96 116,210" fill="#1f4a37" />
          <polygon points="86,210 100,96 116,210" fill={`url(#${id})`} />
          <g className={styles.star} transform="translate(66 22)"><path d="M0 -14 L2 -2 L14 0 L2 2 L0 14 L-2 2 L-14 0 L-2 -2 Z" /></g>
        </>
      )}
    </svg>
  );
}

export default function ChristmasNewsletterPage() {
  const { venmo, cashApp, zelle } = honeymoonFund;
  const hasFund = Boolean(venmo || cashApp || zelle.value);

  return (
    <main className={styles.page}>
      <FontPreloads set="letter" />
      <article className={styles.card}>
        <header className={styles.banner}>
          <Trees side="left" />
          <Trees side="right" />
          <svg className={styles.topStar} viewBox="-16 -16 32 32" aria-hidden="true">
            <path d="M0 -14 L2 -2 L14 0 L2 2 L0 14 L-2 2 L-14 0 L-2 -2 Z" />
          </svg>
          <h1 className={styles.title}>{newsletter.title}</h1>
          <p className={styles.subtitle}>{newsletter.subtitle}</p>
          <div className={styles.divider} aria-hidden="true"><span /></div>
        </header>

        <div className={styles.letter}>
          <FeaturedPhoto />
          {newsletter.paragraphs.map((text, index) => (
            <p key={index} className={index === 0 ? styles.lead : undefined}>{text}</p>
          ))}

          <div className={styles.signOff}>
            <p className={styles.closing}>{newsletter.signOff}</p>
            <p className={styles.signature}>{newsletter.signature}</p>
          </div>
        </div>

        <section className={styles.address} aria-labelledby="address-heading">
          <h2 id="address-heading" className={styles.sectionLabel}>{newsletter.address.heading}</h2>
          <address className={styles.addressText}>
            {newsletter.address.lines.map((line) => <span key={line}>{line}</span>)}
          </address>
          <CopyButton value={newsletter.address.lines.join(", ")} label="address" tone="light" />
        </section>

        {hasFund ? (
          <section className={styles.fund} aria-labelledby="fund-heading">
            <h2 id="fund-heading" className={styles.sectionLabel}>{honeymoonFund.heading}</h2>
            <p className={styles.fundNote}>{honeymoonFund.note}</p>
            <ul className={styles.methods}>
              {venmo ? (
                <li>
                  <a className={styles.method} style={brand("venmo")} href={`https://venmo.com/u/${encodeURIComponent(venmo)}`} target="_blank" rel="noopener noreferrer">
                    <Logo name="venmo" />
                    <span className={styles.methodHandle}>@{venmo}</span>
                    <Image className={styles.qr} src="/merry2026/venmo-qr.svg" alt="" width={132} height={132} unoptimized />
                    <span className={styles.methodAction}>Scan with your phone, or click to open Venmo</span>
                  </a>
                </li>
              ) : null}
              {cashApp ? (
                <li>
                  <a className={styles.method} style={brand("cashApp")} href={`https://cash.app/$${encodeURIComponent(cashApp)}`} target="_blank" rel="noopener noreferrer">
                    <Logo name="cashApp" />
                    <span className={styles.methodHandle}>${cashApp}</span>
                    <Image className={styles.qr} src="/merry2026/cashapp-qr.svg" alt="" width={132} height={132} unoptimized />
                    <span className={styles.methodAction}>Scan with your phone, or click to open Cash App</span>
                  </a>
                </li>
              ) : null}
              {zelle.value ? (
                <li>
                  <div className={styles.method} style={brand("zelle")}>
                    <Logo name="zelle" />
                    <span className={styles.methodHandle}>{zelle.display || zelle.value}</span>
                    <span className={styles.methodHint}>
                      {zelle.name ? `Sends to ${zelle.name}. ` : ""}Open your bank app, choose Zelle, and send to this number.
                    </span>
                    <CopyButton value={zelle.value} label="Zelle phone number" tone="light" />
                  </div>
                </li>
              ) : null}
            </ul>
          </section>
        ) : null}

        <PhotoCollage />

        <footer className={styles.footer}>
          <div className={styles.divider} aria-hidden="true"><span /></div>
        </footer>
      </article>
    </main>
  );
}
