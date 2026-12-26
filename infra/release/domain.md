# Moving Web Studio to propdragon.app

The marketing site uses the apex. Web Studio lives at /studio. The www host is a navigation alias only. Both share the existing private site origin and distribution with propdragon.aethercode.com. No project bucket, provider endpoint, member directory, issuer, pricing, email sender or installation key moves.

## Order of operations

1. Coordinate a quiet window with both publishers. Verify registry delegation against the existing public zone and independent resolvers. Save the zone records, stack templates, parameters, tags, certificate ARN, public build configuration and exact compressed public objects and metadata privately. Match each build against production and stop on unexplained differences.
2. Request a single us-east-1 ACM certificate for the apex, www and the legacy host. Retain the old certificate and DNS validation records. Wait for issuance. The .app names require trusted HTTPS on their very first visit.
3. Use the separate operator infrastructure review path. Render the Starter and Pilot templates from reviewed source. Apply only origin and return URL changes with all parameters retained except the Pilot Certificate. Review CloudFormation change sets for in-place updates and indirect dependencies. Reject data, role, identity, price or admission changes. Keep both origins on the newsletter allowlist and preserve the access-request origin. Verify the new certificate on the deployed distribution using a DNS override before creating address records.
4. Use the [manual Studio release](../pilot/README.md) for this configuration transition. Set only origin to https://propdragon.app in the public configuration and HOSTED_ENDPOINTS. Keep the five-key contract, ETag guards and byte checks. No automatic infrastructure or configuration updates belong in the routine Actions workflow.
5. Verify both sites against CloudFront, with real hostnames and TLS. Recheck delegation, then create only apex and www A and AAAA aliases to that distribution. Publish the reviewed marketing build with canonical links and plain-homepage navigation to the apex. Preserve newsletter confirmation fragments and root OAuth queries on their original host. Update referring sites only after the new homepage and both sign-in choices work.
6. Test public navigation, /studio and /studio/, plans, updates, PKCE callback and logout on both supported origins. Check anonymous denials, unrelated origins, private bucket denial and the disabled billing route. Verify the managed login and Google destinations. Use controlled invited accounts for actual email delivery, Google consent, account linking, refresh and project recovery. Never log credentials, query strings or invitation details. Re-run the read-only hosted comparison.

## Compatibility

The browser holds bearer tokens in memory and one-time login state in session storage. A new origin requires a new browser session. Keep old tabs open to finish uploads and sync drafts. For work saved only in that browser, return to https://propdragon.aethercode.com/studio in the same profile. Do not forward codes, tokens or local storage between origins.

Google federation returns to the unchanged Cognito domain. Drive and Meshy use separate registered returns on the legacy host. Keep /drive.html, /meshy.html and /meshy-client.json there without redirects. Desktop retains its loopback sign-in, API addresses and signed proof. The disabled Stripe test webhook remains on the API. Its browser returns use the apex.

## Rollback

Stop publications and restore the prior marketing index and links first. Retain immutable bundles. Keep both Studio origins and the covering certificate available for open sessions. For an urgent browser rollback, restore the previous public configuration and the saved Studio objects together with their original metadata, guarded by the deployed ETags. Invalidate the changed paths. An old single-origin build needs the legacy site, so drain new visits and send users there first.

If withdrawing the aliases, remove only the newly added records with matching values and wait for DNS caches to expire before restoring the previous Pilot certificate and distribution configuration. Restore the saved service templates in reverse order through reviewed change sets only after outstanding callbacks and signed-in sessions have drained. Retain verification CNAMEs. Never roll back user data or replace clients, pools, tables or buckets. Recheck legacy sign-in, callbacks, delivery, access restrictions and public bytes.
