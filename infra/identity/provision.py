#!/usr/bin/env python3
"""Provision the dedicated Google-only sign-in pool using the operator's AWS CLI."""
import argparse
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile


ACCOUNT = os.getenv("PD_IDENTITY_ACCOUNT", "")
OPERATOR = os.getenv("PD_IDENTITY_OPERATOR_ARN", "")
REGION = "us-east-1"
PROFILE = os.getenv("AWS_PROFILE", "personal")
NAME = "prop-dragon"
CLIENT = "prop-dragon-desktop"
TAGS = {"Application": NAME, "Component": "identity"}
DOMAIN = NAME + "-" + ACCOUNT
OAUTH = f"https://{DOMAIN}.auth.{REGION}.amazoncognito.com"
REDIRECT = OAUTH + "/oauth2/idpresponse"
CALLBACK = "http://localhost:42173/callback"
LOGOUT = "http://localhost:42173/signed-out"


class SetupError(Exception):
    pass


def aws(operation, **params):
    # Never put a request or response containing provider details on a command line,
    # in an environment variable, in a repository file or in the console output.
    service = {"get-caller-identity": "sts", "get-email-identity": "sesv2",
               "describe-stacks": "cloudformation"}.get(operation, "cognito-idp")
    args = ["aws", service, operation, "--profile", PROFILE, "--region", REGION,
            "--output", "json", "--no-cli-pager", "--no-cli-auto-prompt", "--no-paginate"]
    env = dict(os.environ, AWS_IGNORE_CONFIGURED_ENDPOINT_URLS="true")
    with tempfile.TemporaryDirectory(prefix="pd-identity-") as folder:
        if params:
            path = Path(folder) / "input.json"
            with os.fdopen(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as f:
                json.dump(params, f)
            args.extend(["--cli-input-json", path.absolute().as_uri()])
        result = subprocess.run(args, env=env, capture_output=True, timeout=90)
    if result.returncode:
        code = re.search(rb"\(([A-Za-z0-9]+Exception|AccessDenied|ParamValidation)\)", result.stderr)
        reason = code[1].decode() if code else "check login and AWS access"
        raise SetupError(f"AWS {operation} failed ({reason}).")
    return json.loads(result.stdout or b"{}")


def records(operation, key, **params):
    while True:
        page = aws(operation, MaxResults=60, **params)
        yield from page.get(key, [])
        if not page.get("NextToken"):
            return
        params["NextToken"] = page["NextToken"]


def check_operator():
    if not re.fullmatch(r"[0-9]{12}", ACCOUNT) or not OPERATOR.startswith(f"arn:aws:iam::{ACCOUNT}:user/"):
        raise SetupError("Set PD_IDENTITY_ACCOUNT and PD_IDENTITY_OPERATOR_ARN for the expected IAM user.")
    who = aws("get-caller-identity")
    if who.get("Account") != ACCOUNT or who.get("Arn") != OPERATOR:
        raise SetupError("Unexpected AWS operator. No changes made.")


def pool(expected=None):
    pools = [p["Id"] for p in records("list-user-pools", "UserPools") if p["Name"] == NAME]
    if len(pools) > 1 or expected is not None and pools != [expected]:
        raise SetupError("Expected one matching Prop Dragon pool. Check the region and ID.")
    domain = aws("describe-user-pool-domain", Domain=DOMAIN).get("DomainDescription") or {}
    if domain.get("UserPoolId") and pools != [domain["UserPoolId"]]:
        raise SetupError("The requested domain already belongs to another user pool.")
    if not pools:
        created = aws("create-user-pool", PoolName=NAME, UserPoolTier="LITE", UserPoolTags=TAGS,
                      AdminCreateUserConfig={"AllowAdminCreateUserOnly": True},
                      UsernameConfiguration={"CaseSensitive": False}, DeletionProtection="ACTIVE",
                      AccountRecoverySetting={"RecoveryMechanisms": [{"Priority": 1, "Name": "admin_only"}]})
        pools.append(created["UserPool"]["Id"])
    pool_id = pools[0]
    info = aws("describe-user-pool", UserPoolId=pool_id)["UserPool"]
    if not (info.get("Name") == NAME and info.get("UserPoolTier") == "LITE"
            and info.get("AdminCreateUserConfig", {}).get("AllowAdminCreateUserOnly") is True
            and info.get("DeletionProtection") == "ACTIVE"
            and all(info.get("UserPoolTags", {}).get(k) == v for k, v in TAGS.items())):
        raise SetupError("Pool ownership or configuration mismatch. Review it before proceeding.")
    if not domain.get("UserPoolId"):
        if expected is not None or info.get("Domain"):
            raise SetupError("Pool domain not found. Check its status and retry the pool phase.")
        aws("create-user-pool-domain", UserPoolId=pool_id, Domain=DOMAIN, ManagedLoginVersion=1)
    elif domain.get("Status") in ("FAILED", "DELETING"):
        raise SetupError("Cognito domain is unavailable. Review it in AWS.")
    return pool_id


def google_config(path):
    # A browser download should be a regular, user-owned file outside the repo.
    if path.resolve().is_relative_to(Path(__file__).resolve().parents[2]):
        raise SetupError("Store the Google Web client download outside the repository.")
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as f:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_size > 65536:
            raise SetupError("Expected a user-owned Google client download.")
        config = json.load(f)
    web = config.get("web") if isinstance(config, dict) else None
    if not (isinstance(web, dict)
            and re.fullmatch(r"[A-Za-z0-9_-]+\.apps\.googleusercontent\.com", web.get("client_id", ""))
            and re.fullmatch(r"[A-Za-z0-9_-]{12,256}", web.get("client_secret", ""))
            and REDIRECT in web.get("redirect_uris", [])):
        raise SetupError("Expected a Google Web client download with its secret and the exact Cognito redirect.")
    return {"authorize_scopes": "openid email profile",
            "client_id": web["client_id"], "client_secret": web["client_secret"]}


def google(pool_id, details):
    # Cognito derives the immutable federated username from Google's sub.
    # Provider profile fields update on sign-in. Never use email as the member key.
    mapping = {"email": "email", "email_verified": "email_verified"}
    providers = records("list-identity-providers", "Providers", UserPoolId=pool_id)
    provider = {"UserPoolId": pool_id, "ProviderName": "Google"}
    if any(p["ProviderName"] == "Google" for p in providers):
        current = aws("describe-identity-provider", **provider)["IdentityProvider"]
        saved = current["ProviderDetails"]
        if not (current["ProviderType"] == "Google"
                and saved.get("client_id") == details["client_id"]
                and set(saved.get("authorize_scopes", "").split()) == {"openid", "email", "profile"}
                and all(current.get("AttributeMapping", {}).get(k) == v for k, v in mapping.items())):
            raise SetupError("Existing Google provider differs. Review it before making changes.")
    else:
        aws("create-identity-provider", **provider, ProviderType="Google", ProviderDetails=details,
            AttributeMapping=mapping)

    # The built-in email_verified flag cannot be written by app clients. Google
    # updates it via the mapping. Do not grant the Cognito self-service API scope.
    settings = dict(ClientName=CLIENT, SupportedIdentityProviders=["Google"],
                    AllowedOAuthFlowsUserPoolClient=True, AllowedOAuthFlows=["code"],
                    AllowedOAuthScopes=["openid", "email", "profile"],
                    CallbackURLs=[CALLBACK], LogoutURLs=[LOGOUT], WriteAttributes=["email"],
                    ExplicitAuthFlows=["ALLOW_REFRESH_TOKEN_AUTH"], PreventUserExistenceErrors="ENABLED",
                    EnableTokenRevocation=True, AccessTokenValidity=15, IdTokenValidity=15,
                    RefreshTokenValidity=30,
                    TokenValidityUnits={"IdToken": "minutes", "AccessToken": "minutes", "RefreshToken": "days"})
    clients = [c for c in records("list-user-pool-clients", "UserPoolClients", UserPoolId=pool_id)
               if c["ClientName"] == CLIENT]
    if len(clients) > 1:
        raise SetupError("Multiple desktop clients found. Review before continuing.")
    if clients:
        client = aws("describe-user-pool-client", UserPoolId=pool_id,
                     ClientId=clients[0]["ClientId"])["UserPoolClient"]
    else:
        client = aws("create-user-pool-client", UserPoolId=pool_id, GenerateSecret=False,
                     **settings)["UserPoolClient"]
    if client.get("ClientSecret"):
        raise SetupError("Desktop requires a public client.")
    for key, expected in settings.items():
        value = client.get(key)
        if isinstance(expected, list):
            expected, value = sorted(expected), sorted(value or [])
        if value != expected:
            raise SetupError(f"Unexpected client setting {key}. Review before continuing.")
    return client["ClientId"]


def check_history():
    result = subprocess.run(["aws", "configure", "get", "cli_history", "--profile", PROFILE],
                            capture_output=True, timeout=10)
    if result.returncode not in (0, 1) or result.stderr or result.stdout.strip() not in (b"", b"disabled"):
        raise SetupError("AWS CLI history must be off before configuring the provider.")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(dest="command", required=True)
    commands.add_parser("pool")
    provider = commands.add_parser("google")
    provider.add_argument("--pool-id", required=True)
    provider.add_argument("--credentials", type=Path, required=True)
    args = cli.parse_args()
    check_operator()
    if args.command == "pool":
        print(json.dumps({"UserPoolId": pool(), "Domain": OAUTH, "GoogleRedirect": REDIRECT}))
    else:
        check_history()
        details = google_config(args.credentials)
        pool_id = pool(args.pool_id)
        client_id = google(pool_id, details)
        print(json.dumps({"UserPoolId": pool_id, "ClientId": client_id, "Domain": OAUTH,
                          "Issuer": f"https://cognito-idp.{REGION}.amazonaws.com/{pool_id}",
                          "Callback": CALLBACK, "Logout": LOGOUT}))


if __name__ == "__main__":
    try:
        main()
    except SetupError as exc:
        sys.exit(str(exc))
    except (OSError, UnicodeError, ValueError, TypeError, KeyError, subprocess.SubprocessError):
        sys.exit("Could not read the configuration or complete the AWS request. Check the inputs.")
