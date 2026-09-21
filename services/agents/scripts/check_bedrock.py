"""Check what stands between this service and Claude on Bedrock.

    ./.venv/bin/python scripts/check_bedrock.py

There is really only one gate now: IAM. AWS retired the Model access console
page — serverless foundation models are enabled automatically the first time
an account invokes them, so the model agreement is created by the invoke
itself rather than accepted in advance. The availability line below is
therefore informational: NOT_AUTHORIZED before a first successful call is
expected, not a failure to go fix.

The exception is Anthropic models, where a first-time account may be asked for
use-case details. That surfaces as an invoke error saying so.
"""

from __future__ import annotations

import os
import pathlib
import sys

from dotenv import load_dotenv

load_dotenv(pathlib.Path(__file__).resolve().parents[3] / ".env.local")

import boto3  # noqa: E402
from botocore.exceptions import ClientError  # noqa: E402

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from app import settings  # noqa: E402

OK, NO = "PASS", "FAIL"


def main() -> int:
    region = settings.AWS_REGION
    pool = settings.active_models()
    print(f"region {region} · primary {pool.primary}\n")

    failures = 0

    # Who are we?
    try:
        ident = boto3.client("sts", region_name=region).get_caller_identity()
        print(f"[{OK}] identity   {ident['Arn']}")
    except ClientError as err:
        print(f"[{NO}] identity   {err}")
        return 1

    if settings.provider_mode() == "anthropic":
        # Nothing here applies: the AWS gates are Bedrock-only.
        print(f"[{OK}] provider   first-party Anthropic API — no AWS gates apply")
        print(f"[{OK}] key        ANTHROPIC_API_KEY is set")
        print("\nClear — the agents will use Claude on the next call.")
        return 0

    bedrock = boto3.client("bedrock", region_name=region)
    runtime = boto3.client("bedrock-runtime", region_name=region)

    # Informational — an agreement is created on first invoke, not beforehand.
    bare = pool.primary.split(".", 1)[-1] if pool.primary[:3] in ("glo", "us.") else pool.primary
    try:
        avail = bedrock.get_foundation_model_availability(modelId=bare)
        status = avail.get("authorizationStatus")
        if status == "AUTHORIZED":
            print(f"[{OK}] agreement  {bare} authorized")
        else:
            print(
                f"[info] agreement  {bare} is {status} — expected before the first "
                f"successful call; Bedrock creates the agreement on first invoke"
            )
    except ClientError as err:
        print(f"[----] agreement  could not read availability: {err.response['Error']['Code']}")

    # Anthropic models additionally require one-time use-case details on the
    # account. This read is optional — it only sharpens the message below.
    try:
        bedrock.get_use_case_for_model_access()
        print(f"[{OK}] use case   details on file for this account")
    except ClientError as err:
        code = err.response["Error"]["Code"]
        if code == "ResourceNotFoundException":
            print(
                f"[{NO}] use case   not submitted — open Claude in the Bedrock "
                f"Model catalog and fill the use-case form"
            )
        else:
            print(f"[----] use case   not readable ({code}); grant bedrock:GetUseCaseForModelAccess to check")

    # The real gate — IAM invoke permission, proven by actually invoking. This
    # call is also what enrolls the account, so a pass here settles both.
    #
    # Both operations are probed because they fail differently and the service
    # depends on the streaming one: Strands uses ConverseStream, which returns an
    # explicit AccessDeniedException naming the missing action, while plain
    # Converse answers the same situation with "ValidationException: Operation
    # not allowed" — vague enough to send you looking in the wrong place.
    probe = [{"role": "user", "content": [{"text": "Reply with exactly: OK"}]}]
    cfg = {"maxTokens": 16}

    def report(label, action, fn):
        nonlocal failures
        try:
            resp = fn()
            return resp
        except ClientError as err:
            failures += 1
            code = err.response["Error"]["Code"]
            msg = err.response["Error"]["Message"]
            if code == "AccessDeniedException" or "not authorized" in msg:
                hint = f" — {action} missing; attach infra/bedrock-claude-policy.json"
            elif "use case" in msg.lower():
                hint = " — submit use case details from the Bedrock Model catalog"
            elif code == "ValidationException":
                # IAM denials arrive as AccessDeniedException naming the action.
                # A ValidationException on a model the policy *does* cover means
                # the request got past IAM and was refused by the model-access
                # gate — for Anthropic, the one-time use-case details.
                hint = (
                    " — past IAM; this is the Anthropic use-case gate. Open Claude"
                    " in the Bedrock Model catalog and submit the use-case form"
                )
            else:
                hint = ""
            print(f"[{NO}] {label:<9} {code}: {msg[:100]}{hint}")
            return None

    resp = report(
        "invoke",
        "bedrock:InvokeModel",
        lambda: runtime.converse(modelId=pool.primary, messages=probe, inferenceConfig=cfg),
    )
    if resp is not None:
        text = "".join(b.get("text", "") for b in resp["output"]["message"]["content"]).strip()
        usage = resp.get("usage", {})
        print(
            f"[{OK}] invoke     {pool.primary} answered {text[:20]!r} "
            f"({usage.get('inputTokens')} in / {usage.get('outputTokens')} out)"
        )

    stream = report(
        "stream",
        "bedrock:InvokeModelWithResponseStream",
        lambda: runtime.converse_stream(modelId=pool.primary, messages=probe, inferenceConfig=cfg),
    )
    if stream is not None:
        for _ in stream["stream"]:
            break
        print(f"[{OK}] stream     ConverseStream accepted — the path the service uses")

    print()
    if failures:
        print("Still blocked. The service runs meanwhile on its heuristic fallbacks.")
        return 1
    print("Clear — the agents will use Claude on the next call.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
