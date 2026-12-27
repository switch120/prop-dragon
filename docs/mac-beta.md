# Connected Mac beta release

Use the operator’s Apple silicon Mac. Keep personal signing keys and notarization credentials in Keychain. A Developer ID signature covers the app. Each Mac still needs [installation enrollment](../infra/members/README.md#installation-enrollment), and each user needs an active membership.

## Build

1. Select the approved commit in a clean checkout. Record its SHA and the app version. Follow the [build prerequisites](desktop.md#build-and-launch-connected-desktop) through the tests. Verify the ignored deployment configuration points to the intended public endpoints.
2. Use the team’s [Developer ID Application certificate](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/). Check the team and certificate with `security find-identity -v -p codesigning`. Put only its 40-character fingerprint in the ignored file `desktop/developer-id.local`. Leave `desktop/signing.local` alone.
3. Run `npm --prefix desktop run package:beta`. Stop on failure. The build signs nested code and the app with hardened runtime and secure timestamps. It verifies the signature and starts the generic helper in Node mode. It does not upload or install the result.

## Notarize the approved app

Only after release approval, use a notarization profile configured privately with `xcrun notarytool store-credentials`. For the following example the profile is named `PropDragonBeta`. Follow [Apple’s notarization workflow](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow). Use a new staging directory for each run.

```sh
set -eu
app="desktop/out/developer-id/Prop Dragon-darwin-arm64/Prop Dragon.app"
stage=$(mktemp -d desktop/out/submission.XXXXXX)
codesign --verify --deep --strict "$app"
codesign -dv --verbose=4 "$app"
ditto -c -k --keepParent "$app" "$stage/submission.zip"
```

Check the team, bundle identifier, version and timestamp before submission. Submit the verified ZIP from the same shell.

```sh
xcrun notarytool submit "$stage/submission.zip" --keychain-profile PropDragonBeta --wait
```

Require **Accepted**, record the submission ID and review the notarization log. In the same shell, staple the ticket to the app and create a fresh delivery ZIP.

```sh
xcrun stapler staple "$app"
xcrun stapler validate "$app"
codesign --verify --deep --strict "$app"
spctl --assess --type execute --verbose=4 "$app"
ditto -c -k --keepParent "$app" "$stage/Prop-Dragon-beta-arm64.zip"
mkdir "$stage/check"
ditto -x -k "$stage/Prop-Dragon-beta-arm64.zip" "$stage/check"
codesign --verify --deep --strict "$stage/check/Prop Dragon.app"
xcrun stapler validate "$stage/check/Prop Dragon.app"
spctl --assess --type execute --verbose=4 "$stage/check/Prop Dragon.app"
shasum -a 256 "$stage/Prop-Dragon-beta-arm64.zip"
```

Record the final digest. Only the final ZIP is for delivery. Keep submission files private.

## Clean Mac acceptance

- Use a second, non-owner Apple silicon Mac and the actual private download channel. Compare the ZIP digest, retain quarantine and install in Applications. Verify the team, signature, stapled ticket and Gatekeeper acceptance. Stop if an override is needed.
- Verify the signed app starts locked. Quit, prepare that Mac’s public key from the installed executable and confirm the release and key with the operator. Never transfer a profile, encrypted installation file, sign-in token or private key.
- After approval add the public key to the existing list on Members, Community and Starter. Review parameter-only changes, retain prior keys and verify all three lists match. Check access on the original installation as well. Roll back a failed addition by removing only the new key across all three services.
- Sign in with an existing test member. Compare the saved Web project, exported files, plan and credits. Quit and relaunch. Sign out, switch to a second test member and check that private files, messages, previews and drafts are absent. Switch back and verify the original project. Test a signed update in place before making it the routine channel.
- Record results separately for the new Mac and the existing development install. A signer change may prompt for Keychain access. Preserve the operator’s installation and data while testing.
