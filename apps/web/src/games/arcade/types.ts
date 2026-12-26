import type { ChallengeSpec, Submission } from "@toli/shared/games/challenge";

/**
 * What every arcade game screen gets. Solo and daily games run here on the
 * device. In a challenge round they report what you did (`onDone`) so the
 * server can replay it; the game never reports its own score.
 */
export interface ArcadeProps {
  seed: number;
  mode: "solo" | "daily" | "challenge";
  spec?: ChallengeSpec;
  /** Server time the challenge ends, in this device's clock. */
  deadline?: number;
  onDone?: (sub: Submission, shown: string) => void;
  /** Solo: a fresh seed for "play again" / "new deal". */
  onRestart?: () => number;
}
