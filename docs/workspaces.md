# Prop Dragon workspaces

Start in the browser with one GLB, move to Desktop when the game folder matters, or build Local for a private, operator-managed setup. A person can use their own AI on any desktop plan. Their provider may charge them. Account credits pay for compute supplied by Prop Dragon.

| Capability | Web Studio | Browser preview | Connected Desktop | Prop Dragon Local |
| --- | --- | --- | --- | --- |
| Inspect an embedded GLB, play animation, show bones and wireframe, export PNG | Yes | Yes | Yes, in the project viewer | Yes, in the project viewer |
| Persistent Godot folders, file monitoring, Checks and native Blender work | Reselect after reload, no native workers | No | Yes | Yes |
| Personal Codex chat and personal API key for supported tasks | No | No | All plans | Yes |
| Local Studio, sounds, animation and rigging | Yes, browser storage | Yes, browser storage | Yes | Yes |
| [Provider folders](cloud-folders.md) via the system file picker | Models and Studio imports | Models and Studio imports | Models and Studio imports | Models and Studio imports |
| [Cloud projects](cloud-folders.md) and direct Drive imports | Yes | No | Yes | No |
| Create local game from a Foundation | ZIP | ZIP | Direct or ZIP | Direct or ZIP |
| Membership, usage sync and account privacy | Yes | No | Enrolled pilot | No |
| Prop Dragon AI | Included with membership | Standalone preview unavailable | Included with membership | Unavailable |
| [Meshy](meshy-roadmap.md) from approved art | Personal Meshy account | Import GLB | Personal Meshy account | Import GLB |
| Personal balance | Copper Cloud | None | Usage | None |
| [Cloud metrics](metrics.md) | Verified owner only | None | None | None |

## Run locally from source

The tested setup is an Apple silicon Mac with Node 22.22.3, npm, Git, Xcode Command Line Tools, Blender 5.2 and Godot 4.7 in Applications. Use a graphical session. Install dependencies at both levels. Build and open the separate local app.

```sh
npm ci
npm --prefix desktop ci
npm --prefix desktop run package:local
open "desktop/out/Prop Dragon Local-darwin-arm64/Prop Dragon Local.app"
```

Close the connected app first. Both editions use loopback port 19150, with separate session credentials, app IDs, storage and native catalogs. Local excludes the connected identity file, login implementation, installation signer and account bridge. It starts Workshop without any Prop Dragon service. No production configuration or AWS resources are needed. This is a local build with ad hoc signing. It does not provide multi-user authentication or a public server. Keep loopback private.

Use **Add folder** for each trusted Godot folder. For optional chat, sign into the Codex CLI on the Mac, select **App settings → General → Copper provider → My Codex chat + personal API for reviews**, quit and reopen. For a personal API key, use the secure prompt from the matching CLI. From the source checkout use

```sh
PD_NATIVE_HOME="$HOME/Library/Application Support/Prop Dragon Local/native" ./gam rotate-key
```

Alternatively use the CLI inside the Local package's Contents/Resources/studio folder. The bare source command defaults to the connected profile. Configure Openverse in the corresponding private profile if desired. Network-dependent providers get the data needed for their task. Keep credentials and game files out of source control. See [provider routing](providers.md). A visual review still requires an API key. An unavailable discussion route does not switch to another provider automatically.

## Browser preview

Run `npm run build:preview` after packaging either edition. The standalone file at `dist/preview/index.html` repackages the compiled Desktop Angular app, including the same Studio, model viewer, inspector, Copper drawer, Workshop’s Beacon, fonts and licenses. The static document supplies embedded resources and disables native IPC. The self-hosted edition has native tools without member IPC. The connected app has both. Capability checks control presentation. The native session and service authorizers retain access control. Its content policy allows embedded resources and local blobs. No account, cloud worker, upload endpoint or loopback connection is involved. Use trusted self-contained files of at most 64 MiB. Size alone does not bound GPU memory. Keep the preview on an isolated origin and test malformed and high-complexity inputs before public distribution.

Copper uses the [Prompt API](https://developer.chrome.com/docs/ai/prompt-api) only when a local model reports ready. The user can copy a prompt with a numeric model summary to a separate AI. No provider key is requested or stored in the page. A failed local prompt leaves a copy option. The static page blocks HTTP connections even when hosted and contains no AI relay, uploads, network tagger, external asset downloads or telemetry. The preview test stubs the model API and checks both success and failure.

The current handoff is explicit. Set `PD_DESKTOP_DOWNLOAD_URL` to an approved public HTTPS installer when building for distribution. With no URL, the dialog gives source build instructions. For private testing the sibling filename `Prop-Dragon-Local.zip` is supported for a separate Local developer archive. Keep the connected pilot private. Open Desktop and select the file again or register the Godot project. A future site can provide signed downloads and an optional one-time handoff of a user-approved asset. Never accept an arbitrary command, URL, local path or project script from a web page. Do not expose the desktop session or raw loopback API to browser origins.

A [Godot Web export](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html) could run a curated interactive scene in the browser using WebAssembly and WebGL 2. Use a small, pre-exported compatibility-renderer viewer and evaluate mobile memory, cold start and rendering differences first. It would not run the user's installed editor. Browser [folder selection](https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker) has uneven support and requires permission. Native folder monitoring and Blender rendering stay in Desktop. Test visual parity and GPU time before advertising savings.

## Connected pilot

[Web Studio](https://propdragon.aethercode.com/studio) adds [Copper Cloud](../infra/starter/README.md) to the standalone browser preview. Sign in with Google to make a prop, ask a question or choose email updates. See [Local and Cloud projects](cloud-folders.md) for shared private assets and read-only Drive imports. The previous storage pilot stays owner-only.

The connected Desktop membership, privacy and usage endpoints require both a verified user and [operator-enrolled installation](../infra/members/README.md). Installation credentials are separate from login and survive sign-out. Keep the private profile and its Keychain protected. A copied endpoint, public OAuth ID, app version or source build alone cannot supply the signing key. The member service, privacy service and usage service reject absent, stale, modified or replayed signed requests. The underlying Google and Cognito public login endpoints still exist. A login token alone grants no access to these application services.

Manual enrollment limits this pilot to approved installations. It is neither hardware attestation nor a guarantee of exact code provenance. A user with control of an enrolled host may be able to reuse its credentials or drive its main process. Before broad release, evaluate platform attestation, hardware-bound keys, signed release policies, revocation and narrow per-operation authorization. Keep hosted assets and compute closed where those checks cannot be demonstrated. Never place a desktop credential in the website.

The [usage ledger](usage.md) reports estimates independently from provider costs. Only verified, settled, operator-funded steps should ever enter the hosted ledger. Future paid dispatch must require a visible quote and explicit consent before switching from a personal or local route. Failure, missing hardware or unavailable personal credentials alone cannot authorize that switch. Consult [Community](community.md) for rights and data controls. Source availability and distribution licensing are separate decisions.
