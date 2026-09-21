"""Check what stands between this service and the open web.

    ./.venv/bin/python scripts/check_research.py

The research agent is the one place in this product that leaves the model's own
knowledge, and it does it with Anthropic's server-side web search rather than a
browser of its own. That is a much shorter failure list than the browser it
replaced — no AWS account, no IAM grant, no Chromium download — but it is not
empty: the key has to be set, the model has to be one the search tool supports,
and the account has to have web search enabled.

This runs one real search and says which link broke. It costs one API call.
"""

from __future__ import annotations

import asyncio
import os
import pathlib
import sys
import time

from dotenv import load_dotenv

load_dotenv(pathlib.Path(__file__).resolve().parents[3] / ".env.local")

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from app.agents import research  # noqa: E402
from app.models import ResearchRequest  # noqa: E402

OK, NO = "PASS", "FAIL"


async def main() -> int:
    print(f"model {research.RESEARCH_MODEL}\n")

    if not os.getenv("ANTHROPIC_API_KEY"):
        print(f"[{NO}] key        ANTHROPIC_API_KEY is not set")
        print("           fix: add it to .env.local at the repo root")
        return 1
    print(f"[{OK}] key        ANTHROPIC_API_KEY is present")

    try:
        research._schema()
    except Exception as err:  # noqa: BLE001
        print(f"[{NO}] schema     could not build the output schema: {err}")
        return 1
    print(f"[{OK}] schema     output schema builds")

    started = time.time()
    try:
        out = await research.find(
            ResearchRequest(
                taskTitle="Implement create and read server actions for the core entity",
                goalTitle="Ship a Next.js SaaS MVP",
                milestoneTitle="Core Product Engine",
            )
        )
    except research.ResearchUnavailable as err:
        print(f"[{NO}] search     {err}")
        return 1
    elapsed = int(time.time() - started)

    if not out.resources:
        # Not a failure of the plumbing: the call worked and the filter found
        # nothing it could vouch for. Worth seeing, not worth exiting non-zero.
        print(f"[warn] search     ran in {elapsed}s but returned no verified links")
        print(f"           the agent said: {out.reply[:160]}")
        return 0

    print(f"[{OK}] search     {len(out.resources)} verified links in {elapsed}s\n")
    for r in out.resources:
        minutes = f"{r.minutes} min" if r.minutes else "—"
        print(f"  [{r.kind:<7}] {r.source:<18} {minutes:>7}  {r.url}")

    print("\nClear — the research agent can reach the web.")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
