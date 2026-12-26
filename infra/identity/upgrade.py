"""Plan the in-place managed login upgrade. No create, delete or user migration."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys

import provision as p


def plan(info, client, trigger, sender, apple=False):
    pool_id = info["Id"]
    if not (info["Name"] == p.NAME and info["Domain"] == p.DOMAIN and
            info.get("CustomDomain") in (None, "login.propdragon.app") and
            info["DeletionProtection"] == "ACTIVE" and info["UserPoolTier"] in ("LITE", "ESSENTIALS") and
            all(info["UserPoolTags"].get(k) == v for k, v in p.TAGS.items()) and
            info["AdminCreateUserConfig"]["AllowAdminCreateUserOnly"] is True and
            info["UsernameConfiguration"]["CaseSensitive"] is False and
            not info.get("AliasAttributes") and not info.get("UsernameAttributes") and
            info["MfaConfiguration"] == "OFF" and not info.get("SmsConfiguration") and
            set(info["Policies"].get("SignInPolicy", {}).get("AllowedFirstAuthFactors", [])) <= {"PASSWORD", "EMAIL_OTP"}):
        raise p.SetupError("Pool configuration differs. Review before upgrading.")
    if not re.fullmatch(rf"arn:aws:lambda:{p.REGION}:{p.ACCOUNT}:function:prop-dragon-starter-Token-[\w-]+", trigger):
        raise p.SetupError("Expected the Starter TokenTrigger output.")
    if not re.fullmatch(r"[a-zA-Z0-9._+-]+@aethercode\.com", sender):
        raise p.SetupError("Specify a verified Aethercode SES sender.")
    hooks = dict(info.get("LambdaConfig", {}))
    if hooks.get("PreTokenGeneration", trigger) != trigger or hooks.get(
            "PreTokenGenerationConfig", {}).get("LambdaArn", trigger) != trigger:
        raise p.SetupError("Existing pre-token hook would be replaced.")
    hooks.pop("PreTokenGenerationConfig", None)
    hooks["PreTokenGeneration"] = trigger
    # UpdateUserPool resets omitted mutable settings. Reject unreviewed fields.
    readonly = set("Id Name Domain CustomDomain Arn EstimatedNumberOfUsers SchemaAttributes CreationDate LastModifiedDate "
                   "UsernameConfiguration AliasAttributes UsernameAttributes".split())
    mutable = set("Policies DeletionProtection LambdaConfig AutoVerifiedAttributes VerificationMessageTemplate "
                  "UserAttributeUpdateSettings MfaConfiguration DeviceConfiguration EmailConfiguration UserPoolTags "
                  "AdminCreateUserConfig AccountRecoverySetting UserPoolTier KeyConfiguration IssuerConfiguration".split())
    if info.keys() - readonly - mutable:
        raise p.SetupError("Unreviewed pool setting. Check the update request.")
    pool = {k: info[k] for k in mutable if k in info}
    policy = dict(info["Policies"]["PasswordPolicy"])
    policy["MinimumLength"] = max(15, policy["MinimumLength"])
    pool.update(UserPoolId=pool_id, PoolName=p.NAME, UserPoolTier="ESSENTIALS", LambdaConfig=hooks,
                Policies={"PasswordPolicy": policy, "SignInPolicy": {"AllowedFirstAuthFactors": ["PASSWORD", "EMAIL_OTP"]}},
                AutoVerifiedAttributes=["email"], UserAttributeUpdateSettings={"AttributesRequireVerificationBeforeUpdate": ["email"]},
                AccountRecoverySetting={"RecoveryMechanisms": [{"Priority": 1, "Name": "verified_email"}]},
                EmailConfiguration={"EmailSendingAccount": "DEVELOPER", "From": f"Prop Dragon <{sender}>",
                                    "SourceArn": f"arn:aws:ses:{p.REGION}:{p.ACCOUNT}:identity/{sender}"},
                VerificationMessageTemplate={"DefaultEmailOption": "CONFIRM_WITH_CODE",
                                             "EmailSubject": "Your Prop Dragon verification code",
                                             "EmailMessage": "Your Prop Dragon code is {####}. Never share this code."})
    providers = ["Google", "COGNITO"] + (["SignInWithApple"] if apple else [])
    if not (client["UserPoolId"] == pool_id and client["ClientName"] == p.CLIENT and not client.get("ClientSecret") and
            client["CallbackURLs"] == [p.CALLBACK] and client["LogoutURLs"] == [p.LOGOUT] and
            client["AllowedOAuthFlows"] == ["code"] and set(client["AllowedOAuthScopes"]) == {"openid", "email", "profile"} and
            client["WriteAttributes"] == ["email"] and "Google" in client["SupportedIdentityProviders"] and
            set(client["SupportedIdentityProviders"]) <= set(providers)):
        raise p.SetupError("Unexpected desktop client.")
    desktop = {k: v for k, v in client.items() if k not in ("CreationDate", "LastModifiedDate")}
    desktop.update(ExplicitAuthFlows=["ALLOW_REFRESH_TOKEN_AUTH", "ALLOW_USER_AUTH"], SupportedIdentityProviders=providers)
    return pool, desktop


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    for key in ("pool-id", "client-id", "trigger", "sender"):
        cli.add_argument("--" + key, required=True)
    cli.add_argument("--apple", action="store_true")
    cli.add_argument("--apply", action="store_true")
    args = cli.parse_args()
    p.check_operator()
    p.check_history()
    target = {"UserPoolId": args.pool_id}
    info = p.aws("describe-user-pool", **target)["UserPool"]
    client = p.aws("describe-user-pool-client", **target, ClientId=args.client_id)["UserPoolClient"]
    pool, desktop = plan(info, client, args.trigger, args.sender, args.apple)
    if args.apple:
        provider = p.aws("describe-identity-provider", **target, ProviderName="SignInWithApple")["IdentityProvider"]
        if provider.get("AttributeMapping", {}).get("email") != "email" or provider["AttributeMapping"].get("email_verified") != "email_verified":
            raise p.SetupError("Check Apple's verified email mapping.")
    print("Existing pool and desktop client validated. Essentials, managed login, SES and email recovery selected.")
    if not args.apply:
        print("Plan only. No changes made.")
        return
    stack = p.aws("describe-stacks", StackName="prop-dragon-starter")["Stacks"][0]
    outputs = {o["OutputKey"]: o["OutputValue"] for o in stack["Outputs"]}
    params = {o["ParameterKey"]: o["ParameterValue"] for o in stack["Parameters"]}
    members = p.aws("describe-stacks", StackName="prop-dragon-members")["Stacks"][0]
    directory = {o["OutputKey"]: o["OutputValue"] for o in members["Outputs"]}
    if (outputs.get("TokenTrigger") != args.trigger or params["Pool"] != args.pool_id or
            params["DesktopClient"] != args.client_id or params["Members"] != directory["TableName"] or
            directory["UserPoolId"] != args.pool_id or directory["ClientId"] != args.client_id):
        raise p.SetupError("Existing deployment does not match this plan.")
    if args.sender == "login@aethercode.com":
        identity = p.aws("get-email-identity", EmailIdentity="aethercode.com")
        if not identity.get("VerifiedForSendingStatus") or identity["DkimAttributes"]["Status"] != "SUCCESS":
            raise p.SetupError("Verify the SES domain and DKIM first.")
        pool["EmailConfiguration"]["SourceArn"] = f"arn:aws:ses:{p.REGION}:{p.ACCOUNT}:identity/aethercode.com"
        pool["EmailConfiguration"]["ReplyToEmailAddress"] = "support@aethercode.com"
    elif not p.aws("get-email-identity", EmailIdentity=args.sender).get("VerifiedForSendingStatus"):
        raise p.SetupError("Verify the sender in SES first.")
    audit = subprocess.run(["node", str(Path(__file__).resolve().parent.parent / "members/protect.cjs"), "--require-paused"],
                           env=dict(os.environ, AWS_IGNORE_CONFIGURED_ENDPOINT_URLS="true"), capture_output=True)
    if audit.returncode or json.loads(audit.stdout)["missing"]:
        raise p.SetupError("Pause admissions and protect all legacy seats before enabling email.")
    p.aws("update-user-pool", **pool)
    p.aws("update-user-pool-client", **desktop)
    for client_id in (params["Client"], args.client_id):
        try:
            p.aws("describe-managed-login-branding-by-client", **target, ClientId=client_id)
        except p.SetupError as error:
            if "ResourceNotFoundException" not in str(error):
                raise
            p.aws("create-managed-login-branding", **target, ClientId=client_id, UseCognitoProvidedValues=True)
    p.aws("update-user-pool-domain", **target, Domain=p.DOMAIN, ManagedLoginVersion=2)
    print("Update submitted. Verify domain status and both managed login styles before publishing.")


if __name__ == "__main__":
    try:
        main()
    except p.SetupError as error:
        sys.exit(str(error))
