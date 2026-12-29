"""
Checks that every fix recorded in docs/ISSUE_LEDGER.md is present in the source code:
for each issue, the lines that make up its fix must be in the named files (or, for
removed behaviour, must be absent). Run from the repository root:

  python3 tests/check_fixes_present.py
"""
import os, sys

W, S, SH = "apps/web/src/", "apps/server/src/", "packages/shared/src/"
CHECKS = [
    # (issue, file, text that must be present)  -- a leading "!" means it must be absent
    ("1.17 one identity per browser", W + "room/ColyseusRoomClient.ts", 'localStorage.getItem("toli.guestId")'),
    ("1.18 reconnect soon after joining", W + "room/ColyseusRoomClient.ts", "minUptime = 0"),
    ("1.18 reconnect for the whole seat window", W + "room/ColyseusRoomClient.ts", "maxRetries = 20"),
    ("1.4 older tab told the real reason (server)", S + "PartyRoom.ts", "older.leave(4002)"),
    ("1.4 older tab told the real reason (client)", W + "screens/RoomGate.tsx", "another tab"),
    ("1.6 remove needs confirming", W + "screens/lobby/Seats.tsx", 'data-testid="kick-confirm"'),
    ("1.6 44 px options button", W + "screens/lobby/Seats.tsx", "grid h-11 w-11 place-items-center sm:right-3"),
    ("1.6 mid-match kick refused out loud", S + "PartyRoom.ts", "You can remove people between games"),
    ("1.5 host transfer (server)", S + "PartyRoom.ts", 'case "transferHost"'),
    ("1.5 host transfer (message schema)", S + "messages.ts", "transferHost"),
    ("1.5 host transfer (lobby)", W + "screens/lobby/Seats.tsx", 'data-testid="make-host"'),
    ("1.7 close room (server)", S + "PartyRoom.ts", 'case "closeRoom"'),
    ("1.7 close room (lobby)", W + "screens/Lobby.tsx", 'data-testid="close-room"'),
    ("1.7 close room (everyone told)", W + "screens/RoomGate.tsx", "The host closed this room"),
    ("1.19 no drop handling while closing", S + "PartyRoom.ts", "if (this.data.closed) return;"),
    ("1.20 real seat count (server)", S + "index.ts", 'reason: "full", maxPlayers: s.maxPlayers'),
    ("1.20 real seat count (join screen)", W + "screens/JoinRoom.tsx", "failure.seats"),
    ("1.20 advice a person can follow", W + "lib/strings.ts", "All {max} seats in room {code} are taken"),
    ("1.20 impossible advice gone", W + "lib/strings.ts", "!raise the limit"),
    ("2.1 round ends when everyone is in", S + "games/challenge.ts", "endIfAllIn"),
    ("2.2 casual / server-held labels", SH + "games/challenge.ts", "INTEGRITY"),
    ("2.2 label in the round", W + "games/arcade/ChallengeView.tsx", "challenge-integrity"),
    ("2.2a fairness note only when asked", W + "games/arcade/ChallengeView.tsx", "open && explain"),
    ("2.5 new Carrom art", W + "games/carrom/carromArt.ts", "export function boardImage"),
    ("2.6 time-based Carrom replay", W + "games/carrom/CarromView.tsx", "(performance.now() - t0) / 1000) * 60)"),
    ("2.9 room history (server)", S + "PartyRoom.ts", "this.data.history = ["),
    ("2.9 room history (lobby)", W + "screens/lobby/Tonight.tsx", 'data-testid="room-history"'),
    ("2.10 FreeCell toolbar wraps", W + "games/arcade/FreeCellGame.tsx", "flex flex-wrap items-center justify-end"),
    ("2.10 four race buttons inside the safe area", W + "styles/index.css", ".race-pair"),
    ("2.10 Memory board fitted", W + "games/arcade/MemoryGame.tsx", "<FitBox ratio={ratio}"),
    ("2.10 Tile Trio board fitted", W + "games/arcade/TilesGame.tsx", "<FitBox ratio={maxX / (maxY * 1.18)}"),
    ("2.10 Four in a Row fitted (room)", W + "screens/GameScreen.tsx", "<FitBox ratio={7 / 7.8}"),
    ("2.10 Four in a Row fitted (arcade)", W + "screens/ArcadePlay.tsx", "<FitBox ratio={7 / 7.8}"),
    ("2.10 Quiz 4 answers across in short landscape", W + "games/quiz/QuizView.tsx", "(orientation:landscape)_and_(max-height:480px)]:grid-cols-4"),
    ("2.10 Quick Clash pad flexes", W + "games/quickClash/ClashPad.tsx", "min-h-[150px] w-full flex-1"),
    ("2.10 overlays compact on short screens", W + "design/GameShell.tsx", "[@media(max-height:480px)]:py-3"),
    ("2.11 neutral detail page, no tint", W + "screens/GameDetailPage.tsx", '<main className="mx-auto max-w-6xl px-5 pt-4'),  # the hero band itself is gone since redesign phase 2
    ("2.11 shaded Ludo tokens", W + "games/ludo/LudoBoard.tsx", "ludo-shine"),
    ("2.11 wide lobby seats (124 px each since redesign phase 4)", W + "screens/lobby/Seats.tsx", "sm:w-[124px]"),
    ("2.11 team headline for doubles", W + "screens/Results.tsx", "Your team wins!"),
    ("2.11a names wrap, not cut", W + "screens/lobby/Seats.tsx", "line-clamp-2 w-full text-sm leading-tight font-bold break-words"),
    ("2.11b stat values wrap", W + "screens/Results.tsx", "line-clamp-2 text-lg leading-tight font-bold break-words"),
    ("2.14 no notices for computer players", W + "App.tsx", "if (e.bot) return;"),
    ("2.15 speed readout between the two pairs of buttons", W + "games/race/RaceButtons.tsx", "flex min-w-0 flex-col items-center gap-2"),
    ("2.16 Quiz score strip", W + "games/quiz/QuizView.tsx", 'data-testid="quiz-score-strip"'),
    ("2.16 Quiz side panel only where there is room", W + "games/quiz/QuizView.tsx", "hidden [@media(min-width:768px)_and_(min-height:601px)]:block"),
    ("2.17 Imposter list scrolls on its own", W + "games/imposter/ImposterView.tsx", 'data-testid="imposter-players"'),
    ("2.17 Imposter side by side in landscape", W + "games/imposter/ImposterView.tsx", "(orientation:landscape)_and_(max-height:520px)]:grid"),
    ("2.18 new badges carried in the result (server)", S + "PartyRoom.ts", "result.earned = newBadges"),
    ("2.18 new badges carried in the result (type)", SH + "protocol.ts", "earned?: Record<string, string[]>"),
    ("2.18 badges shown on the results screen", W + "screens/Results.tsx", 'data-testid="results-badges"'),
    ("2.18 no achievement pop-up over the results", W + "App.tsx", "!Achievement: ${a.title}"),
]

bad = 0
width = max(len(c[0]) for c in CHECKS)
for issue, path, text in CHECKS:
    absent = text.startswith("!")
    needle = text[1:] if absent else text
    try:
        src = open(path, encoding="utf-8").read()
        ok = (needle not in src) if absent else (needle in src)
    except FileNotFoundError:
        ok = False
    bad += not ok
    print(f"{'OK  ' if ok else 'MISSING'} {issue:<{width}}  {path}")
print(f"\n{len(CHECKS) - bad}/{len(CHECKS)} fixes present in the source")
sys.exit(1 if bad else 0)
