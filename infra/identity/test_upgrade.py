import unittest
from unittest.mock import patch
import provision as p
import upgrade


@patch.object(p, "ACCOUNT", "123456789012")
class Upgrade(unittest.TestCase):
    def setUp(self):
        self.pool = dict(Id="us-east-1_test", UserPoolTier="LITE", UserPoolTags=p.TAGS, Name=p.NAME, Domain=p.DOMAIN,
                         UsernameConfiguration={"CaseSensitive": False}, AdminCreateUserConfig={"AllowAdminCreateUserOnly": True},
                         DeletionProtection="ACTIVE", MfaConfiguration="OFF", Policies={"PasswordPolicy": {"MinimumLength": 8}})
        self.client = dict(ClientId="desktop", UserPoolId=self.pool["Id"], ClientName=p.CLIENT, CallbackURLs=[p.CALLBACK],
                           LogoutURLs=[p.LOGOUT], AllowedOAuthFlows=["code"], AllowedOAuthScopes=["openid", "email", "profile"],
                           SupportedIdentityProviders=["Google"], WriteAttributes=["email"], RefreshTokenValidity=30)
        self.trigger = "arn:aws:lambda:us-east-1:123456789012:function:prop-dragon-starter-Token-abc"
        self.args = (self.pool, self.client, self.trigger, "login@aethercode.com")

    def test_in_place_and_invite_only(self):
        pool, client = upgrade.plan(*self.args)
        self.assertEqual(pool["UserPoolId"], self.pool["Id"])
        self.assertTrue(pool["AdminCreateUserConfig"]["AllowAdminCreateUserOnly"])
        self.assertEqual(pool["Policies"]["SignInPolicy"]["AllowedFirstAuthFactors"], ["PASSWORD", "EMAIL_OTP"])
        self.assertEqual(pool["AccountRecoverySetting"]["RecoveryMechanisms"],
                         [{"Priority": 1, "Name": "verified_email"}])
        self.assertEqual(pool["UserAttributeUpdateSettings"]["AttributesRequireVerificationBeforeUpdate"], ["email"])
        self.assertEqual(pool["LambdaConfig"]["PreTokenGeneration"], self.trigger)
        self.assertEqual(client["ClientId"], "desktop")
        self.assertEqual(client["RefreshTokenValidity"], 30)
        self.assertEqual(client["SupportedIdentityProviders"], ["Google", "COGNITO"])
        self.assertIn("SignInWithApple", upgrade.plan(*self.args, apple=True)[1]["SupportedIdentityProviders"])

    def test_domain_is_managed_separately(self):
        self.pool["CustomDomain"] = "login.propdragon.app"
        self.assertNotIn("CustomDomain", upgrade.plan(*self.args)[0])
        self.pool["CustomDomain"] = "unexpected.example.org"
        self.assertRaises(p.SetupError, upgrade.plan, *self.args)

    def test_refuses_drift(self):
        for extra in ({"AliasAttributes": ["email"]}, {"AdminCreateUserConfig": {}},
                      {"LambdaConfig": {"PreTokenGeneration": "other"}}, {"Unreviewed": True}):
            with self.assertRaises((p.SetupError, KeyError)):
                upgrade.plan({**self.pool, **extra}, *self.args[1:])
        self.client["AllowedOAuthFlows"].append("implicit")
        self.assertRaises(p.SetupError, upgrade.plan, *self.args)
