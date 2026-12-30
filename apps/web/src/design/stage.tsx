import type { CSSProperties } from "react";
import type { QuizCategory } from "@toli/shared/games/quizCategories";
import { usePicture } from "./pictures";

/** The stage curtain, dyed. The picture is plain grey cloth; the colour does the rest, and stands alone until the picture is here. */
export const curtain = (color: string): CSSProperties => ({
  backgroundColor: color,
  backgroundImage: "radial-gradient(120% 90% at 50% 0%, transparent 30%, rgb(0 0 0 / .5) 100%), url(/stage/curtain.webp)",
  backgroundSize: "100% 100%, cover",
  backgroundPosition: "center top",
  backgroundBlendMode: "normal, multiply",
});

/** Two lamps from above. Only light: nothing to read in it. */
export function Beams({ className }: { className?: string }) {
  return (
    <span className={className ?? "pointer-events-none absolute inset-0"} aria-hidden>
      <span className="absolute inset-0" style={{ background: "conic-gradient(from 152deg at 12% -12%, transparent 0deg, rgb(255 244 214 / .20) 9deg, transparent 22deg), conic-gradient(from 186deg at 88% -12%, transparent 0deg, rgb(255 244 214 / .20) 13deg, transparent 22deg)" }} />
    </span>
  );
}

/** What colour the curtain is for each kind of question. All dark enough for ivory text. */
export const TOPIC_DYE: Record<QuizCategory, string> = { cricket: "#2b7a4f", bollywood: "#a02a44", gk: "#2467a3", science: "#6a48b8", tech: "#1f6f78", culture: "#b3561f" };
/** Where each kind of question has its picture: a strip and a place in it. */
const TOPIC_ART: Record<QuizCategory, [strip: "stage/topics" | "cards/pictures", at: number, of: number]> = {
  cricket: ["cards/pictures", 5, 16],
  bollywood: ["stage/topics", 0, 4],
  gk: ["stage/topics", 1, 4],
  science: ["stage/topics", 2, 4],
  tech: ["stage/topics", 3, 4],
  culture: ["cards/pictures", 6, 16],
};
export function TopicArt({ cat, className }: { cat: QuizCategory; className?: string }) {
  const [strip, at, of] = TOPIC_ART[cat], ready = usePicture(strip);
  if (!ready) return null;
  return <span className={className} style={{ aspectRatio: "1", backgroundImage: `url(/${strip}.webp)`, backgroundSize: `${of * 100}% 100%`, backgroundPosition: `${(at / (of - 1)) * 100}% 0`, filter: "drop-shadow(0 8px 10px rgb(0 0 0 / .4))" }} aria-hidden data-topic={cat} />;
}

/** Three lamps that come on one after the other while everyone reads what to do. */
export function ReadyLamps() {
  return (
    <span className="flex justify-center gap-3" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="lamp h-5 w-5 rounded-full" style={{ animationDelay: `${300 + i * 750}ms` }} />
      ))}
    </span>
  );
}
