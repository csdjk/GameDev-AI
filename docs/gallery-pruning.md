# Gallery removal workflow

`website/content/gallery-curation.json` controls reversible unlisting.
`website/content/gallery-removals.json` records permanent gallery retirement by
stable `collection:id`; the index generators consult this registry.

## Preview and apply

```sh
python tools/gallery_prune.py --report Temp/gallery-prune/plan.json
python tools/gallery_prune.py --apply --report Temp/gallery-prune/applied.json
```

The first command only writes its requested report. Apply snapshots every
changed/deleted file into `Temp/gallery-prune/<timestamp>/files` and records the
original SHA-256 hashes in `plan.json`. This preserves uncommitted and untracked
working-copy bytes. A file changed after planning aborts the operation before
mutation. Review reports contain exact paths, sizes, and retained dependencies.
A second run after cleanup should report zero writes/deletions.

The tool removes retired catalog rows and their card media, exported scenes,
compiled shader programs, reference frames, and unshared GPU resources. Mesh,
skin, animation, particle and texture references from retained scene manifests
are retained. Resources explicitly referenced by runtime code are retained too.
It does not delete the upstream Unity repositories or shared Skill packages.
URP explanations and specimen layouts are pruned by surviving kernel/variant,
including layout aliases. Exclusive face-shadow media and its loader are removed
only after its last example and all other code references are gone. Shared URP
rendering kernels remain. The cover revision tracks only the Unity cover pack;
URP and Skill cover URLs have no revision field.

## Shared preview inputs

A retired card can still supply another effect's material parameters or authored
scene inputs. These records move to `unity-index.json.dependencies.scenes` and
`dependencies.programs`. They are excluded from gallery lists and routes.
The preview's source-scene and material-parameter maps include them; related-card
links use only the surviving public catalog.

Skill packages merged into surviving Unity/URP examples remain downloadable.
Their old standalone pages redirect to the surviving representative. Retired
packages without a representative return to the gallery. Removing an unused
Skill's implementation directory requires a separate import/dependency check.

## Export and validation

Generate the curated source inventories before preparing shader/scene exports.
`unity-index.py`, `urp/index.py`, the shader preparer and the public scene
archive preparer respect the retirement registry. The URP source table remains
the full upstream classification ledger; it is not the published inventory.
The shader export CLI automatically applies curation only to this repository's
bundled shader output. A custom `--out` remains independent; pass
`--gallery-root <project-root>` to explicitly curate a staging output.

```sh
python tests/integrations/gallery-prune.test.py
node tools/check-unity.mjs
node tools/check-effect-gallery.mjs
python tools/unity-assets/verify_archive.py website/public/unity-assets
npm run build
```

The isolated cleanup tests cover shared dependencies, resource channels, path
boundaries, original-byte backups, concurrent edits and idempotence. Browser
checks must also cover retained examples whose inputs were retired as cards,
and the old URLs and download links.
