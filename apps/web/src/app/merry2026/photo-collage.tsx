/* eslint-disable @next/next/no-img-element -- these photos are already sized and served from Firebase Storage */
import allPhotos from "@/lib/wedding/photos.json";
import styles from "./photo-collage.module.css";

type Treatment = "print" | "bare" | "gilt";
type Accent = "trees-left" | "trees-right" | "star-left" | "star-right" | "tape" | "tape-left" | "sparkles";

type Pick = {
  id: number;
  alt: string;
  span: 2 | 3 | 4 | 6;
  shape: "tall" | "portrait" | "wide" | "fill";
  treatment: Treatment;
  accents?: Accent[];
  tilt?: number;
  caption?: string;
  focus?: string;
};

/** Twelve favourites, in the order of the day. Each row's photos share a height. */
const picks: Pick[] = [
  { id: 15, alt: "The Chapel of the Flowers welcome sign for Dallas and Scott, with their rings and boutonnière", span: 3, shape: "portrait", treatment: "print", tilt: -2, accents: ["tape"], caption: "07 · 31 · 26", focus: "50% 40%" },
  { id: 19, alt: "Dallas and Scott walking back up the aisle under a ceiling of white flowers", span: 3, shape: "portrait", treatment: "bare", accents: ["star-right", "trees-left"], focus: "50% 60%" },
  { id: 162, alt: "Their red and white heart cake surrounded by playing cards, poker chips and champagne", span: 6, shape: "wide", treatment: "gilt", accents: ["trees-right", "sparkles"], focus: "50% 30%" },
  { id: 42, alt: "Dallas and Scott kissing at the altar", span: 2, shape: "tall", treatment: "bare", accents: ["star-left"], focus: "55% 50%" },
  { id: 58, alt: "Dallas and Scott in front of a glowing heart arch of white flowers", span: 2, shape: "tall", treatment: "print", tilt: 1.5, caption: "Forever", focus: "45% 60%" },
  { id: 52, alt: "Black and white photo of Dallas and Scott playfully posing for the camera in the chapel", span: 2, shape: "tall", treatment: "gilt", focus: "40% 50%" },
  { id: 163, alt: "The engraved cake knife and server resting on playing cards and poker chips", span: 4, shape: "wide", treatment: "print", tilt: -1, accents: ["tape-left"], caption: "Lucky in love", focus: "50% 45%" },
  { id: 186, alt: "Dallas and Scott tossing playing cards into the air beside their cake", span: 2, shape: "fill", treatment: "bare", accents: ["trees-left"], focus: "45% 50%" },
  { id: 127, alt: "Dallas and Scott relaxing on a red sofa under the lights", span: 3, shape: "portrait", treatment: "gilt", accents: ["star-right"], focus: "55% 60%" },
  { id: 242, alt: "Dallas and Scott together at a bright red and gold bar", span: 3, shape: "portrait", treatment: "print", tilt: 2, caption: "Cheers", focus: "50% 55%" },
  { id: 246, alt: "Dallas and Scott posing in red bar chairs beneath a glittering ceiling", span: 3, shape: "portrait", treatment: "bare", accents: ["trees-right", "star-left"], focus: "50% 60%" },
  { id: 257, alt: "Dallas and Scott beneath the glowing red California Hotel neon sign", span: 3, shape: "portrait", treatment: "print", tilt: -1.5, accents: ["tape-left"], caption: "Just married", focus: "50% 70%" },
];

const byId = new Map(allPhotos.map((photo) => [photo.id, photo]));

/** The gallery's thumb and view files fit inside a 720 and 2200 px square, so a portrait file is narrower than that. */
function fittedWidth(photo: { width: number; height: number }, box: number) {
  return Math.round(Math.min(box, photo.width) * Math.min(1, photo.width / photo.height));
}

function Star({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="-16 -16 32 32" aria-hidden="true">
      <path d="M0 -15 L2 -2 L15 0 L2 2 L0 15 L-2 2 L-15 0 L-2 -2 Z" />
    </svg>
  );
}

function Trees({ className, uid, flip = false }: { className: string; uid: string; flip?: boolean }) {
  const id = `collage-dots-${uid}`;
  return (
    <svg className={className} viewBox="0 0 104 120" aria-hidden="true" style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <defs>
        <pattern id={id} width="4" height="4" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="0.7" fill="rgb(0 0 0 / 0.28)" />
        </pattern>
      </defs>
      <polygon points="4,120 18,46 32,120" fill="#2f6f62" />
      <polygon points="4,120 18,46 32,120" fill={`url(#${id})`} />
      <polygon points="28,120 50,8 72,120" fill="#1f4a37" />
      <polygon points="28,120 50,8 72,120" fill={`url(#${id})`} />
      <polygon points="68,120 82,62 96,120" fill="#c9a24a" />
      <polygon points="68,120 82,62 96,120" fill={`url(#${id})`} />
    </svg>
  );
}

function Accents({ accents, uid }: { accents: Accent[]; uid: number }) {
  return (
    <>
      {accents.includes("tape") ? <span className={`${styles.tape} ${styles.tapeTop}`} aria-hidden="true" /> : null}
      {accents.includes("tape-left") ? <span className={`${styles.tape} ${styles.tapeCorner}`} aria-hidden="true" /> : null}
      {accents.includes("star-left") ? <Star className={`${styles.star} ${styles.starLeft}`} /> : null}
      {accents.includes("star-right") ? <Star className={`${styles.star} ${styles.starRight}`} /> : null}
      {accents.includes("trees-left") ? <Trees className={`${styles.trees} ${styles.treesLeft}`} uid={`${uid}-l`} /> : null}
      {accents.includes("trees-right") ? <Trees className={`${styles.trees} ${styles.treesRight}`} uid={`${uid}-r`} flip /> : null}
      {accents.includes("sparkles") ? (
        <span className={styles.sparkles} aria-hidden="true">
          <Star className={styles.sparkleBig} />
          <Star className={styles.sparkleSmall} />
          <Star className={styles.sparkleTiny} />
        </span>
      ) : null}
    </>
  );
}

export function PhotoCollage() {
  return (
    <section className={styles.collage} aria-labelledby="photos-heading">
      <header className={styles.intro}>
        <div className={styles.divider} aria-hidden="true"><span /></div>
        <h2 id="photos-heading" className={styles.heading}>Our Wedding</h2>
        <p className={styles.place}>Las Vegas · July 31, 2026</p>
      </header>

      <ul className={styles.grid}>
        {picks.map((pick) => {
          const photo = byId.get(pick.id);
          if (!photo) return null;
          const sizes = pick.span === 6 ? "(max-width: 620px) 92vw, 640px" : pick.span >= 3 ? "(max-width: 620px) 92vw, 330px" : "(max-width: 620px) 92vw, 220px";
          return (
            <li
              key={pick.id}
              className={`${styles.item} ${styles[`span${pick.span}`]} ${styles[pick.shape]} ${styles[pick.treatment]}`}
              style={pick.tilt ? ({ "--tilt": `${pick.tilt}deg` } as React.CSSProperties) : undefined}
            >
              <figure className={styles.figure}>
                <div className={styles.frame}>
                  <img
                    src={photo.thumb}
                    srcSet={`${photo.thumb} ${fittedWidth(photo, 720)}w, ${photo.view} ${fittedWidth(photo, 2200)}w`}
                    sizes={sizes}
                    width={photo.width}
                    height={photo.height}
                    alt={pick.alt}
                    loading="lazy"
                    decoding="async"
                    style={pick.focus ? { objectPosition: pick.focus } : undefined}
                  />
                </div>
                {pick.caption ? <figcaption className={styles.caption}>{pick.caption}</figcaption> : null}
              </figure>
              {pick.accents ? <Accents accents={pick.accents} uid={pick.id} /> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
