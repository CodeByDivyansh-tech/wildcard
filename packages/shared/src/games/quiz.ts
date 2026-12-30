/**
 * Quiz Battle. Questions are original, written for Wildcard (facts are common
 * knowledge; the wording is ours). The server picks questions, keeps the
 * answer secret until the reveal, and scores: 500 for a right answer plus up
 * to 500 for speed. Wrong or no answer scores 0.
 */

import type { QuizCategory } from "./quizCategories";
import { HARD_BANK } from "./quizHard";
import { MORE } from "./quizMore";
export { QUIZ_CATEGORIES, type QuizCategory } from "./quizCategories";

export interface Question {
  id: string;
  cat: QuizCategory;
  q: string;
  /** The first option is the correct one here; the server shuffles before asking. */
  a: [string, string, string, string];
  hard?: boolean;
}

const Q = (cat: QuizCategory, list: Array<[string, string, string, string, string]>): Question[] =>
  [...list, ...MORE[cat]].map(([q, a, b, c, d], i) => ({ id: `${cat}-${i + 1}`, cat, q, a: [a, b, c, d] }));

export const QUESTIONS: Question[] = [
  ...Q("cricket", [
    ["How many players does a cricket team have on the field at a time?", "11", "10", "12", "9"],
    ["In which year did India win its first men's Cricket World Cup?", "1983", "1987", "2011", "1975"],
    ["How many legal balls make up one over?", "6", "5", "8", "4"],
    ["Who was the first man to score a double century in a one-day international?", "Sachin Tendulkar", "Virender Sehwag", "Rohit Sharma", "Chris Gayle"],
    ["Which Indian bowler took all 10 wickets in a Test innings against Pakistan in 1999?", "Anil Kumble", "Harbhajan Singh", "Kapil Dev", "Javagal Srinath"],
    ["What is it called when a batter is out to the very first ball they face?", "Golden duck", "Silver duck", "Maiden", "Hat-trick"],
    ["Which London ground is known as the 'Home of Cricket'?", "Lord's", "The Oval", "Old Trafford", "Edgbaston"],
    ["Who captained India to the first T20 World Cup title in 2007?", "MS Dhoni", "Rahul Dravid", "Sourav Ganguly", "Virat Kohli"],
    ["How many stumps stand at each end of the pitch?", "3", "2", "4", "5"],
    ["Which team won the first men's Cricket World Cup in 1975?", "West Indies", "Australia", "England", "India"],
    ["How long is a cricket pitch from stumps to stumps?", "22 yards", "20 yards", "24 yards", "18 yards"],
    ["What is the highest individual score in men's ODI cricket, made by Rohit Sharma?", "264", "237", "219", "200"],
  ]),
  ...Q("bollywood", [
    ["In which film does the villain Gabbar Singh appear?", "Sholay", "Deewaar", "Don", "Zanjeer"],
    ["Who directed Lagaan (2001)?", "Ashutosh Gowariker", "Rajkumar Hirani", "Karan Johar", "Sanjay Leela Bhansali"],
    ["Which actor is popularly called 'King Khan'?", "Shah Rukh Khan", "Salman Khan", "Aamir Khan", "Saif Ali Khan"],
    ["In which year was Dilwale Dulhania Le Jayenge released?", "1995", "1998", "1992", "2001"],
    ["Who played Rancho in 3 Idiots?", "Aamir Khan", "R. Madhavan", "Sharman Joshi", "Ranbir Kapoor"],
    ["Who composed the music for Roja (1992)?", "A. R. Rahman", "Ilaiyaraaja", "Pritam", "Shankar–Ehsaan–Loy"],
    ["Mughal-e-Azam tells the love story of Prince Salim and…", "Anarkali", "Mumtaz", "Jodha", "Noor Jahan"],
    ["Which actor is widely known as 'Big B'?", "Amitabh Bachchan", "Dharmendra", "Rajesh Khanna", "Anil Kapoor"],
    ["The famous line 'Mogambo khush hua' comes from which film?", "Mr. India", "Karma", "Tezaab", "Ram Lakhan"],
    ["Dangal is based on the life of which wrestler and coach?", "Mahavir Singh Phogat", "Sushil Kumar", "Yogeshwar Dutt", "Dara Singh"],
    ["Who played the title role in Queen (2014)?", "Kangana Ranaut", "Vidya Balan", "Alia Bhatt", "Taapsee Pannu"],
    ["Who played Mastani in Bajirao Mastani (2015)?", "Deepika Padukone", "Priyanka Chopra", "Katrina Kaif", "Anushka Sharma"],
  ]),
  ...Q("gk", [
    ["What is the capital of Australia?", "Canberra", "Sydney", "Melbourne", "Perth"],
    ["Which is the largest ocean on Earth?", "Pacific Ocean", "Atlantic Ocean", "Indian Ocean", "Arctic Ocean"],
    ["How many continents are there?", "7", "6", "5", "8"],
    ["Which planet is known as the Red Planet?", "Mars", "Venus", "Jupiter", "Mercury"],
    ["Which is the smallest country in the world by area?", "Vatican City", "Monaco", "Maldives", "San Marino"],
    ["How many days are there in a leap year?", "366", "365", "364", "367"],
    ["What is the currency of Japan?", "Yen", "Won", "Yuan", "Ringgit"],
    ["Who wrote Romeo and Juliet?", "William Shakespeare", "Charles Dickens", "Jane Austen", "Mark Twain"],
    ["Which is the highest mountain above sea level?", "Mount Everest", "K2", "Kangchenjunga", "Mont Blanc"],
    ["Which is the largest planet in our solar system?", "Jupiter", "Saturn", "Neptune", "Earth"],
    ["How many sides does a hexagon have?", "6", "5", "7", "8"],
    ["In which country are the Pyramids of Giza?", "Egypt", "Mexico", "Peru", "Sudan"],
  ]),
  ...Q("science", [
    ["What is the chemical symbol for gold?", "Au", "Ag", "Gd", "Go"],
    ["Which organ pumps blood around the body?", "Heart", "Lungs", "Liver", "Kidneys"],
    ["About how fast does light travel in a vacuum?", "300,000 km per second", "3,000 km per second", "30,000 km per second", "3 million km per second"],
    ["Which gas do plants take in for photosynthesis?", "Carbon dioxide", "Oxygen", "Nitrogen", "Hydrogen"],
    ["What is the hardest natural substance?", "Diamond", "Iron", "Quartz", "Granite"],
    ["At sea level, water boils at…", "100 °C", "90 °C", "120 °C", "80 °C"],
    ["Which part of the cell is called its powerhouse?", "Mitochondria", "Nucleus", "Ribosome", "Cell wall"],
    ["Which force keeps us on the ground?", "Gravity", "Magnetism", "Friction", "Tension"],
    ["What is the pH of pure water at 25 °C?", "7", "0", "14", "5"],
    ["Who developed the theory of relativity?", "Albert Einstein", "Isaac Newton", "Niels Bohr", "C. V. Raman"],
    ["How many bones does an adult human have?", "206", "212", "196", "250"],
    ["What is the chemical formula of water?", "H₂O", "CO₂", "O₂", "H₂O₂"],
  ]),
  ...Q("tech", [
    ["What does CPU stand for?", "Central Processing Unit", "Computer Personal Unit", "Central Program Utility", "Core Power Unit"],
    ["What does HTML stand for?", "HyperText Markup Language", "High Transfer Machine Language", "Hyperlink Text Mode Language", "Home Tool Markup Language"],
    ["Who founded Microsoft together with Paul Allen?", "Bill Gates", "Steve Jobs", "Larry Page", "Mark Zuckerberg"],
    ["Which digits does the binary system use?", "0 and 1", "1 and 2", "0 to 9", "0, 1 and 2"],
    ["What does URL stand for?", "Uniform Resource Locator", "Universal Report Link", "Unique Routing Language", "User Resource Line"],
    ["Which company develops the Android operating system?", "Google", "Apple", "Microsoft", "Samsung"],
    ["How many bits are there in a byte?", "8", "4", "16", "10"],
    ["What does UPI stand for in Indian payments?", "Unified Payments Interface", "Universal Pay India", "United Payment Index", "Unique Purchase ID"],
    ["Which language is used to style web pages?", "CSS", "SQL", "Python", "C"],
    ["What does 'AI' stand for?", "Artificial Intelligence", "Automated Internet", "Advanced Interface", "Analog Input"],
    ["India's 2013 Mars Orbiter Mission is popularly called…", "Mangalyaan", "Chandrayaan", "Gaganyaan", "Aditya"],
    ["What kind of signals does Wi-Fi use to send data?", "Radio waves", "Sound waves", "X-rays", "Infrared only"],
  ]),
  ...Q("culture", [
    ["Which festival is known as the festival of lights?", "Diwali", "Holi", "Navratri", "Lohri"],
    ["Which classical dance from Kerala is known for its elaborate make-up and masks?", "Kathakali", "Kathak", "Odissi", "Manipuri"],
    ["What is India's national animal?", "Tiger", "Lion", "Elephant", "Peacock"],
    ["Bihu is the main festival of which state?", "Assam", "Odisha", "Punjab", "Gujarat"],
    ["In which city is the Taj Mahal?", "Agra", "Delhi", "Jaipur", "Lucknow"],
    ["Who wrote 'Jana Gana Mana'?", "Rabindranath Tagore", "Bankim Chandra Chatterjee", "Sarojini Naidu", "Subramania Bharati"],
    ["Onam is celebrated mainly in which state?", "Kerala", "Karnataka", "Tamil Nadu", "Goa"],
    ["Ustad Zakir Hussain was famous for playing which instrument?", "Tabla", "Sitar", "Sarod", "Flute"],
    ["Pongal is a harvest festival mainly of which state?", "Tamil Nadu", "West Bengal", "Bihar", "Rajasthan"],
    ["What is India's national flower?", "Lotus", "Rose", "Marigold", "Jasmine"],
    ["How many spokes does the Ashoka Chakra on the national flag have?", "24", "12", "20", "32"],
    ["Bharatanatyam comes from which state?", "Tamil Nadu", "Andhra Pradesh", "Kerala", "Maharashtra"],
  ]),
];

/** Twenty harder ones in each category. They come at the end of a quiz, and more often each time a room plays again. */
export const HARD: Question[] = (Object.keys(HARD_BANK) as QuizCategory[]).flatMap((cat) => HARD_BANK[cat].map(([q, a, b, c, d], i): Question => ({ id: `${cat}-h${i + 1}`, cat, q, a: [a, b, c, d], hard: true })));

export const QUESTION_MS = 15_000;
export const REVEAL_MS = 4_500;

/** Points for an answer: 500 for right, plus up to 500 for speed. The last question of a quiz counts double. */
export function answerPoints(correct: boolean, msTaken: number, limitMs = QUESTION_MS): number {
  if (!correct) return 0;
  const left = Math.max(0, Math.min(1, 1 - msTaken / limitMs));
  return 500 + Math.round(500 * left);
}

/**
 * Pick `n` different questions from the chosen categories, round-robin so
 * categories mix. Questions this room has already seen (`seen`) come back only
 * when a category has run out of new ones.
 */
export function pickQuestions(cats: QuizCategory[], n: number, rand: () => number, seen: ReadonlySet<string> = new Set(), round = 0): Question[] {
  // A room's first quiz ends with a few hard ones; each quiz after that has more of them.
  const hard = Math.round(n * hardShare(round));
  if (hard > 0) return [...draw(QUESTIONS, cats, n - hard, rand, seen), ...draw(HARD, mixCats(cats, rand), hard, rand, seen)];
  return draw(QUESTIONS, cats, n, rand, seen);
}
/** How much of a room's first, second … quiz is hard. */
export const hardShare = (round: number) => (round <= 0 ? 0 : [0.35, 0.5, 0.65][Math.min(3, round) - 1]);
const mixCats = (cats: QuizCategory[], rand: () => number) => shuffle(cats, rand);

function draw(bank: Question[], cats: QuizCategory[], n: number, rand: () => number, seen: ReadonlySet<string>): Question[] {
  const pools = cats.map((c) => {
    const all = shuffle(bank.filter((q) => q.cat === c), rand);
    // Taken from the end, so new questions go last.
    return [...all.filter((q) => seen.has(q.id)), ...all.filter((q) => !seen.has(q.id))];
  });
  const out: Question[] = [];
  for (let i = 0; out.length < n && pools.some((p) => p.length); i++) {
    const p = pools[i % pools.length];
    const q = p.pop();
    if (q) out.push(q);
  }
  return out;
}

export function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
