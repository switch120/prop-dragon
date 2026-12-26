# From approved art to a Godot prop

A creator likes the sketch but the model loses the silhouette. Keep the sketch and the Copper mesh together. Offer another interpretation from Meshy, let the creator choose, then check the chosen GLB in Godot. Success means the creator kept a usable prop, even if they chose the original.

This is an independent integration proposal. No commercial agreement, endorsement, promotional credits or free downloads are assumed.

## When to offer Meshy

For a pickup seen from across a room, first test the silhouette, materials and scale in the actual camera. For the same prop held close to the camera, inspect where the silhouette or surface breaks down. If the creator already likes the shape, preserve it and try an edit. If a new interpretation would help, offer a separately priced Meshy build from approved art. Never route an ordinary edit to a paid rebuild automatically.

Keep game context inside Copper. Show the exact outgoing reference and the provider's terms before upload. Preserve the existing model and its uses. On return, inspect the source at full detail and make a separate runtime copy. Check scale, pivot, sockets, collisions, materials and performance in the intended scene before offering to apply a change. Flag anything that needs to be rebound. These checks describe the proposed workflow.

## Workflow references

| Observation | Prop Dragon decision |
| --- | --- |
| [Image to 3D](https://help.meshy.ai/en/articles/9996860-how-to-use-meshy-image-to-3d) recommends a clear subject, supports multiple views on selected models and offers another attempt for small defects. | Start with one approved image. Ask about missing angles when the back or side is wrong. Preserve each version. Never promise the web app's retry terms through the plugin. |
| [Remote MCP](https://docs.meshy.ai/en/api/remote-mcp) uses browser sign-in, the creator's balance, persistent tasks and separate download allowances. It supports generation, retexturing and remeshing as different operations. | Show the approved source, current account, quote and download availability before confirmation. Recover an uncertain task with its original request ID. Distinguish a fresh generation from changing the existing mesh. |
| [Meshy integrations](https://www.meshy.ai/integrations) already include game development tools. | Focus the demo on choosing between versions, preserving edits, checking scale and triangle count, and testing the prop in a playable Godot foundation. |
| [Meshy MCP access](https://www.meshy.ai/mcp) permits Free sign-in but remote downloads can require a paid plan or extras. [Creator partnerships](https://www.meshy.ai/creator-partnership-program) cover creator content. | Ask for a product trial that covers both generation and GLB delivery. Treat sponsored content as a separate discussion. |

## Available in this source

In a connected project, open **Concepts**. Approve a concept, build with Copper and compare the model with the art. **Build with Meshy** is available at approval and again beside the result. Both paths use the same approved JPEG and saved job. Opening the gallery starts no Meshy request. Explicit confirmation sends the image and starts a separate textured model. The plugin does not edit the Copper geometry or transfer the project, conversation, rig or sounds. Import is a separate action. Save a local copy, especially in a browser.

Local and offline preview can inspect an independently downloaded GLB. They need no Prop Dragon sign-in or hidden service connection. See [plugin configuration and test limits](../infra/starter/README.md#meshy-3d-plugin).

The [current request](../infra/starter/meshy.cjs) targets 30,000 triangles with T3 Preview and N1. Verify supported geometry and texture options, price and delivery before describing a higher-detail mode. A denser mesh cannot fix every material or shading problem.
