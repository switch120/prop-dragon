"""Only the inline code of existing hosted functions belongs to routine releases."""
import copy
import json
import re

from access import FUNCTIONS


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def split(name, template):
    if name == "members":
        # The sole literal block has a fixed indentation in template.yaml.
        head, separator, tail = template.strip().partition("\n        ZipFile: |\n")
        code = re.match(r"(?:          [^\n]*\n|\n)+", tail)
        require(separator and code and "\n  Handler:\n" in head and
                tail[code.end():].startswith("      Handler: index."), "Unexpected member template")
        return (head, tail[code.end():]), {"Handler": code[0]}
    shell = copy.deepcopy(template)
    code = {}
    for key in FUNCTIONS[name]:
        resource = shell["Resources"][key]
        require(resource["Type"] == "AWS::Lambda::Function", "Unexpected resource type")
        body = resource["Properties"]["Code"].pop("ZipFile")
        require(isinstance(body, str) and body.strip(), "Expected inline code")
        code[key] = body
    return shell, code


def changes(name, old, new):
    before, deployed = split(name, old)
    after, candidate = split(name, new)
    require(before == after, name + " has infrastructure changes. Use the infrastructure review path.")
    return [key for key in candidate if deployed[key] != candidate[key]]


def settings(stack):
    require(not stack.get("RoleARN"), "Unexpected stack service role")
    parameters = {p["ParameterKey"]: p["ParameterValue"] for p in stack["Parameters"]}
    if stack["StackName"] == "prop-dragon-starter":
        require(parameters["Billing"] == "off" and parameters["CommunityMode"] in ("starters", "catalog"),
                "Review billing and community settings separately")
    return parameters, {tag["Key"]: tag["Value"] for tag in stack.get("Tags", [])}


def update_request(stack, label):
    params, _ = settings(stack)
    request = dict(StackName=stack["StackId"], ChangeSetName=label, ChangeSetType="UPDATE",
                   Capabilities=["CAPABILITY_IAM"],
                   Parameters=[dict(ParameterKey=k, UsePreviousValue=True) for k in params])
    if stack.get("Tags"):
        request["Tags"] = stack["Tags"]
    return request


def validate(name, expected, result):
    # CloudFormation can propagate an unchanged ARN into a route or timer.
    # Only allow exact, dynamic dependencies. No direct property edits there.
    dependencies = {
        "members": {"MemberIntegration": ("IntegrationUri", "Handler.Arn")},
        "community": {"Integration": ("IntegrationUri", "Privacy.Arn"),
                      "UsageIntegration": ("IntegrationUri", "Usage.Arn")},
        "pilot": {"Integration": ("IntegrationUri", "Backend.Arn")},
        "starter": {"Integration": ("IntegrationUri", "Starter.Arn"),
                    "StudySweep": ("Targets", "Starter.Arn"),
                    "SweepInvoke": ("SourceArn", "StudySweep.Arn")}
    }
    found = set()
    for change in result["Changes"]:
        resource = change["ResourceChange"]
        key = resource["LogicalResourceId"]
        details = resource.get("Details")
        require(resource["Action"] == "Modify" and resource["Scope"] == ["Properties"] and details,
                "Unexpected CloudFormation operation")
        if key in expected:
            require(resource["ResourceType"] == "AWS::Lambda::Function" and
                    resource["Replacement"] == "False" and all(
                        d["Target"]["Name"] == "Code" and d["ChangeSource"] == "DirectModification"
                        for d in details), "Unexpected function change")
            found.add(key)
        else:
            prop, cause = dependencies[name].get(key, (None, None))
            conditional = name == "starter" and key == "SweepInvoke"
            require(prop and (cause.split(".")[0] in expected or conditional) and
                    resource["Replacement"] in (["Conditional", "False"] if conditional else ["False"])
                    and all(d["Evaluation"] == "Dynamic" and d["ChangeSource"] == "ResourceAttribute"
                            and d["Target"]["Name"] == prop and d["CausingEntity"] == cause
                            for d in details), "Unexpected dependent resource change")
    require(found == set(expected), "Missing function update")


def parse(name, raw):
    return raw if name == "members" else json.loads(raw)
