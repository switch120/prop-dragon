# Studio on propdragon.app

Use https://propdragon.app/studio for Web Studio. The apex also serves the public homepage. The www alias supports navigation only. Never forward OAuth codes, session state or browser storage between hosts. Signed Desktop keeps its loopback login. Google federation still returns to Cognito. The independent Drive client returns to https://propdragon.app/drive.html. Meshy uses https://propdragon.app/meshy-client.json and returns to https://propdragon.app/meshy.html. Existing Meshy users may need to reconnect the same account.

## One-time retirement of propdragon.aethercode.com

1. Coordinate with both publishers and drain old sessions. Export browser-only work in its original profile before retirement. Preserve private snapshots of stack templates and parameters, zone records, certificates, the signed Mac bundle and the five hosted objects with metadata. Verify the apex already serves both HTTPS callback pages. Register the new Drive redirect alongside the old one.
2. Prepare the signed Desktop update and review the migration separately from routine publication. Use the Web-only workflow on the reviewed merge for the public client metadata and Studio. Confirm that Meshy reads the new metadata. The ordinary release role must still reject infrastructure changes.
3. Compare live and reviewed templates. In the operator path update Starter and Pilot provider origins, then tighten allowed origins, browser callbacks, logout and newsletter handling. Keep the old distribution alias during verification. Review change sets, preserve all parameters and tags, and reject replacements or unrelated changes. Keep billing off. Preserve the existing access-request origin, private buckets, directory, user pool, project files and API addresses.
4. Check both provider return pages, exact authorization URLs, callback handling and rejection of other origins. Confirm signed-out and simulated member behavior, including a new Desktop Meshy link. Remove only the old Drive redirect once its replacement works. Remove only the old host's A and AAAA aliases after checking their target. Wait for DNS caches, then drop the old CloudFront alias. Retain certificate validation records. Verify the apex, www navigation, protected APIs, email preferences and newsletter CORS. Confirm the retired name has no address.

## Rollback

Restore the prior distribution alias and certificate before restoring the saved DNS records. Register both Drive returns while restoring prior service templates and the prior Studio and Meshy objects with conditional writes. Invalidate the changed paths. Recheck HTTPS and service protections before resuming use. Keep the new apex available throughout. Never roll back member files or overwrite newer profile changes.
