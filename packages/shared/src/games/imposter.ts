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
    { word: "Idli", clues: ["Steamed", "Soft", "White", "Breakfast"] },
    { word: "Paratha", clues: ["Stuffed", "Butter", "Tawa", "Curd"] },
    { word: "Rasgulla", clues: ["Bengal", "Spongy", "White", "Syrup"] },
    { word: "Gulab jamun", clues: ["Sweet", "Brown", "Wedding", "Round"] },
    { word: "Momos", clues: ["Steamed", "Dumpling", "Chilli", "Street"] },
    { word: "Butter chicken", clues: ["Gravy", "Naan", "Creamy", "Delhi"] },
    { word: "Chole bhature", clues: ["Punjabi", "Puffed", "Heavy", "Chickpeas"] },
    { word: "Pav bhaji", clues: ["Mumbai", "Butter", "Mash", "Bun"] },
    { word: "Ice cream", clues: ["Cold", "Cone", "Scoop", "Summer"] },
    { word: "Pizza", clues: ["Cheese", "Slice", "Oven", "Topping"] },
    { word: "Maggi", clues: ["Noodles", "Hostel", "Quick", "Masala"] },
    { word: "Popcorn", clues: ["Cinema", "Salty", "Bucket", "Butter"] },
    { word: "Mango", clues: ["Summer", "King", "Yellow", "Juicy"] },
    { word: "Chai", clues: ["Cutting", "Ginger", "Morning", "Cup"] },
    { word: "Lassi", clues: ["Curd", "Thick", "Punjab", "Glass"] },
    { word: "Papad", clues: ["Thin", "Crunchy", "Roasted", "Side"] },
    { word: "Halwa", clues: ["Sweet", "Ghee", "Carrot", "Winter"] },
    { word: "Chocolate", clues: ["Brown", "Bar", "Gift", "Melt"] },
    { word: "Khichdi", clues: ["Simple", "Sick", "Dal", "Comfort"] },
  ],
  Places: [
    { word: "Airport", clues: ["Boarding", "Luggage", "Runway", "Gate"] },
    { word: "Hospital", clues: ["Doctor", "Ward", "Nurse", "Medicine"] },
    { word: "Cinema", clues: ["Popcorn", "Screen", "Ticket", "Interval"] },
    { word: "Railway station", clues: ["Platform", "Chai", "Coolie", "Announcement"] },
    { word: "Beach", clues: ["Sand", "Waves", "Sunset", "Shells"] },
    { word: "Temple", clues: ["Bell", "Prasad", "Shoes", "Prayer"] },
    { word: "Library", clues: ["Quiet", "Shelves", "Borrow", "Reading"] },
    { word: "School", clues: ["Bell", "Uniform", "Blackboard", "Homework"] },
    { word: "Metro station", clues: ["Token", "Escalator", "Underground", "Platform"] },
    { word: "Gym", clues: ["Weights", "Sweat", "Treadmill", "Mirror"] },
    { word: "Zoo", clues: ["Cages", "Tickets", "Family", "Wild"] },
    { word: "Supermarket", clues: ["Trolley", "Aisle", "Billing", "Discount"] },
    { word: "Bank", clues: ["Locker", "Token", "Queue", "Money"] },
    { word: "Post office", clues: ["Stamp", "Letter", "Red", "Parcel"] },
    { word: "Swimming pool", clues: ["Dive", "Blue", "Lane", "Float"] },
    { word: "Police station", clues: ["Uniform", "Jeep", "Complaint", "Lockup"] },
    { word: "Petrol pump", clues: ["Queue", "Nozzle", "Smell", "Full"] },
    { word: "Hostel", clues: ["Mess", "Warden", "Roommate", "Bunk"] },
    { word: "Wedding hall", clues: ["Flowers", "Buffet", "Lights", "Dance"] },
    { word: "Court", clues: ["Judge", "Lawyer", "Order", "Case"] },
    { word: "Museum", clues: ["Old", "Glass", "Guide", "Statues"] },
    { word: "Farm", clues: ["Tractor", "Field", "Crop", "Cows"] },
    { word: "Barber shop", clues: ["Scissors", "Mirror", "Chair", "Trim"] },
    { word: "Stadium", clues: ["Crowd", "Floodlights", "Cheer", "Seats"] },
    { word: "Bus stop", clues: ["Wait", "Shelter", "Crowd", "Conductor"] },
  ],
  Sports: [
    { word: "Cricket", clues: ["Bat", "Over", "Wicket", "Six"] },
    { word: "Kabaddi", clues: ["Raid", "Breath", "Tackle", "Mat"] },
    { word: "Badminton", clues: ["Shuttle", "Net", "Smash", "Racket"] },
    { word: "Football", clues: ["Goal", "Kick", "Penalty", "Striker"] },
    { word: "Chess", clues: ["King", "Checkmate", "Board", "Knight"] },
    { word: "Carrom", clues: ["Striker", "Queen", "Pocket", "Powder"] },
    { word: "Hockey", clues: ["Stick", "Turf", "Goal", "Dhyan"] },
    { word: "Tennis", clues: ["Racket", "Love", "Serve", "Court"] },
    { word: "Basketball", clues: ["Hoop", "Dribble", "Dunk", "Tall"] },
    { word: "Volleyball", clues: ["Spike", "Net", "Six", "Sand"] },
    { word: "Table tennis", clues: ["Paddle", "Small", "Spin", "Fast"] },
    { word: "Kho kho", clues: ["Chase", "Sit", "Pole", "Tag"] },
    { word: "Swimming", clues: ["Lane", "Dive", "Goggles", "Breath"] },
    { word: "Boxing", clues: ["Gloves", "Ring", "Punch", "Round"] },
    { word: "Wrestling", clues: ["Pin", "Mat", "Akhada", "Grip"] },
    { word: "Archery", clues: ["Arrow", "Target", "Aim", "Bow"] },
    { word: "Cycling", clues: ["Pedal", "Helmet", "Wheels", "Hill"] },
    { word: "Marathon", clues: ["Long", "Run", "Water", "Tired"] },
    { word: "Golf", clues: ["Hole", "Club", "Grass", "Quiet"] },
    { word: "Shooting", clues: ["Target", "Trigger", "Aim", "Steady"] },
    { word: "Weightlifting", clues: ["Heavy", "Barbell", "Chalk", "Strong"] },
    { word: "Javelin", clues: ["Throw", "Neeraj", "Spear", "Far"] },
    { word: "Gymnastics", clues: ["Flip", "Balance", "Bars", "Flexible"] },
    { word: "Skating", clues: ["Wheels", "Balance", "Smooth", "Ice"] },
    { word: "Bowling", clues: ["Pins", "Strike", "Lane", "Shoes"] },
  ],
  Animals: [
    { word: "Elephant", clues: ["Trunk", "Huge", "Tusks", "Grey"] },
    { word: "Peacock", clues: ["Feathers", "Dance", "Blue", "Rain"] },
    { word: "Tiger", clues: ["Stripes", "Jungle", "Roar", "Orange"] },
    { word: "Camel", clues: ["Desert", "Hump", "Rajasthan", "Thirsty"] },
    { word: "Monkey", clues: ["Banana", "Tree", "Tail", "Mischief"] },
    { word: "Parrot", clues: ["Green", "Talks", "Beak", "Cage"] },
    { word: "Lion", clues: ["King", "Mane", "Gir", "Roar"] },
    { word: "Cow", clues: ["Milk", "Grass", "Calm", "Bell"] },
    { word: "Dog", clues: ["Loyal", "Bark", "Leash", "Tail"] },
    { word: "Cat", clues: ["Whiskers", "Purr", "Mouse", "Lazy"] },
    { word: "Horse", clues: ["Gallop", "Saddle", "Race", "Carriage"] },
    { word: "Snake", clues: ["Hiss", "Slither", "Venom", "Long"] },
    { word: "Crocodile", clues: ["River", "Teeth", "Scaly", "Jaw"] },
    { word: "Rabbit", clues: ["Ears", "Carrot", "Hop", "Soft"] },
    { word: "Bear", clues: ["Honey", "Winter", "Heavy", "Claws"] },
    { word: "Goat", clues: ["Beard", "Leaves", "Hill", "Bleat"] },
    { word: "Owl", clues: ["Night", "Eyes", "Wise", "Rotate"] },
    { word: "Crow", clues: ["Black", "Loud", "Rooftop", "Clever"] },
    { word: "Duck", clues: ["Pond", "Waddle", "Yellow", "Quack"] },
    { word: "Tortoise", clues: ["Slow", "Shell", "Old", "Race"] },
    { word: "Kangaroo", clues: ["Jump", "Pouch", "Australia", "Boxing"] },
    { word: "Penguin", clues: ["Cold", "Waddle", "Tuxedo", "Fish"] },
    { word: "Giraffe", clues: ["Tall", "Neck", "Spots", "Leaves"] },
    { word: "Dolphin", clues: ["Smart", "Jump", "Sea", "Friendly"] },
    { word: "Butterfly", clues: ["Wings", "Garden", "Colourful", "Caterpillar"] },
  ],
  Things: [
    { word: "Umbrella", clues: ["Rain", "Fold", "Handle", "Monsoon"] },
    { word: "Pressure cooker", clues: ["Whistle", "Kitchen", "Steam", "Dal"] },
    { word: "Ceiling fan", clues: ["Blades", "Summer", "Spin", "Breeze"] },
    { word: "Auto rickshaw", clues: ["Meter", "Three", "Yellow", "Horn"] },
    { word: "Kite", clues: ["String", "Sky", "Sankranti", "Wind"] },
    { word: "Guitar", clues: ["Strings", "Strum", "Music", "Chords"] },
    { word: "Mobile phone", clues: ["Charger", "Screen", "Call", "Pocket"] },
    { word: "Helmet", clues: ["Safety", "Head", "Bike", "Strap"] },
    { word: "Spectacles", clues: ["Frame", "Lens", "Nose", "Read"] },
    { word: "Water bottle", clues: ["Refill", "Cap", "Bag", "Thirsty"] },
    { word: "Toothbrush", clues: ["Morning", "Paste", "Bristles", "Bathroom"] },
    { word: "Alarm clock", clues: ["Morning", "Loud", "Snooze", "Ring"] },
    { word: "Broom", clues: ["Sweep", "Dust", "Corner", "Morning"] },
    { word: "Mirror", clues: ["Reflection", "Glass", "Face", "Bathroom"] },
    { word: "Candle", clues: ["Wax", "Flame", "Birthday", "Dark"] },
    { word: "Pillow", clues: ["Soft", "Sleep", "Head", "Bed"] },
    { word: "Backpack", clues: ["Zip", "Shoulder", "Books", "Heavy"] },
    { word: "Scissors", clues: ["Cut", "Sharp", "Paper", "Two"] },
    { word: "Wallet", clues: ["Leather", "Cards", "Pocket", "Money"] },
    { word: "Ladder", clues: ["Climb", "Steps", "Lean", "Tall"] },
    { word: "Balloon", clues: ["Burst", "Party", "Air", "Colourful"] },
    { word: "Remote control", clues: ["Batteries", "Sofa", "Buttons", "Channel"] },
    { word: "Tiffin box", clues: ["Lunch", "Steel", "Layers", "School"] },
    { word: "Torch", clues: ["Dark", "Beam", "Battery", "Power"] },
    { word: "Harmonium", clues: ["Keys", "Bellows", "Bhajan", "Music"] },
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
