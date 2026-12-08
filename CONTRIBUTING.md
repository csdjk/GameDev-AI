# Contributing to GameDev-AI

[中文](CONTRIBUTING.zh-CN.md) · [Submit a case](https://csdjk.github.io/GameDev-AI/contribute/?lang=en) · [Community library](https://csdjk.github.io/GameDev-AI/community/?lang=en)

Share shaders, VFX, game development tools, engine plugins and production workflows. Projects for Unity, Unreal, Godot, Cocos, the web and engine-independent pipelines are welcome. You can start with one language.

## Recommend a project

Use the [case suggestion form](https://github.com/csdjk/GameDev-AI/issues/new?template=submit-case.yml). Describe the problem it solves, the engine and version, the original author and the source. Drop screenshots or a recording into the description. Credit the author and include the original license when suggesting someone else's work. Contributors and maintainers can discuss the suggestion in the issue and prepare a PR to add it.

## Submit a case for inclusion

1. [Search the library](https://csdjk.github.io/GameDev-AI/community/?lang=en). Open an existing entry and choose **Edit this case** if you want to update it.
2. Fill out the [submission page](https://csdjk.github.io/GameDev-AI/contribute/?lang=en) to generate `case.json`, or follow a [working manifest](community/cases). Describe the purpose, installation or usage, engines, author, license and source. Title, summary and usage accept a plain string or a bilingual object such as `{"en":"…","zh":"…"}`.
3. In a branch of your fork, create `community/cases/<slug>/case.json`. Use a short lowercase folder name with letters, digits and single hyphens, such as `my-water-tool`. The submission page links to GitHub's file editor so you can paste the generated content.
4. Set `source` to the project's HTTPS source URL. For bundled source, use `"."` and add the files, usage notes and applicable notices in the same case folder using Git or **Add file → Upload files**. An optional `cover` is the filename of an adjacent PNG, JPEG or WebP up to 5 MiB. An optional `demo` links to a working example or recording. For desktop plugins, a short recording and a verifiable usage example work well.
5. Open a pull request from your branch to `csdjk/GameDev-AI:main`. Describe how a reviewer can try the case. Add `Closes #123` when it resolves an existing suggestion. Finish by selecting **Create pull request** on GitHub.

Retain upstream author credits and license notices. When third-party art, fonts or models cannot be redistributed, link to their original source and include an example that can be shared publicly.

## Preview and review

Run these commands with Node.js 24 from the repository root.

```sh
node tools/check-community.mjs
npm ci
npm run dev
```

Open `/GameDev-AI/community/?case=<slug>&lang=en` on the dev server. Check the card, artwork, credit, links and usage instructions. For cases with a native interactive preview, the [effect gallery](https://csdjk.github.io/GameDev-AI/) demonstrates the shared Three.js stage, first-frame covers and live material controls. You can include a renderer integration in the same PR.

Maintainers can open **Checks** on the PR, inspect the changed entries in the Actions run summary and download the offline review preview. Try the documented steps, check source and demo links, verify credits and license information, and search for duplicates. Reviews and revisions happen on the PR. Merging into `main` triggers GitHub Pages. Each published case links back to the editable manifest.
