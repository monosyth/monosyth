import { FontPreloads, moveFonts } from "@/fonts";
import "@/fonts/move.css";
import styles from "@/components/move/identity.module.css";

export default function MoveLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${moveFonts} ${styles.identity}`}>
      <FontPreloads set="move" />
      {children}
    </div>
  );
}
