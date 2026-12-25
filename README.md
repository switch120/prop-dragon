# Prop Dragon Game Studio

[![Desktop checks](https://github.com/switch120/prop-dragon/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/switch120/prop-dragon/actions/workflows/verify.yml)
[Website](https://propdragon.aethercode.com/) · [Open Web Studio](https://propdragon.aethercode.com/studio) · [Feature guide](https://propdragon.aethercode.com/#guide) · [Contribute](CONTRIBUTING.md)

![Copper overlooking the valley at sunset](docs/images/copper.webp)

**Free tools for aspiring game developers working in Godot.** Find an asset, try a change on a copy, and see how it behaves before bringing it into your game.

> I started building these tools while making Gumleaf Grove for my daughter. Writing code was familiar territory. Getting a koala to move, choosing a footstep and tracking all the credits took me into three different fields. I wanted the next person to spend more of their evening making the game.
>
> — Scott · [How Prop Dragon started](https://propdragon.aethercode.com/#github)

## Make your first prop

1. Open [Web Studio](https://propdragon.aethercode.com/studio) and sign in with Google for a free Community account.
2. Choose **Lantern** in Copper Cloud. Try “A tall copper lantern with dark teal trim and warm amber light”.
3. Select **Create model**, orbit the result and choose **Save local copy**. Drag the GLB into a Godot project.

The web pilot makes simple static props. A completed model uses 4 Agent and 5 Render credits. Community includes 60 Agent and 50 Render each month, subject to shared pilot limits. You can also [browse the tools](https://propdragon.aethercode.com/#features) without signing in.

## Explore the Desktop source

This repository is a public source preview of the connected Desktop app. The hosted service and its deployment are separate. Building this version requires your own identity configuration. Optional providers can charge for use. See [data boundaries and licensing](#data-boundaries-and-rollout).

| I want to… | Start here |
| --- | --- |
| Find where a file is used in a game | [Asset library](docs/library.md) |
| Turn a video reference into bone motion | [Perform](docs/perform.md) |
| Record a footstep and trim a take | [Sound Studio](docs/sound-studio.md) |
| Compare model edits before exporting | [Copper](docs/copper.md) |
| Check whether an optimization helped | [Godot benchmarks](docs/desktop-godot.md) |

**Help shape the tools.** [Report a bug](https://github.com/switch120/prop-dragon/issues/new?template=bug.yml), [suggest a workflow](https://github.com/switch120/prop-dragon/issues/new?template=workflow.yml) or [review changes](https://github.com/switch120/prop-dragon/pulls). We welcome feedback from first-time game developers.

## Start Prop Dragon Desktop

On an Apple silicon Mac with Blender 5.2 and Godot 4.7 in Applications, [build the Electron app](docs/desktop.md). The bundle includes the studio, API, PostgreSQL 18 and the Workshop visual examples. Source builds require [identity configuration](infra/identity/README.md). Launch **Prop Dragon** and sign in with Google. Leave **Stay signed in on this Mac** checked to reopen Studio after an online membership check without repeating the browser flow. An active membership is required, including for Workshop. No separate AI provider account is needed for the sample projects.

Use the account menu at the bottom left or press **⌘,** to open App settings. **Account** shows your membership and lets you edit your display name, studio name, review notifications, saved sign-in and email preferences. Global admins can open **Members** to manage plans and access. Choose **Performance** to run the native benchmarks or export results. Use **Checks** for findings about assets in the current project.

Choose **Add project** to register a local Godot folder. Desktop refreshes active projects and pinned games. Use **App settings → General → Stop studio** before changing registrations from the command line. Run these commands from the source directory or the installed app’s [studio folder](docs/desktop.md). Substitute the ID from the first command.

```sh
./gam list
./gam pin PROJECT_ID
./gam unpin PROJECT_ID
./gam forget PROJECT_ID
```

Forgetting a folder leaves game files intact. See the [full optimization and LOD measurements](docs/native-optimization.md) for the migration results. The [Blender](docs/desktop-blender.md) and [Godot](docs/desktop-godot.md) benchmarks use disposable samples.

## Try the studio tools

- **[Assets and Checks](docs/library.md)** provide searchable tags, map flight and project checks. Automatic cloud labeling is off. Existing labels and local tags remain available.
- **Copper** in the left toolbar opens the ongoing conversation for this project. Type a direct request such as “Optimize Breaker”. When the send button reads **Optimize Breaker**, Enter starts a metered review, a Godot benchmark and an LOD recommendation. Use **Ask only** for advice without a model job. For custom instructions choose the file and use **Start edit** or **Start optimization**. The project thread links to the model and its review. Chat shares recent messages and a limited catalog selection with the configured discussion provider.
- In the inspector, **Copper** opens model topics. **Expand** gives the conversation the whole workspace. **Show model** restores the preview. **Blender review** holds the candidates. Click any render for native pixels, fit or 2×. **Compare** opens the split view for a reduction. The bell lists the latest 80 conversations and review runs across registered projects. Read markers are local to this browser.
- **Ask Copper** starts a discussion for this asset. Choose **Optimize** in the dropdown to discuss performance or compare three lower-poly versions of a static mesh. Copper offers a [Godot LOD benchmark](docs/lod.md) for a complete passing set. Use **Edit in Blender** to add a part, reshape a mesh, bind a new attachment to a joint or adjust a finish, scale or clip speed. [Copper](docs/copper.md) renders and reviews up to three drafts and offers passing candidates for export approval. For this optional feature, [set up and rotate a dedicated OpenAI key](docs/key-rotation.md).
- **[Provider routing](docs/providers.md)** configures reasoning by task, an optional isolated Codex worker and three independent review roles.
- **[Metrics](docs/metrics.md)** tracks Copper usage, estimated costs and forecasts across the installation or for one project. Expand a task to see each step. The default allowance is $100 per UTC month across projects.
- **Sound Studio → Add sound** records, imports or synthesizes takes. Trim, split and compare them, then save a WAV.
- **Animation or Rigging → [Perform](docs/perform.md)** compares a video take with the selected model. Mark two or more poses for a bone to export an animated GLB. Recordings stay in the browser. Download your work before leaving.

## Data boundaries and rollout

Use trusted local projects. Desktop uses the current Mac account to scan files. The studio binds to loopback and accepts a private session credential from Electron. The native profile stores project paths, drafts, provider configuration and the local PostgreSQL database. Quit before backing up the entire profile. Keep both copies private.

You control export approval. A separate [local LOD installer](docs/lod.md#applying-a-measured-integration) can apply an explicitly staged, reviewed package. Export approval alone never writes to a project. Openverse search is optional and manual. Legacy history import, per-use approvals and general-purpose installation are future work. This public source preview does not grant a separate open-source license. Third-party components retain their own licenses.

See the [Fresh Project direction](docs/fresh-projects.md), [test guide](docs/testing.md), [workflow acceptance checklist](docs/parity.md) and [private snapshot procedure](docs/snapshots.md).
