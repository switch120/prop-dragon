# Background project monitoring

While you are signed in and Studio is running, Prop Dragon watches every registered project, including unpinned games and games you have never opened in the interface. Closing the window on macOS leaves Studio running. **Stop studio**, signing out or quitting stops monitoring. On the next start, the first successful scan compares each registered project with its last saved local catalog.

## What changes in the app

- **Models** refreshes categories, references, exact duplicate groups and local tags. **Checks** recalculates findings for the selected game. A changed file or changed evidence can reopen a reviewed finding.
- The **bell** shows the latest catalog update for each game alongside Copper replies and reviews. A batch summarizes assets added, updated and removed. Opening it selects a changed asset when available. A removal or unavailable folder opens Checks for that project.
- Initial indexing sets a baseline. Reopening an unchanged catalog preserves its activity and read status. Repeated saves can replace an earlier summary. Renaming a file can count as a removal and addition. The summary covers changes visible in the [asset catalog](library.md), including changes in references. It omits unrelated filesystem activity.
- If Prop Dragon loses access to a project, it flags the problem, retains the last good catalog and retries automatically. Reconnect the drive at its registered location or restore access to the project folder.

The monitor reads registered folders using the local scanner’s file, size and path limits. It never runs game scripts, reorganizes files on disk, uploads project data or starts a paid Copper job. Scanning and activity summaries use the local profile. Hiding the window does not create a separate login item or system service.

## Scheduling

On macOS the service listens for native folder changes, groups bursts over 750 ms and requests a fresh scan of the registered root. A change during an ongoing scan schedules one follow-up. The event filename never determines which file to open.

The service also schedules active and pinned projects every six seconds and rotates through all registrations every 30 seconds. This catches missed events, disconnected volumes and platforms without native recursive notifications. Two projects can scan at a time. Large catalogs, sleep and slow disks can delay results. The visible workspace polls for new revisions and activity every four seconds.
