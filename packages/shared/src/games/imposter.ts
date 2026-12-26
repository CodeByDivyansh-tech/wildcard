/**
 * Imposter: everyone gets the secret word except the imposter(s), who only
 * know the category. Players give one-word clues, discuss, then vote someone
 * out. The server keeps roles private: a player's role and word are only ever
 * in that player's own state message.
 */

export interface WordEntry {
  word: string;
  /** Clues a computer player might give when it knows the word. */
  clues: string[];
}

export const IMPOSTER_WORDS: Record<string, WordEntry[]> = {
  Food: [
    { word: "Samosa", clues: ["Triangle", "Fried", "Chutney", "Potato"] },
    { word: "Biryani", clues: ["Rice", "Hyderabad", "Spicy", "Dum"] },
    { word: "Dosa", clues: ["Crispy", "Sambar", "Breakfast", "Batter"] },
    { word: "Pani puri", clues: ["Tangy", "Street", "Crunch", "Mint"] },
    { word: "Jalebi", clues: ["Sweet", "Swirl", "Syrup", "Orange"] },
    { word: "Vada pav", clues: ["Mumbai", "Bun", "Garlic", "Snack"] },
  ],
  Places: [
    { word: "Airport", clues: ["Boarding", "Luggage", "Runway", "Gate"] },
    { word: "Hospital", clues: ["Doctor", "Ward", "Nurse", "Medicine"] },
    { word: "Cinema", clues: ["Popcorn", "Screen", "Ticket", "Interval"] },
    { word: "Railway station", clues: ["Platform", "Chai", "Coolie", "Announcement"] },
    { word: "Beach", clues: ["Sand", "Waves", "Sunset", "Shells"] },
    { word: "Temple", clues: ["Bell", "Prasad", "Shoes", "Prayer"] },
  ],
  Sports: [
    { word: "Cricket", clues: ["Bat", "Over", "Wicket", "Six"] },
    { word: "Kabaddi", clues: ["Raid", "Breath", "Tackle", "Mat"] },
    { word: "Badminton", clues: ["Shuttle", "Net", "Smash", "Racket"] },
    { word: "Football", clues: ["Goal", "Kick", "Penalty", "Striker"] },
    { word: "Chess", clues: ["King", "Checkmate", "Board", "Knight"] },
    { word: "Carrom", clues: ["Striker", "Queen", "Pocket", "Powder"] },
  ],
  Animals: [
    { word: "Elephant", clues: ["Trunk", "Huge", "Tusks", "Grey"] },
    { word: "Peacock", clues: ["Feathers", "Dance", "Blue", "Rain"] },
    { word: "Tiger", clues: ["Stripes", "Jungle", "Roar", "Orange"] },
    { word: "Camel", clues: ["Desert", "Hump", "Rajasthan", "Thirsty"] },
    { word: "Monkey", clues: ["Banana", "Tree", "Tail", "Mischief"] },
    { word: "Parrot", clues: ["Green", "Talks", "Beak", "Cage"] },
  ],
  Things: [
    { word: "Umbrella", clues: ["Rain", "Fold", "Handle", "Monsoon"] },
    { word: "Pressure cooker", clues: ["Whistle", "Kitchen", "Steam", "Dal"] },
    { word: "Ceiling fan", clues: ["Blades", "Summer", "Spin", "Breeze"] },
    { word: "Auto rickshaw", clues: ["Meter", "Three", "Yellow", "Horn"] },
    { word: "Kite", clues: ["String", "Sky", "Sankranti", "Wind"] },
    { word: "Guitar", clues: ["Strings", "Strum", "Music", "Chords"] },
  ],
};

/** Vague clues a computer imposter might try, per category. */
export const BLUFFS: Record<string, string[]> = {
  Food: ["Tasty", "Hot", "Plate", "Hungry", "Snack"],
  Places: ["Crowded", "Visit", "Busy", "City", "Building"],
  Sports: ["Team", "Score", "Win", "Player", "Fun"],
  Animals: ["Wild", "Big", "Zoo", "Nature", "Fast"],
  Things: ["Home", "Useful", "Daily", "Small", "Everyone"],
};

export const CLUE_MS = 40_000;
export const DISCUSS_MS = 40_000;
export const VOTE_MS = 30_000;
export const MAX_ROUNDS = 3;

/** Clean a clue: letters, digits, spaces and a few marks, max 20 characters, trimmed. */
export function cleanClue(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.normalize("NFC").replace(/[^\p{L}\p{N} '\-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 20);
  return s.length ? s : null;
}

/** Who goes out: the single most-voted player; a tie or most "skip" votes means nobody. */
export function tallyVotes(votes: Record<string, string>): { out: string | null; counts: Record<string, number> } {
  const counts: Record<string, number> = {};
  for (const v of Object.values(votes)) counts[v] = (counts[v] ?? 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (!top.length || top[0][0] === "skip") return { out: null, counts };
  if (top[1] && top[1][1] === top[0][1]) return { out: null, counts };
  return { out: top[0][0], counts };
}
