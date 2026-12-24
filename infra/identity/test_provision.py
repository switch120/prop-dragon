"""Offline tests. No local AWS profile or real Google download is used."""
import contextlib
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import provision as p


POOL = "us-east-1_test"
CLIENT_ID = "publicdesktop"
WEB = {"client_id": "example.apps.googleusercontent.com", "client_secret": "example-only-not-a-real-secret",
       "redirect_uris": [p.REDIRECT]}


class FakeAWS:
    def __init__(self):
        self.info = self.domain = self.provider = self.client = None
        self.writes = []

    def __call__(self, operation, **request):
        if operation.startswith("create-"):
            self.writes.append(operation)
        if operation == "get-caller-identity":
            return {"Account": p.ACCOUNT, "Arn": p.OPERATOR}
        if operation == "list-user-pools":
            if "NextToken" not in request:
                return {"UserPools": [{"Id": "other", "Name": "other"}], "NextToken": "second"}
            return {"UserPools": [self.info] if self.info else []}
        if operation == "describe-user-pool-domain":
            return {"DomainDescription": self.domain or {}}
        if operation == "create-user-pool":
            self.info = {**request, "Name": request["PoolName"], "Id": POOL}
            return {"UserPool": self.info}
        if operation == "describe-user-pool":
            return {"UserPool": self.info}
        if operation == "create-user-pool-domain":
            self.domain = request
            return {}
        if operation == "list-identity-providers":
            return {"Providers": [self.provider] if self.provider else []}
        if operation == "create-identity-provider":
            self.provider = request
            return {"IdentityProvider": self.provider}
        if operation == "describe-identity-provider":
            return {"IdentityProvider": self.provider}
        if operation == "list-user-pool-clients":
            return {"UserPoolClients": [self.client] if self.client else []}
        if operation == "create-user-pool-client":
            self.client = {**request, "ClientId": CLIENT_ID}
            return {"UserPoolClient": self.client}
        if operation == "describe-user-pool-client":
            return {"UserPoolClient": self.client}
        raise AssertionError(operation)


@patch.object(p, "ACCOUNT", "123456789012")
@patch.object(p, "OPERATOR", "arn:aws:iam::123456789012:user/test")
class IdentityTests(unittest.TestCase):
    def test_setup_twice_is_idempotent_and_secret_free(self):
        fake = FakeAWS()
        with tempfile.TemporaryDirectory() as folder, patch.object(p, "aws", fake), patch.object(p, "check_history"):
            path = Path(folder) / "web.json"
            path.write_text(json.dumps({"web": WEB}))
            for _ in range(2):
                for args in [["pool"], ["google", "--pool-id", POOL, "--credentials", str(path)]]:
                    out = io.StringIO()
                    with patch("sys.argv", ["provision.py", *args]), contextlib.redirect_stdout(out):
                        p.main()
                    self.assertEqual(json.loads(out.getvalue())["UserPoolId"], POOL)
                    self.assertNotIn(WEB["client_secret"], out.getvalue())
        self.assertEqual(fake.writes, ["create-user-pool", "create-user-pool-domain",
                                       "create-identity-provider", "create-user-pool-client"])
        self.assertTrue(fake.info["AdminCreateUserConfig"]["AllowAdminCreateUserOnly"])
        self.assertEqual(fake.info["UserPoolTier"], "LITE")
        self.assertEqual(fake.provider["AttributeMapping"]["email_verified"], "email_verified")
        self.assertFalse(fake.client["GenerateSecret"])
        self.assertEqual(fake.client["AllowedOAuthFlows"], ["code"])
        self.assertEqual(fake.client["SupportedIdentityProviders"], ["Google"])
        self.assertEqual(fake.client["ExplicitAuthFlows"], ["ALLOW_REFRESH_TOKEN_AUTH"])
        self.assertNotIn("aws.cognito.signin.user.admin", fake.client["AllowedOAuthScopes"])
        self.assertNotIn("email_verified", fake.client["WriteAttributes"])

    def test_wrong_operator_or_cli_history_denies_access(self):
        with patch.object(p, "aws", return_value={"Account": p.ACCOUNT, "Arn": "wrong"}):
            self.assertRaises(p.SetupError, p.check_operator)
        with patch.object(subprocess, "run", return_value=subprocess.CompletedProcess([], 0, b"enabled", b"")):
            self.assertRaises(p.SetupError, p.check_history)

    def test_foreign_domain_pool_or_tags_never_adopted(self):
        fake = FakeAWS()
        with patch.object(p, "aws", fake):
            self.assertRaises(p.SetupError, p.pool, "not-this-pool")
            fake.domain = {"UserPoolId": "some-other-pool"}
            self.assertRaises(p.SetupError, p.pool)
            self.assertEqual(fake.writes, [])
            fake.domain = None
            p.pool()
            fake.info["UserPoolTags"] = {}
            self.assertRaises(p.SetupError, p.pool)

    def test_wrong_provider_or_client_fails_closed(self):
        fake = FakeAWS()
        with patch.object(p, "aws", fake):
            details = {**WEB, "authorize_scopes": "email openid profile"}
            p.google(POOL, details)
            self.assertRaises(p.SetupError, p.google, POOL, {**details, "client_id": "different"})
            fake.client["AllowedOAuthFlows"] = ["code", "implicit"]
            self.assertRaises(p.SetupError, p.google, POOL, details)
            self.assertEqual(fake.writes, ["create-identity-provider", "create-user-pool-client"])

    def test_rejects_wrong_credentials_and_redirect(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "web.json"
            for config in [{"installed": WEB}, {"web": {**WEB, "redirect_uris": ["https://example.invalid/"]}},
                           {"web": {**WEB, "client_secret": ""}}]:
                path.write_text(json.dumps(config))
                self.assertRaises(p.SetupError, p.google_config, path)

    def test_cli_file_private_and_removed_even_after_failure(self):
        files = []

        def fail(args, **options):
            self.assertNotIn(WEB["client_secret"], str(args))
            self.assertNotIn(WEB["client_secret"], str(options["env"]))
            path = Path(args[-1].removeprefix("file://"))
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            self.assertEqual(path.parent.stat().st_mode & 0o777, 0o700)
            self.assertEqual(json.loads(path.read_text())["ProviderDetails"], WEB)
            files.append(path)
            return subprocess.CompletedProcess(args, 1, b"", WEB["client_secret"].encode())

        with patch.object(subprocess, "run", side_effect=fail), self.assertRaises(p.SetupError) as failed:
            p.aws("create-identity-provider", ProviderDetails=WEB)
        self.assertNotIn(WEB["client_secret"], str(failed.exception))
        self.assertFalse(files[0].exists())


if __name__ == "__main__":
    unittest.main()
