"""Check an existing Mailtrap list and securely provision Prop Dragon's own parameters."""
import argparse
import getpass
import http.client
import json
import re
import sys
import boto3
from botocore.exceptions import BotoCoreError, ClientError

PREFIX = "/prop-dragon/newsletter/"
ACCOUNT = "452533878627"


def guard():
    session = boto3.Session(profile_name="personal", region_name="us-east-1")
    if session.client("sts").get_caller_identity()["Account"] != ACCOUNT:
        raise RuntimeError("Unexpected AWS account.")
    return session


def validate_list(token, list_id):
    if not re.fullmatch(r"[!-~]{16,1024}", token) or list_id <= 0:
        raise RuntimeError("Check the token and numeric list ID.")
    conn = http.client.HTTPSConnection("mailtrap.io", timeout=10)
    try:
        conn.request("GET", f"/api/contacts/lists/{list_id}", headers={"Authorization": "Bearer " + token})
        res = conn.getresponse()
        if res.status != 200:
            raise RuntimeError(f"List lookup returned HTTP {res.status}. Check Contacts permissions.")
        result = json.loads(res.read(8192))
        if result.get("id") != list_id or result.get("name") != "Prop Dragon Weekly":
            raise RuntimeError("The selected list must be named Prop Dragon Weekly.")
    finally:
        conn.close()


def save(name, value, rotate):
    response = guard().client("ssm").put_parameter(
        Name=PREFIX+name, Tier="Standard", Type="SecureString", Value=value, Overwrite=rotate
    )
    print(name, "SecureString version", response["Version"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("list_id", type=int)
    parser.add_argument("--apply", action="store_true", help="Create the two parameters after validation")
    parser.add_argument("--rotate", action="store_true", help="Permit replacement of newsletter parameters only")
    args = parser.parse_args()
    if not sys.stdin.isatty() or not sys.stderr.isatty():
        raise RuntimeError("Use an interactive terminal. Never pass credentials on the command line.")
    guard()
    token = getpass.getpass("Mailtrap Contacts token (hidden): ").strip()
    validate_list(token, args.list_id)
    print("Verified Prop Dragon Weekly list.")
    if not args.apply:
        return
    signature = getpass.getpass("Campaigns webhook signing secret (hidden): ").strip()
    if not re.fullmatch(r"[0-9a-fA-F]{32}", signature):
        raise RuntimeError("Expected the 32-character signing secret for this webhook.")
    save("signature", signature, args.rotate)
    save("mailtrap", json.dumps({"listId": args.list_id, "token": token}), args.rotate)
    print("Configuration stored. Sync remains a separate CloudFormation switch.")


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as exc:
        sys.exit(str(exc))
    except (BotoCoreError, ClientError, OSError, ValueError, KeyError, AttributeError, http.client.HTTPException, EOFError):
        sys.exit("Configuration stopped. Private details withheld.")
