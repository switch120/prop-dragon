"""Render the one-time IAM bootstrap from operator-supplied identifiers, outside Actions."""
import json
import os

KEYS = ("drive.html", "meshy-client.json", "meshy.html", "studio/", "studio")
FUNCTIONS = {"members": ("Handler",), "community": ("Privacy", "Usage", "Registrar"),
             "starter": ("Starter",), "pilot": ("Backend",)}


def allow(actions, resources):
    return {"Effect": "Allow", "Action": actions.split(), "Resource": resources}


def render(account, subject, bucket, distribution, models):
    iam = "arn:aws:iam::" + account
    region = "us-east-1:" + account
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
        allow("lambda:GetFunction lambda:GetFunctionConfiguration lambda:ListTags "
              "lambda:UpdateFunctionCode", functions)
    ]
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
    print(json.dumps(render(*(os.environ[key] for key in
                              ("ACCOUNT", "SUB_PREFIX", "SITE", "DISTRIBUTION", "MODELS")))))
