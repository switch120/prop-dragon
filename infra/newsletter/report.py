"""Private subscriber portability and preflight totals. No addresses on stdout."""
from collections import Counter
from datetime import datetime, timezone
import argparse
import json
import os
from pathlib import Path
import sys

from configure import guard, BotoCoreError, ClientError


def snapshot(session, export=None):
    stack = session.client("cloudformation").describe_stacks(StackName="prop-dragon-newsletter")["Stacks"][0]
    table = next(o["OutputValue"] for o in stack["Outputs"] if o["OutputKey"] == "Subscribers")
    settings = {p["ParameterKey"]: p["ParameterValue"] for p in stack["Parameters"]}
    counts = Counter(active=0, off=0, blocked=0, renewing=0, pending_sync=0, failed=0)
    db = session.client("dynamodb")
    fields = "#s, #q, attempts"
    if export:
        fields += ", id, email, changedAt, consentSource, notice"
    pages = db.get_paginator("scan").paginate(
        TableName=table, ConsistentRead=True, FilterExpression="begins_with(id, :sub)",
        ExpressionAttributeValues={":sub": {"S": "sub#"}}, ProjectionExpression=fields,
        ExpressionAttributeNames={"#s": "state", "#q": "queue"})
    for page in pages:
        for row in page["Items"]:
            state = row["state"]["S"]
            if state not in ("active", "blocked", "off", "renewing"):
                raise ValueError("Unexpected state")
            counts[state] += 1
            counts["pending_sync"] += int("queue" in row)
            counts["failed"] += int("attempts" in row)
            if export:
                changed = datetime.fromtimestamp(int(row["changedAt"]["N"])/1000, tz=timezone.utc)
                print(json.dumps(dict(email=row["email"]["S"], status=state, changed=changed.isoformat(),
                    source=row["consentSource"]["S"], notice=row["notice"]["S"],
                    pending_sync="queue" in row)), file=export)
    return dict(counts, five_issues=counts["active"]*5, review_capacity=counts["active"]>=250,
                intake=settings["Open"], sync=settings["Sync"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--export", type=Path, help="New private JSONL file outside the project, including suppressions")
    dest = parser.parse_args().export
    session = guard()
    if dest:
        if not dest.is_absolute() or Path(__file__).resolve().parents[2] in dest.resolve().parents:
            sys.exit("Choose a private absolute path outside the checkout.")
        with os.fdopen(os.open(dest, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as stream:
            result = snapshot(session, stream)
    else:
        result = snapshot(session)
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    try:
        main()
    except (BotoCoreError, ClientError, OSError, ValueError, KeyError, StopIteration):
        sys.exit("Report failed. Discard any partial export.")
