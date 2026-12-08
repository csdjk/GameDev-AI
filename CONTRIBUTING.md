# Contributing to GameDev-AI

[中文](CONTRIBUTING.zh-CN.md) · [Submit a case](https://csdjk.github.io/GameDev-AI/contribute/?lang=en) · [Community library](https://csdjk.github.io/GameDev-AI/community/?lang=en)

Share game materials, shaders, visual effects, tools, engine plugins and workflows. English or Chinese is welcome.

## Submit a project link

1. Open the [submission page](https://csdjk.github.io/GameDev-AI/contribute/?lang=en) and paste the project’s HTTPS source link. A GitHub repository fills in the case name. Edit it if a different title would help readers.
2. Describe what a developer can see or do in one sentence. For example, “Inspect all four texture channels side by side in Unity to spot mask-packing errors.”
3. Continue to GitHub, review the generated file, commit it to a branch in your fork and select **Create pull request**. If the file editor is empty, paste the manifest copied from the form. Follow the review in the PR. Merging publishes the entry to the site.

Expand the options to add engines, category, tags, usage, a demo, a cover or a custom directory name. For links to external projects, credit the original author and include the upstream license when known.

## Upload files, add artwork or improve a case

- **Bundle source in the PR.** Switch the source location on the form and enter the author and license. In your branch, add your source or usage documentation beside `case.json` using Git or **Add file → Upload files**. Preserve attribution and notices for included third-party files.
- **Add a demo or cover.** Supply a demo or recording URL, or choose a PNG, JPEG or WebP cover up to 5 MiB. Commit the selected cover under the same filename next to the manifest.
- **Edit or suggest.** Open an entry in the [community library](https://csdjk.github.io/GameDev-AI/community/?lang=en) and select **Edit this case**. To suggest a project for discussion, use the [issue form](https://github.com/csdjk/GameDev-AI/issues/new?template=submit-case.yml), put the name or purpose in the title and add a link or attachment.

## Edit by hand and review

Create `community/cases/<slug>/case.json` on a branch in your fork. A linked case needs only `title`, `summary` and `source`. Use lowercase letters, digits and single hyphens between words for the directory name. See the [existing cases](community/cases) for full and bilingual manifests. Native Three.js previews can be contributed to the [effect gallery](https://csdjk.github.io/GameDev-AI/) in the same PR.

Run `node tools/check-community.mjs` with Node.js 24 from the repository root. To preview the site, run `npm ci` and `npm run dev`, then open `/GameDev-AI/community/?case=<slug>&lang=en`.

Maintainers can open **Checks** in the PR to inspect the validation results, change summary and downloadable offline preview. Verify the project, credit, license and whether the case is already listed before merging.
