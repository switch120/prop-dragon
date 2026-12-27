"""Render the one-time IAM bootstrap from operator-supplied identifiers, outside Actions."""
import json
import os
import re

KEYS = ("drive.html", "meshy-client.json", "meshy.html", "studio/", "studio")
FUNCTIONS = {"members": ("Handler",), "community": ("Privacy", "Usage", "Registrar"),
             "starter": ("Starter",), "pilot": ("Backend",)}


def allow(actions, resources):
    return {"Effect": "Allow", "Action": actions.split(), "Resource": resources}


ROLE_PREFIXES = (
    "prop-dragon-members-ExecutionRole", "prop-dragon-community-PrivacyRole",
    "prop-dragon-community-UsageRole", "prop-dragon-community-RegistrarRole",
    "prop-dragon-starter-Role", "prop-dragon-pilot-Role",
)


def render(account, subject, bucket, distribution, models, execution_roles, live_api, sweep_rule,
           http_api, community_http_api):
    # CloudFormation resolves Role.Arn even when the change set only touches Code.
    expected = {f"arn:aws:iam::{account}:role/{prefix}" for prefix in ROLE_PREFIXES}
    if (not isinstance(execution_roles, list) or len(execution_roles) != len(expected)
            or not all(isinstance(role, str) and re.fullmatch(r"[A-Za-z0-9]+", role.rpartition("-")[2])
                       for role in execution_roles)
            or {role.rpartition("-")[0] for role in execution_roles} != expected):
        raise ValueError("Provide one exact execution role ARN per hosted function")
    iam = "arn:aws:iam::" + account
    region = "us-east-1:" + account
    api_prefix = f"arn:aws:appsync:{region}:apis/"
    if not live_api.startswith(api_prefix) or not re.fullmatch(r"[a-z0-9]{26}", live_api[len(api_prefix):]):
        raise ValueError("Expected the exact Starter Live API ARN")
    if not re.fullmatch(r"prop-dragon-starter-StudySweep-[a-zA-Z0-9]+", sweep_rule):
        raise ValueError("Expected the exact Starter StudySweep rule name")
    api_ids = (http_api, community_http_api)
    if http_api == community_http_api or not all(re.fullmatch(r"[a-z0-9]{10}", api) for api in api_ids):
        raise ValueError("Expected distinct Starter and Community HTTP API IDs")
    starter_role = next(role for role in execution_roles if ":role/prop-dragon-starter-Role-" in role)
    starter = f"arn:aws:lambda:{region}:function:prop-dragon-starter"

    def via_stack(actions, resource, **extra):
        condition = {"aws:CalledViaLast": "cloudformation.amazonaws.com", **extra}
        return {**allow(actions, resource), "Condition": {"StringEquals": condition}}

    stacks = [f"arn:aws:cloudformation:{region}:stack/prop-dragon-{name}/*" for name in FUNCTIONS]
    functions = [f"arn:aws:lambda:{region}:function:prop-dragon-{name}" for name in
                 ("members-members", "community-privacy", "community-usage",
                  "community-registrar", "starter", "pilot")]
    files = [f"arn:aws:s3:::{bucket}/{key}" for key in KEYS]
    read = [allow("cloudformation:DescribeStacks cloudformation:GetTemplate", stacks),
            allow("s3:GetObject", files)]
    writes = [
        allow("s3:PutObject", files),
        allow("s3:PutObject s3:GetObject", f"arn:aws:s3:::{models}/deployment/hosted/*"),
        allow("cloudfront:CreateInvalidation cloudfront:GetInvalidation",
              f"arn:aws:cloudfront::{account}:distribution/{distribution}"),
        allow("cloudformation:CreateChangeSet cloudformation:DescribeChangeSet "
              "cloudformation:ExecuteChangeSet cloudformation:DeleteChangeSet", stacks),
        allow("iam:GetRole", sorted(execution_roles)),
        allow("lambda:GetFunction lambda:GetFunctionConfiguration lambda:ListTags "
              "lambda:UpdateFunctionCode", functions)
    ]
    # CloudFormation replays configuration before uploading code even for
    # code-only updates. Limit these extra operations to Starter via the stack.
    writes.extend([
        via_stack("appsync:GetApi", live_api),
        # CloudFormation reads Api.ApiEndpoint for Starter.Endpoint and Community.ApiUrl.
        via_stack("apigateway:GET", [f"arn:aws:apigateway:us-east-1::/apis/{api}" for api in api_ids]),
        via_stack("events:DescribeRule events:ListTagsForResource events:ListTargetsByRule",
                  f"arn:aws:events:{region}:rule/{sweep_rule}"),
        via_stack("iam:ListAttachedRolePolicies iam:ListRolePolicies iam:GetRolePolicy", starter_role),
        via_stack("lambda:GetFunctionCodeSigningConfig lambda:GetFunctionRecursionConfig "
                  "lambda:GetRuntimeManagementConfig lambda:UpdateFunctionConfiguration", starter),
        via_stack("iam:PassRole", starter_role, **{"iam:PassedToService": "lambda.amazonaws.com"}),
    ])
    resources = {}
    for name, suffix, rules in (
            ("Check", "ref:refs/heads/main", read),
            ("Publish", "environment:hosted-production", read + writes)):
        claims = {"aud": "sts.amazonaws.com", "sub": subject + ":" + suffix,
                  "ref": "refs/heads/main", "workflow": "Hosted releases",
                  "actor_id": "4776856", "repository_id": "1509501810"}
        trust = {"Effect": "Allow", "Action": "sts:AssumeRoleWithWebIdentity",
                 "Principal": {"Federated": iam + ":oidc-provider/token.actions.githubusercontent.com"},
                 "Condition": {"StringEquals": {"token.actions.githubusercontent.com:" + k: v
                                                for k, v in claims.items()}}}
        resources[name] = {"Type": "AWS::IAM::Role", "Properties": {
            "AssumeRolePolicyDocument": {"Version": "2012-10-17", "Statement": [trust]},
            "Policies": [{"PolicyName": "Hosted" + name,
                          "PolicyDocument": {"Version": "2012-10-17", "Statement": rules}}]}}
    return {"Resources": resources, "Outputs": {
        name: {"Value": {"Fn::GetAtt": [name, "Arn"]}} for name in resources}}


if __name__ == "__main__":
    args = [os.environ[key] for key in ("ACCOUNT", "SUB_PREFIX", "SITE", "DISTRIBUTION", "MODELS")]
    print(json.dumps(render(*args, json.loads(os.environ["EXECUTION_ROLES"]),
                            os.environ["STARTER_LIVE_API"], os.environ["STARTER_SWEEP_RULE"],
                            os.environ["STARTER_HTTP_API_ID"], os.environ["COMMUNITY_HTTP_API_ID"])))
