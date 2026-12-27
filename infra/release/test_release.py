import copy
import gzip
import json
import os
from pathlib import Path
import subprocess
import tempfile
from unittest import TestCase, mock

from access import FUNCTIONS, KEYS, ROLE_PREFIXES, render
from backend import changes, parse, settings, update_request, validate
import release


API = "arn:aws:appsync:us-east-1:123:apis/" + "a" * 26
RULE = "prop-dragon-starter-StudySweep-ABC123"
HTTP_API = "abc123def4"
COMMUNITY_API = "abc123def5"


def candidate(name):
    raw = subprocess.check_output(["node", f"infra/{name}/template.cjs"], text=True)
    return parse(name, raw)


def change(key, prop="Code", cause=None, replacement="False"):
    detail = dict(Target=dict(Name=prop), CausingEntity=cause,
                  ChangeSource="ResourceAttribute" if cause else "DirectModification",
                  Evaluation="Dynamic" if cause else "Static")
    return {"ResourceChange": dict(Action="Modify", LogicalResourceId=key,
                                   ResourceType="AWS::Lambda::Function", Scope=["Properties"],
                                   Details=[detail], Replacement=replacement)}


class Hosted(TestCase):
    def test_only_inline_code(self):
        for name, functions in FUNCTIONS.items():
            old = candidate(name)
            self.assertEqual(changes(name, old, old), [])
            if name == "members":
                new = old.replace("ZipFile: |\n", "ZipFile: |\n          // changed\n")
                wrong = new.replace("Timeout: 8", "Timeout: 18")
            else:
                new = copy.deepcopy(old)
                for key in functions:
                    new["Resources"][key]["Properties"]["Code"]["ZipFile"] += "\n// changed"
                wrong = copy.deepcopy(new)
                wrong["Resources"].pop(functions[0] + "Role" if name == "community" else "Role")
            self.assertEqual(changes(name, old, new), list(functions))
            with self.assertRaises(RuntimeError):
                changes(name, old, wrong)

    def test_no_parameter_or_tag_overrides(self):
        state = dict(StackName="prop-dragon-starter", StackId="arn", Tags=[dict(Key="A", Value="B")],
                     Parameters=[dict(ParameterKey="Billing", ParameterValue="off"),
                                 dict(ParameterKey="CommunityMode", ParameterValue="starters")])
        request = update_request(state, "test")
        self.assertEqual(request["Tags"], state["Tags"])
        self.assertEqual(request["ChangeSetType"], "UPDATE")
        self.assertTrue(all(p["UsePreviousValue"] and "ParameterValue" not in p for p in request["Parameters"]))
        state["Parameters"][1]["ParameterValue"] = "catalog"
        self.assertEqual(settings(state)[0]["CommunityMode"], "catalog")
        state["Parameters"][1]["ParameterValue"] = "full"
        with self.assertRaises(RuntimeError):
            settings(state)
        state["Parameters"][1]["ParameterValue"] = "starters"
        for invalid in (dict(RoleARN="x"), dict(Parameters=[dict(ParameterKey="Billing", ParameterValue="test")])):
            with self.assertRaises(RuntimeError):
                settings({**state, **invalid})

    def test_change_set_allowlist(self):
        good = [change("Starter"), change("Integration", "IntegrationUri", "Starter.Arn"),
                change("StudySweep", "Targets", "Starter.Arn"),
                change("SweepInvoke", "SourceArn", "StudySweep.Arn", "Conditional")]
        validate("starter", ["Starter"], dict(Changes=good))
        for bad in (change("Role"), change("Starter", "Environment"), change("Other"),
                    change("Starter", replacement="True"), change("Integration", "IntegrationUri"),
                    change("StudySweep", "Targets", "Other.Arn")):
            with self.assertRaises(RuntimeError):
                validate("starter", ["Starter"], dict(Changes=[*good, bad]))
        for action in ("Remove", "Add"):
            good[0]["ResourceChange"]["Action"] = action
            with self.assertRaises(RuntimeError):
                validate("starter", ["Starter"], dict(Changes=good))

    def test_reject_role_broadening(self):
        roles = ["arn:aws:iam::123:role/" + prefix + "-ABC123" for prefix in ROLE_PREFIXES]
        for bad in [roles[:-1], roles + [roles[0]], [roles[0]] * len(roles),
                    [roles[0] + "*", *roles[1:]], [roles[0].replace("123:", "456:"), *roles[1:]],
                    ["arn:aws:iam::123:role/other-ABC123", *roles[1:]]]:
            with self.assertRaises(ValueError):
                render("123", "repo:test", "site", "id", "models", bad, API, RULE, HTTP_API, COMMUNITY_API)

    def test_reject_wider_starter_dependencies(self):
        roles = ["arn:aws:iam::123:role/" + prefix + "-ABC123" for prefix in ROLE_PREFIXES]
        for api, rule in [(API[:-1] + "*", RULE), (API.replace(":123:", ":456:"), RULE),
                          (API, RULE + "*"), (API, "other-rule")]:
            with self.assertRaises(ValueError):
                render("123", "repo:test", "site", "id", "models", roles, api, rule, HTTP_API, COMMUNITY_API)
        for invalid in ("", "*", HTTP_API[:-1] + "*", HTTP_API + "/routes", HTTP_API + "\n",
                        "A" + HTTP_API[1:], HTTP_API[:-1], API):
            with self.assertRaises(ValueError):
                render("123", "repo:test", "site", "id", "models", roles, API, RULE, invalid, COMMUNITY_API)
            with self.assertRaises(ValueError):
                render("123", "repo:test", "site", "id", "models", roles, API, RULE, HTTP_API, invalid)
        with self.assertRaises(ValueError):
            render("123", "repo:test", "site", "id", "models", roles, API, RULE, HTTP_API, HTTP_API)

    def test_trust_and_write_limits(self):
        execution = ["arn:aws:iam::123:role/" + prefix + "-ABC123" for prefix in ROLE_PREFIXES]
        roles = render("123", "repo:test", "site", "id", "models", execution, API, RULE, HTTP_API, COMMUNITY_API)["Resources"]
        for name, role in roles.items():
            props = role["Properties"]
            claims = props["AssumeRolePolicyDocument"]["Statement"][0]["Condition"]["StringEquals"]
            self.assertEqual(claims["token.actions.githubusercontent.com:ref"], "refs/heads/main")
            rules = props["Policies"][0]["PolicyDocument"]["Statement"]
            actions = {a for rule in rules for a in rule["Action"]}
            if name == "Check":
                self.assertEqual(actions, {"s3:GetObject", "cloudformation:GetTemplate",
                                           "cloudformation:DescribeStacks"})
                continue
            self.assertEqual(claims["token.actions.githubusercontent.com:sub"],
                             "repo:test:environment:hosted-production")
            restricted = [r for r in rules if "Condition" in r]
            self.assertEqual(len(restricted), 6)
            role = "arn:aws:iam::123:role/prop-dragon-starter-Role-ABC123"
            function = "arn:aws:lambda:us-east-1:123:function:prop-dragon-starter"
            timer = "arn:aws:events:us-east-1:123:rule/" + RULE
            for rule in restricted:
                condition = {"aws:CalledViaLast": "cloudformation.amazonaws.com"}
                if "iam:PassRole" in rule["Action"]:
                    condition["iam:PassedToService"] = "lambda.amazonaws.com"
                self.assertEqual(rule["Condition"], {"StringEquals": condition})
            extra = {action: r["Resource"] for r in restricted for action in r["Action"]}
            self.assertEqual(extra, {
                "apigateway:GET": ["arn:aws:apigateway:us-east-1::/apis/" + api
                                   for api in (HTTP_API, COMMUNITY_API)],
                "iam:PassRole": role, "iam:GetRolePolicy": role, "iam:ListRolePolicies": role,
                "iam:ListAttachedRolePolicies": role, "appsync:GetApi": API,
                "events:DescribeRule": timer, "events:ListTagsForResource": timer,
                "events:ListTargetsByRule": timer, "lambda:GetFunctionCodeSigningConfig": function,
                "lambda:GetRuntimeManagementConfig": function, "lambda:GetFunctionRecursionConfig": function,
                "lambda:UpdateFunctionConfiguration": function})
            direct = [r for r in rules if "Condition" not in r]
            self.assertEqual([r["Resource"] for r in rules for a in r["Action"]
                              if a.startswith("apigateway:")], [extra["apigateway:GET"]])
            self.assertFalse(any(a in extra for r in direct for a in r["Action"]))
            iam = [r for r in direct if any(a.startswith("iam:") for a in r["Action"])]
            self.assertEqual(iam, [{"Effect": "Allow", "Action": ["iam:GetRole"], "Resource": sorted(execution)}])
            self.assertEqual({a for a in actions if a.startswith("lambda:Update")},
                             {"lambda:UpdateFunctionCode", "lambda:UpdateFunctionConfiguration"})
            self.assertFalse(any(a.startswith("ssm:") or "DeleteObject" in a for a in actions))
            self.assertEqual([r["Resource"] for r in rules if r["Action"] == ["s3:PutObject"]],
                             [["arn:aws:s3:::site/" + key for key in KEYS]])

    @mock.patch("release.aws")
    @mock.patch("release.current")
    @mock.patch("release.put")
    @mock.patch("release.backup")
    def test_backup_first_and_conditional_upload(self, backup, put, current, aws):
        files = {k: k.encode() for k in KEYS}
        old = {k: ({"ETag": k}, b"old") for k in KEYS}
        current.side_effect = lambda bucket, key: ({}, files[key])
        aws.return_value = {"Invalidation": {"Id": "i"}}
        site = {"Site": "test", "Distribution": "test"}
        backup.side_effect = RuntimeError("unavailable")
        with self.assertRaises(RuntimeError):
            release.publish_web(site, old, files, KEYS)
        put.assert_not_called()
        backup.side_effect = None
        release.publish_web(site, old, files, KEYS)
        self.assertEqual([c.args[1] for c in put.call_args_list], list(KEYS))
        for call in put.call_args_list:
            _, key, data, *opts = call.args
            self.assertEqual(opts[opts.index("--if-match") + 1], key)
            self.assertEqual(data if key.endswith(".json") else gzip.decompress(data), files[key])
        self.assertEqual(aws.call_count, 2)

    @mock.patch("release.check_public")
    @mock.patch("release.current")
    @mock.patch("release.stack")
    @mock.patch("release.publish_web")
    @mock.patch("release.publish_stack")
    @mock.patch("release.template")
    def test_default_plan_never_writes_and_drift_blocks_publish(self, template, backend, web,
                                                               stack, current, public):
        out = {"ApiUrl": "api", "Endpoint": "starter", "EventHost": "events", "WebClient": "client",
               "Site": "site"}
        stack.return_value = {"Outputs": [dict(OutputKey=k, OutputValue=v) for k, v in out.items()]}
        config = dict(api="api", starter="starter", eventHost="events", client="client", origin=release.ORIGIN)
        workshop = dict(model="x", thumb="x", download="", pilot=config)
        body = ('Content-Security-Policy id="pd-workshop">' + json.dumps(workshop) + '</script>').encode()
        current.return_value = ({"ETag": "1"}, body)
        with tempfile.TemporaryDirectory() as directory, mock.patch.object(release, "BUILD", Path(directory)):
            path = Path(directory) / "templates"
            path.mkdir()
            originals = {}
            for name in FUNCTIONS:
                value = candidate(name)
                originals[name] = value
                (path / name).write_text(value if name == "members" else json.dumps(value))
            originals["members"] = originals["members"].replace("ZipFile: |\n", "ZipFile: |\n          // old\n")
            template.side_effect = list(originals.values()) * 2
            log = path / "output"
            with mock.patch.dict(os.environ, GITHUB_OUTPUT=str(log)):
                release.run("backend", False)
            fields = dict(row.split("=") for row in log.read_text().splitlines())
            self.assertEqual(fields["changed"], "true")
            current.return_value = ({"ETag": "2"}, body)
            with mock.patch.dict(os.environ, APPROVED_PLAN=fields["fingerprint"]):
                with self.assertRaisesRegex(RuntimeError, "Plan changed"):
                    release.run("backend", True)
            backend.assert_not_called()
            web.assert_not_called()
