#!/usr/bin/env bash
# Run from the Studio root in an authenticated deployment role. No AI secrets
# are available to CI or passed in the template or command line.
set -euo pipefail
: "${EXPECTED_ACCOUNT:?Set the approved AWS deployment account}"
export AWS_REGION=us-east-1
test "$(aws sts get-caller-identity --query Account --output text)" = "$EXPECTED_ACCOUNT"
test "$(aws ssm describe-parameters --parameter-filters 'Key=Name,Option=Equals,Values=/prop-dragon/starter/openai' --query 'Parameters[0].Type' --output text)" = SecureString
pilot_param() {
  local v
  v=$(aws cloudformation describe-stacks --stack-name prop-dragon-pilot --query "Stacks[0].Parameters[?ParameterKey=='$1'].ParameterValue" --output text)
  test -n "$v" && test "$v" != None && test "$v" != '****' || exit 1
  printf '%s' "$v"
}
directory=$(mktemp -d)
trap 'rm -f "$directory/template.json"; rmdir "$directory"' EXIT
node infra/starter/template.cjs > "$directory/template.json"
client=$(pilot_param ClientId)
proofs=$(pilot_param ProofTable)
keys=$(pilot_param DesktopKeys)
objects=$(aws cloudformation describe-stack-resource --stack-name prop-dragon-community --logical-resource-id Objects --query StackResourceDetail.PhysicalResourceId --output text)
[[ "$objects" == prop-dragon-community-objects-* ]]
artifacts=$(aws cloudformation describe-stack-resource --stack-name prop-dragon-pilot --logical-resource-id Models --query StackResourceDetail.PhysicalResourceId --output text)
[[ "$artifacts" == prop-dragon-pilot-models-* ]]
aws cloudformation deploy --s3-bucket "$artifacts" --s3-prefix deployment/starter --template-file "$directory/template.json" \
  --stack-name prop-dragon-starter --capabilities CAPABILITY_IAM --tags Project=PropDragon \
  --parameter-overrides CommunityBucket="$objects" DesktopClient="$client" ProofTable="$proofs" DesktopKeys="$keys" \
  --no-fail-on-empty-changeset "$@"
