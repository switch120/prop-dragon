"""Build an in-place message-only update for an existing Prop Dragon user pool."""
import json
from pathlib import Path
import re
import subprocess

import provision as p


def verification():
    script = Path(__file__).resolve().parents[1] / "email/messages.cjs"
    message = json.loads(subprocess.check_output(["node", str(script)]))
    if message["html"].count("{####}") != 1 or "Prop Dragon" not in message["subject"]:
        raise p.SetupError("Invalid verification template.")
    return dict(DefaultEmailOption="CONFIRM_WITH_CODE", EmailSubject=message["subject"],
                EmailMessage=message["html"])


def message_update(info, trigger):
    # Sending only LambdaConfig to UpdateUserPool would reset other settings.
    readonly = set("Id Name Domain CustomDomain Arn EstimatedNumberOfUsers SchemaAttributes CreationDate LastModifiedDate "
                   "UsernameConfiguration AliasAttributes UsernameAttributes".split())
    mutable = set("Policies DeletionProtection LambdaConfig AutoVerifiedAttributes VerificationMessageTemplate "
                  "UserAttributeUpdateSettings MfaConfiguration DeviceConfiguration EmailConfiguration UserPoolTags "
                  "AdminCreateUserConfig AccountRecoverySetting UserPoolTier KeyConfiguration IssuerConfiguration "
                  "AcrConfiguration".split())
    current = info["VerificationMessageTemplate"]
    hooks = dict(info["LambdaConfig"])
    if (info.keys() - readonly - mutable - {"EmailVerificationSubject", "EmailVerificationMessage"} or
            info["Name"] != p.NAME or info["Domain"] != p.DOMAIN or
            info["Arn"] != f"arn:aws:cognito-idp:{p.REGION}:{p.ACCOUNT}:userpool/{info['Id']}" or
            not all(info["UserPoolTags"].get(k) == v for k, v in p.TAGS.items()) or
            info["DeletionProtection"] != "ACTIVE" or not info["AdminCreateUserConfig"]["AllowAdminCreateUserOnly"] or
            info["MfaConfiguration"] != "OFF" or info["EmailConfiguration"]["EmailSendingAccount"] != "DEVELOPER" or
            current.get("DefaultEmailOption") != "CONFIRM_WITH_CODE" or
            hooks.get("CustomMessage", trigger) != trigger or "CustomEmailSender" in hooks or
            not re.fullmatch(rf"arn:aws:lambda:{p.REGION}:{p.ACCOUNT}:function:prop-dragon-identity-mail-Formatter-[\w-]+", trigger)):
        raise p.SetupError("Check the pool, existing settings and message trigger before continuing.")
    for suffix in ("Subject", "Message"):
        if info.get("EmailVerification"+suffix, current.get("Email"+suffix)) != current.get("Email"+suffix):
            raise p.SetupError("Legacy verification fields disagree.")
    if "PreTokenGenerationConfig" in hooks and "PreTokenGeneration" in hooks:
        if hooks["PreTokenGenerationConfig"]["LambdaArn"] != hooks["PreTokenGeneration"]:
            raise p.SetupError("Pre-token hooks disagree.")
        # These are two representations of one trigger. Keep the versioned one.
        del hooks["PreTokenGeneration"]
    hooks["CustomMessage"] = trigger
    update = {k: info[k] for k in mutable if k in info}
    update.update(PoolName=info["Name"], UserPoolId=info["Id"], LambdaConfig=hooks,
                  VerificationMessageTemplate={**current, **verification()})
    return update
