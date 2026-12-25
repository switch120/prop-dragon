# When a generated asset can be reused

The [wildlife pilot and explicit member listings](community.md) have separate permissions. This proposal covers future automatic reuse only.

**Proposed US pilot policy for counsel review.** Standard hosted generation defaults to unlisted member reuse once the member accepts a standing contributor agreement. Offer a private route at the same decision point. Until a member chooses, keep everything private. Keep **List in Community** off until the member publishes a specific version.

This policy covers future automatic cross-member delivery of hosted generations. The [member pilot](community.md) handles explicit contributions separately. The current Copper generator keeps results in the member's own workspace. Successful new images, sculptures and quick designs receive a private `pd-render/1` source receipt in the same write as the result. It fingerprints the decoded JPEG or the serialized editable design. Project, job, creation time and parent versions remain on the existing records. Reviews and failed jobs do not receive render receipts. No new copy, consent, contributor grant or listing is created.

**Source and export are different versions.** My renders checks the source fingerprint where available. Older results can be opened privately with an in-memory hash. No backfill runs. A GLB is produced on the device. Its exact bytes have a separate digest in a review ZIP or foundation export. A local contribution ZIP records the source hash and the need for review. Never submit a source receipt as a reuse decision. Copper meshes derive from images and briefs can contain project context. The current pipeline supplies no evidence of a cleared independent hosted original.

Today’s [Community drafts and local ZIPs](community.md) do not grant reuse rights. The desktop’s expression of interest, export approval, sign-in and marketing choices cannot stand in for a grant. Existing work stays private. The [FTC warns against quietly expanding past data permissions](https://www.ftc.gov/policy/advocacy-research/tech-at-ftc/2024/02/ai-other-companies-quietly-changing-your-terms-service-could-be-unfair-or-deceptive).

## What the member sees

Proposed first-use copy, with the full contributor agreement and recipient license available before any charge or generation.

> **Who can use this result?**
>
> **Private** — Prop Dragon and the named provider process this request for you. We won’t give other members the result.
>
> **Allow member reuse** — Prop Dragon may keep a reviewed copy and offer the same editable files to other members. They can modify them and use them in commercial games. Your prompt, account and project details stay out of the download. No public listing or byline is created.
>
> You can stop future downloads. People who already received a copy may keep using it under the license they accepted.

Offer equally prominent **Generate privately** and **Accept default reuse and generate**. [Creator and higher plans](usage.md) include private hosted jobs. On Community, explain the upgrade before any submission and keep a local alternative available. A privacy veto or downgrade must block an incompatible hosted job. Explain right above the second button that this applies to this job and future eligible jobs until the member changes the setting. For later jobs, show the selected mode, provider, retention period and price beside Generate, with a one-click switch to Private. A private project or order always wins. If a relevant agreement changes, require a fresh choice for new work. Explain that private processing cannot guarantee a unique result.

**Available now in App settings → Account.** The member can turn on **Always keep generated assets private**. Each change saves a new revision. Turning it off only allows a future invitation to accept terms. It cannot grant permission, reinstate a prior agreement or release any past generation. The app has no agreement acceptance or file transfer endpoint today.

When a member wants a public credit, show the final files, preview, license and chosen byline. Ask separately to **List this version in Community**. Explain the audience and allow a pseudonym where permitted. Removing a listing and stopping member reuse are distinct controls. **Stop all sharing** should do both.

## Which files qualify

| Origin | Decision |
| --- | --- |
| Prop Dragon generates a generic object from a new text brief on a cleared hosted plan | Eligible after the grant, review and checks below. Offer the approved version unlisted by default. |
| The brief includes confidential design details, copied material, identifiable people, recognizable brands or client work | Keep private and review whether the request can be fulfilled at all. Plain text can carry protected expression. |
| A member brings a GLB, sketch, voice, video, recording, game cue or purchased pack | Private. Any future contribution follows the separate component-by-component rights review. |
| [Copper](copper.md) edits or optimizes a member model, [Perform](perform.md) fits movement to it, or Studio derives a rig from a picture | Mixed origin. Keep the derivative private even after removing the source media. A preexisting approved component may still circulate independently under its own grant. |
| Local sound synthesis, starter variations, local providers, personal subscriptions or user-supplied keys | Outside the hosted default. A first-party template’s clearance covers only its approved version. |
| [Openverse results](sound-studio.md#optional-openverse-discovery) | Discovery only. Independently check the [index terms](https://docs.openverse.org/terms_of_service), original license and host permissions. The [Freesound portal terms](https://freesound.org/help/tos_web/) require written agreement for commercial portal use. [CC0](https://creativecommons.org/publicdomain/zero/1.0/) leaves other rights such as privacy and trademarks in place. |

## Before a file can reach another member

1. Record the authenticated member, job, choice, exact terms and disclosure versions, acceptance time and job request time. A remembered preference can inform the next order only while its grant remains active. Capture the effective choice for each job, including overrides.
2. Build the [eligibility decision](../infra/community/reuse.cjs) from trusted server records. Exclude project context, prior chats, retrieval, attached files and undisclosed references from this generation path. Require a cleared provider product, plan and agreement version. If any evidence is missing, keep the result private.
3. Review the subject and every dependency. Remove private metadata, paths, prompts and embedded references. Bind approval to the job and the digest of the exact sanitized files. Editing or repackaging requires a new decision. A matching digest across projects never transfers permission.
4. Require a live grant and authorized access at delivery. Show **Existing library asset** before charging for a reused result. Record the recipient, asset version, license and delivery time. On withdrawal, block new grants, remove listings, expire or invalidate outstanding links, and preserve required audit evidence. Explain any link expiry window before consent.

## Legal launch checks

US copyright owners generally control copying, adaptation and distribution under [17 USC §106](https://www.copyright.gov/title17/92chap1.html#106). Possession of a file alone does not establish those rights under [§§201–202](https://www.copyright.gov/title17/92chap2.html). The [US Copyright Office](https://www.copyright.gov/newsnet/2025/1060.html) distinguishes prompting from protectable human expression. Avoid promises of exclusive ownership or copyright in every result.

Check the actual provider agreement for each route. For example, the [OpenAI Services Agreement §4](https://openai.com/policies/services-agreement/) addresses output rights between OpenAI and its customer, input permissions and potentially similar outputs. [Product-specific terms](https://openai.com/policies/service-terms/) can add restrictions. Confirm which entity is the customer and what rights pass to members. The current [Copper provider routes](providers.md) do not establish clearance to redistribute raw assets.

Before launch, have counsel approve the contributor grant and downstream license together. Cover hosting, previews, delivery of editable files, modification, paid game distribution, standalone resale, attribution, compensation, withdrawal, surviving uses and takedowns. Address minors, likeness and voice releases, client authority, privacy, retention and provider processing separately. Exclude model training from this grant. Test withdrawal during a running job, an expired grant, an edited dependency, a private override and a provider terms change before permitting delivery.
