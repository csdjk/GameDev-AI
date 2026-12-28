# Contributing to GameDev-AI

[中文](CONTRIBUTING.zh-CN.md) · [Submit a case](https://csdjk.github.io/GameDev-AI/contribute/?lang=en) · [Effect gallery](https://csdjk.github.io/GameDev-AI/?lang=en#catalog)

Share game materials, shaders, visual effects, tools, engine plugins and workflows. English or Chinese is welcome.

## Submit a project link

1. Open the [submission page](https://csdjk.github.io/GameDev-AI/contribute/?lang=en) and paste the project’s HTTPS source link. A GitHub repository fills in the case name. Edit it if a different title would help readers.
2. Describe what a developer can see or do in one sentence. For example, “Inspect all four texture channels side by side in Unity to spot mask-packing errors.”
3. Review the generated `case.json` on GitHub and click **Commit changes…**. If you have write access, choose a new branch to send the case for review. External contributors can follow GitHub’s prompt to commit to a branch in their fork. Select **Create pull request** to submit it. Once maintainers approve and merge your PR, the case appears in the effect gallery on the next deployment. If the editor is empty, paste the manifest copied from the form.

Expand the options to add engines, category, usage, a cover or other details. You can submit an external link without entering a license. The linked project keeps its author’s terms.

## Upload files, add artwork or improve a case

- **Bundle source in the PR.** Choose the file upload option and enter the author. A manifest with `"source": "."` points to files submitted with the case. Switch to the branch containing the manifest, open the case directory and use **Add file → Upload files** to add source or usage documentation beside `case.json`. The review checks that the files are present.
- **Licensing.** Original code that you have the right to contribute defaults to the [repository’s MIT license](LICENSE). You can leave the license field blank. Identify files covered by separate terms, and keep their original licenses and attribution with them, including third-party models, textures and shaders.
- **Add a demo or cover.** Supply a demo or recording URL, or choose a PNG, JPEG or WebP cover up to 5 MiB. Commit the selected cover under the same filename next to the manifest.
- **Edit or suggest.** Search the [effect gallery](https://csdjk.github.io/GameDev-AI/?lang=en#catalog) by title or author. Open the published case and select **Edit this case on GitHub**. To suggest a project for discussion, use the [issue form](https://github.com/csdjk/GameDev-AI/issues/new?template=submit-case.yml), put the name or purpose in the title and add a link or attachment.

## Edit by hand and review

Create `community/cases/<slug>/case.json` on a branch in your fork. A linked case needs only `title`, `summary` and `source`. Use lowercase letters, digits and single hyphens between words for the directory name. For bilingual entries, use an object with `en` and `zh` fields for each translated value in `title`, `summary` or `usage`. Native Three.js previews can be contributed to the [effect gallery](https://csdjk.github.io/GameDev-AI/?lang=en#catalog) in the same PR.

Run `node tools/check-community.mjs` with Node.js 24 from the repository root. To preview the site, run `npm ci` and `npm run dev`, then open `/GameDev-AI/community/?case=<slug>&lang=en`.

Maintainers can open **Checks** in the PR to inspect the validation results, change summary and downloadable offline preview. Verify the project, credit, license and whether the case is already listed before merging.
