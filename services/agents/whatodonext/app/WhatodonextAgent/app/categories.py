"""The goal taxonomy — a direct port of lib/categories.ts.

What To Do Next serves three audiences and nothing else: software engineers
and technical creators (tech), solo founders and indie hackers (business),
and students of computer science and technology (learning).
"""

from __future__ import annotations

import re
from typing import Literal

GoalCategory = Literal["tech", "business", "learning"]

GOAL_CATEGORIES: tuple[GoalCategory, ...] = ("tech", "business", "learning")

CATEGORY_LABEL: dict[str, str] = {
    "tech": "Tech",
    "business": "Business",
    "learning": "Learning",
}

# Rows written before the product narrowed to three audiences still carry
# these strings, so every read coerces rather than trusting the column.
LEGACY_CATEGORY: dict[str, GoalCategory] = {
    "health": "tech",
    "writing": "tech",
    "life": "tech",
}

# Tailwind gradient classes, kept identical to lib/categories.ts so rows this
# service writes match rows the manual-goal path writes.
CATEGORY_COLOR: dict[str, str] = {
    "tech": "from-blue-500 to-indigo-600",
    "business": "from-amber-500 to-orange-600",
    "learning": "from-sky-500 to-cyan-600",
}


def normalize_category(value: object) -> GoalCategory:
    if not isinstance(value, str):
        return "tech"
    key = value.strip().lower()
    if key in GOAL_CATEGORIES:
        return key  # type: ignore[return-value]
    return LEGACY_CATEGORY.get(key, "tech")


def category_color(category: str) -> str:
    return CATEGORY_COLOR.get(category, CATEGORY_COLOR["tech"])


_TECH_TERMS = (
    "code", "app", "software", "dev", "api", "tech", "website",
    "ios", "swift", "react", "next.js", "database", "backend",
)
_BUSINESS_TERMS = (
    "saas", "launch", "business", "revenue", "market", "sales",
    "pricing", "stripe", "client", "customer",
)
_LEARNING_TERMS = (
    "learn", "course", "study", "read", "master", "exam", "certification",
)


def detect_category(prompt: str) -> GoalCategory:
    p = prompt.lower()
    if any(term in p for term in _TECH_TERMS):
        return "tech"
    if any(term in p for term in _BUSINESS_TERMS):
        return "business"
    if any(term in p for term in _LEARNING_TERMS):
        return "learning"
    return "tech"


OffScopeDomain = Literal["fitness", "creative writing"]

# Deliberately narrow: every term here has no plausible technical reading.
# Ambiguous words are left to the model, which sees the whole sentence. Absent
# on purpose: run ("run the test suite"), write ("write integration tests"),
# publish ("publish the SDK to npm"), story ("user story"), sprint, health
# ("health check endpoint"), book ("booking system"), chapter, macros (Rust
# macros), and bare novel ("a novel approach to caching").
_OFF_SCOPE_PATTERNS: list[tuple[OffScopeDomain, re.Pattern[str]]] = [
    (
        "fitness",
        re.compile(
            r"\b(marathon|triathlon|deadlift|powerlifting|physique|bodyweight"
            r"|calories?|squat pr|bench press|couch to 5k|(?:5|10)\s?km? race)\b",
            re.I,
        ),
    ),
    (
        "creative writing",
        re.compile(
            r"\b(screenplay|memoir|poetry|poems?|novel manuscript"
            r"|short story collection)\b",
            re.I,
        ),
    ),
]


def is_obviously_off_scope(prompt: str) -> OffScopeDomain | None:
    for domain, pattern in _OFF_SCOPE_PATTERNS:
        if pattern.search(prompt):
            return domain
    return None


def off_scope_copy(domain: OffScopeDomain | None) -> tuple[str, str]:
    """Returns (reason, tip) shown when a goal is valid but out of audience."""
    if domain:
        reason = (
            f"That reads as a {domain} goal. What To Do Next builds roadmaps for "
            "shipping software, launching products, and mastering technical subjects."
        )
    else:
        reason = (
            "What To Do Next builds roadmaps for shipping software, launching "
            "products, and mastering technical subjects — this one sits outside that."
        )
    tip = (
        'Try something like "Ship a Next.js SaaS MVP in 30 days" or '
        '"Master Rust ownership in 3 weeks".'
    )
    return reason, tip
