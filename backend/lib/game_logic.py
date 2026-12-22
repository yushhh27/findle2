"""Pure gameplay rules: letter feedback, scoring tables, dictionary."""

from pathlib import Path

MAIN_POINTS = [100, 80, 65, 50, 35, 25]
BONUS_POINTS = [30, 25, 20, 15, 10, 5]
HINT_PENALTY = 5
MAX_GUESSES = 6

_WORDS_PATH = Path(__file__).parent.parent / "data" / "words.txt"
_DICTIONARY: set[str] | None = None


def dictionary() -> set[str]:
    global _DICTIONARY
    if _DICTIONARY is None:
        with open(_WORDS_PATH) as fh:
            _DICTIONARY = {line.strip().upper() for line in fh if line.strip()}
    return _DICTIONARY


def evaluate(guess: str, answer: str) -> list[str]:
    """Two-pass Wordle feedback with correct repeated-letter handling."""
    guess, answer = guess.upper(), answer.upper()
    result = ["absent"] * len(guess)
    remaining: dict[str, int] = {}
    for i, (g, a) in enumerate(zip(guess, answer)):
        if g == a:
            result[i] = "correct"
        else:
            remaining[a] = remaining.get(a, 0) + 1
    for i, g in enumerate(guess):
        if result[i] == "correct":
            continue
        if remaining.get(g, 0) > 0:
            result[i] = "present"
            remaining[g] -= 1
    return result


def score_for(kind: str, solved: bool, guess_count: int, hint_used: bool) -> int:
    if not solved:
        return 0
    table = MAIN_POINTS if kind == "main" else BONUS_POINTS
    base = table[guess_count - 1]
    return max(0, base - (HINT_PENALTY if hint_used else 0))
