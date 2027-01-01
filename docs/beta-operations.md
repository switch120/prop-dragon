# Invite-only beta operations

The [admission switch](../infra/members/README.md#invite-only-beta), [Copper generation switch](../infra/starter/README.md#independent-beta-controls) and hosted Community switch are independent. Leave admission paused during rehearsals. Never add an address to test a rejection in production.

## Internal testing

Follow the [beta test plan](beta-journeys.md). The operator commands `beta_control test-on` and `beta_control test-off` toggle only the exact verified aethercode.com exception. The global admission switch must also be on. An explicit revocation blocks an unclaimed address. Turning off the exception leaves existing memberships active. The throttled test preparation route creates only a passwordless profile, sends no invitation and never grants membership. Treat unused profiles as private data. Ordinary invitations remain mandatory outside this domain.

## Owner invitations

Open **Account → Beta invites** in [Web Studio](https://propdragon.app/studio#beta-invites) or use the same shortcut on connected Mac and sign in to Web Studio as the owner. Opening the tool reads the admission status. Only the operator can resume admissions. While paused, existing members can return and new people cannot claim reservations.

1. After approval, check **Manage members** on Desktop for an existing account. A member who joined before the beta may have no reservation record.
2. Enter one email address and select **Check invitation**. This checks the reservation without changing it. An address with no pending invitation may still belong to an existing member. Check the exact spelling, including any plus tag. The service trims spaces and ignores case.
3. Choose **Reserve spot** and review the address. The initial focus is **Go back**. Choose **Confirm reservation** to reserve the spot. With [email login](../infra/identity/rollout.md) enabled, the service prepares a passwordless Cognito profile during reservation. If the result is uncertain, check the invitation again before retrying. Use **Prepare email sign-in** for older reservations or an interrupted setup. **Copy invitation** copies a draft with the address to your clipboard. Prop Dragon sends no invitation email. Share only after approval.
4. **Revoke invite** opens a review for an unused reservation. Choose **Keep invite** to back out or **Confirm revocation** to remove eligibility. A claimed invite cannot be recycled. Use **Manage members** in Desktop for existing accounts. To verify the result, check the same address again.

When the verified Web sign-in is refused, the visitor sees guidance about the global pause if known. Visitors can check with their inviter and existing members can use their original sign-in method. This message never identifies who has a pending, revoked or claimed seat.

The tool never lists reservations. The server looks up a deterministic address hash. Web revocation leaves an inactive hash in the directory. Include it in deletion and retention reviews. The copied text includes the invited address and stays on your clipboard until replaced.

## Verify before a wave

1. Check the installed Desktop version and signing requirement. Verify the existing workspace opens and a private asset renders. Confirm the project list, preferences, provider file and enrollment survived. Keep the backup private. Refresh old Web Studio tabs before using capture.
2. Use a fresh browser session for an existing ordinary member. Check that Studio opens with the expected subscription and without owner controls. Check the mailing preference screen without opting in. Download the free starter and check its GLB header. Use simulated identities for rejected and concurrent first claims while admissions are paused.
3. Check the aggregate cost report, holds and unmatched attempts. Credit renewals do not replenish the shared allowance. Pause hosted generation on unexplained use. Preserve access to existing work and exports.
4. Check the installed recovery settings, actual notification delivery and the support workflow below. Track outcomes separately for fixtures and production. Obtain approval before any invitation, external notification or paid infrastructure change.

## Live beta controls

On December 26, 2026 UTC, the beta enabled the settings below after updating the [public retention notice](https://propdragon.app/#privacy). The infrastructure templates still default to off. Preserve the deployed parameters, topic, role policies, resource identities and cost tags during future updates. The hosted AI ceiling is **$25 total** across members and experiments. This is a nonrenewing internal limit. It includes outstanding holds and is independent of the provider dashboard.

| Stack | Parameter | Effect when enabled |
| --- | --- | --- |
| Members | `DirectoryRecovery=yes` | Seven-day DynamoDB point-in-time recovery for membership and reservation records. Excludes installation proofs. |
| Starter | `ProjectRecovery=yes` | Version the private ProjectFiles bucket. Expire noncurrent blocks after seven days and clean empty delete markers. Keep current files. |
| Starter | `AlertTopicArn` | Use a verified, existing standard SNS topic in the deployment region. No topic, subscription or address is created. |

Recovery starts when enabled. The Community catalog has a separate 35-day recovery setting in its template. The practical recovery window depends on the overlap of data sources. S3 expiration is asynchronous. Do not promise physical erasure at an exact seven-day deadline. Schedule a quiet window when first enabling versioning, allow propagation and test with disposable files. See [DynamoDB recovery](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-properties-dynamodb-table-pointintimerecoveryspecification.html), [S3 versioning](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-properties-s3-bucket-versioningconfiguration.html) and [expiration](https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-expire-general-considerations.html).

### Alert response

All seven alarms use five-minute windows. Verify the chosen topic allows CloudWatch publication, has an approved recipient and delivers a controlled test before relying on it. Actions can notify people. Test only with authorization.

- One Lambda runtime error or throttle, or one Starter API 5xx response. Check the corresponding deployment, concurrency and integration latency.
- Ten Starter API 4xx responses. Separate expected invitation denials from possible throttling using client evidence. The [HTTP API metric](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-metrics.html) covers all client errors.
- A failed or capacity-limited save. Check service responses, storage and transfers before retrying. Normal version conflicts are excluded. Client-only failures and requests rejected before Lambda need separate evidence.
- Remaining shared allowance at or below $2 including holds, or failure to read the ledger. The existing minute sweep checks the aggregate counter only when monitoring is enabled. Inspect the cost report before admitting work. Missing samples do not establish health.

### Rehearse recovery locally

Use the disposable DynamoDB Local setup in the [verification workflow](../.github/workflows/verify.yml). Set `PD_LOCAL_DYNAMO=1` and run `node --test infra/starter/*.test.cjs` with the local SDK available. Check that the recovery rehearsal line appears and no tests are skipped. The fixture accepts only a loopback endpoint and synthetic table names. It copies two member records, a consumed seat and two hosted partitions into fresh tables. An isolated file map represents restored object versions.

The test adds isolated usage receipts and a shared counter. It exercises a different identity presenting the same address, a limited export of project data, preferences and charges, two revisions, access checks, a corrupt block, a byte-identical GLB export, a suspended account, interrupted cleanup and member removal in the copy. Both members have the same project key. The other account’s records and shared counter must remain unchanged. The source remains available. This does not provision or restore AWS backups, contact support or exercise external deletion.

For a future authorized recovery, restore into isolated tables and a quarantine bucket. Select a common time before loss, match object versions to block hashes, verify each file and history entry, and reconcile storage totals. Apply current suspensions, withdrawals, closed seats and deletion decisions before granting access. Never restore old provider authorizations or overwrite newer projects. Check the control account, then record recovery time and gaps. Remove the temporary environment under the approved retention process.

## Support rehearsal

1. Verify the requester through the existing account. Confirm whether the request is for an export, one project or the whole account. Record the verification time and a case reference privately. Never ask for passwords, session data or API keys.
2. For a project export, include the selected metadata, revision list and file blocks. Verify sizes and hashes. For account requests, also inventory preferences, Creations and linked files, conversations, usage, provider jobs and shared listings. Exclude other users, installation secrets, credentials and provider tokens. Verify the destination before delivery.
3. For approved project deletion, check the exact project and revision and confirm no generation is active. Confirm the deletion marker and absence from the workspace, file history, downloads and gallery. Reopen the workspace to resume interrupted cleanup. Check a second account independently. My Creations, external jobs and local copies are separate.
4. For full closure, record opt-out and revoke linked provider access while still authorized. Suspend access, reconcile pending work, then review Cognito, the member row and reservation, hosted and usage partitions, shared listings, delivery receipts, audit records and backups. Resolve attribution, retention and any shared content before deleting records. Track each external provider separately. Verify the former identity cannot reopen the account. Never infer full closure from project deletion.
5. Keep a minimal receipt of what was exported or removed, what remains, why and when it expires. Test the support mailbox, actual identity revocation, protected export delivery and backup expiry separately before marking the live process verified.

## Rehearsal record · December 26, 2026 UTC

- **Production** — Existing owner and regular member returned. At 00:39 UTC admissions were paused, with no pending reservations or new memberships during the rehearsal. Community stayed limited to built-in starters. All seven alarms were enabled and OK. The recipient confirmed one SNS test. This checks the delivery path. No deliberate outage or forced alarm was used.
- **Recovery** — A private point-in-time restore matched the live directory’s key schema, owner, closed gate and counts. CloudTrail confirmed the source and target. The temporary table was deleted. On a new private test key, two versions and a deletion were followed by recovery and byte verification of the first revision. All test versions and the marker were removed. The two tests ran separately. A seven-day expiry has yet to elapse.
- **Synthetic only** — Owner confirmation, copy, revoke, reissue, denied and concurrent first claims, project export and deletion, suspension and closure. The live [contact page](https://www.aethercode.com/contact/) loaded from the privacy link. No support request was submitted.
- **Before sending** — Verify a support round trip and protected delivery using a controlled recipient. With separate authorization, use a never-enrolled Google address under operator control for one live reservation and first sign-in. Recheck that unrelated addresses stay excluded and pause admissions after the check. Confirm a starter download, a disposable project export and deletion, then review alarms and ledger. Get explicit approval for the first external Web Studio cohort. Keep hosted catalog reuse and public Mac distribution separate.
