# Prop Dragon

A local desktop studio for Godot projects. The game folders stay read-only while you work on copies. Switch projects, search by name or source path, orbit a GLB, play its embedded animation clips and audition sounds. Inspect where a file or procedural builder is referenced before changing it in the original tools.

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
