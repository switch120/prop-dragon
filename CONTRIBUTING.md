# Help improve Prop Dragon

What were you trying to make when you got stuck? A specific example like “I couldn’t tell which footstep belonged to this animation” helps us design a better workflow.

- [Suggest a workflow](https://github.com/switch120/prop-dragon/issues/new?template=workflow.yml) or [report a bug](https://github.com/switch120/prop-dragon/issues/new?template=bug.yml). Search [open issues](https://github.com/switch120/prop-dragon/issues) first.
- Use a small example you can share. Remove private game files, faces, email addresses, local paths, tokens, keys and sign-in URLs. Report security concerns [privately](SECURITY.md).
- For documentation fixes, include the step you followed and what you saw. Screenshots are optional.

## Propose a change

1. Start a focused branch from main. Discuss large workflow or data format changes in an issue first.
2. Keep the original game folder read-only. Use copies or disposable fixtures. Explain changes to file access, network requests, new dependencies or provider costs.
3. Follow the [test guide](docs/testing.md). Include a regression test when fixing a bug. Keep live credentials out of tests.
4. Open a pull request with the problem, the change and what you verified. Identify the operating system and app version for UI changes. Mention anything you could not check.

Review the [source preview terms](README.md#data-boundaries-and-rollout) before contributing. Share only material you have permission to make public.
