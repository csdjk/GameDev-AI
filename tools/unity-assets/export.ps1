[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$Source,
  [string]$UnityEditor,
  [string]$Archive,
  [string]$Public,
  [string]$Stage,
  [switch]$ReuseArchive,
  [switch]$CopyImportCache
)
$ErrorActionPreference = 'Stop'
$repository = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$sourceRoot = (Resolve-Path $Source).Path
if (!$Archive) { $Archive = Join-Path $repository 'Temp/unity-assets' }
if (!$Public) { $Public = Join-Path $repository 'website/public/unity-assets' }
if (!$Stage) { $Stage = Join-Path $repository 'Temp/unity-archive-editor' }
$archiveRoot = [IO.Path]::GetFullPath($Archive)
$publicRoot = [IO.Path]::GetFullPath($Public)
$stageRoot = [IO.Path]::GetFullPath($Stage)
foreach ($dest in $archiveRoot, $publicRoot, $stageRoot) {
  if ($dest -eq $sourceRoot -or $dest.StartsWith($sourceRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw "Use output directories outside the original Unity project"
  }
}
if ($archiveRoot -eq $publicRoot) { throw "Public and complete archives must have separate destinations" }

if (!$ReuseArchive) {
  $versionLine = Get-Content (Join-Path $sourceRoot 'ProjectSettings/ProjectVersion.txt') | Select-String '^m_EditorVersion: '
  $version = $versionLine.Line.Substring(17)
  if (!$UnityEditor) {
    $editors = Get-Content (Join-Path $env:APPDATA 'UnityHub/editors-v2.json') -Raw | ConvertFrom-Json
    $entry = $editors.data | Where-Object version -eq $version | Select-Object -First 1
    if ($entry) { $UnityEditor = $entry.location[0] }
  }
  if (!$UnityEditor -or !(Test-Path $UnityEditor -PathType Leaf)) { throw "Supply the Unity $version editor executable with -UnityEditor" }
  $marker = Join-Path $stageRoot '.scene-archive-stage'
  if ((Test-Path $stageRoot) -and !(Test-Path $marker)) { throw "Stage exists and belongs to another task. Choose an empty -Stage directory" }
  New-Item -ItemType Directory -Force $stageRoot,$archiveRoot | Out-Null
  Set-Content -LiteralPath $marker -Value $sourceRoot
  $folders = @('Assets','Packages','ProjectSettings')
  if ($CopyImportCache -and (Test-Path (Join-Path $sourceRoot 'Library'))) { $folders += 'Library' }
  foreach ($folder in $folders) {
    & robocopy (Join-Path $sourceRoot $folder) (Join-Path $stageRoot $folder) /E /MT:12 /R:1 /W:1 /XD .git /NFL /NDL /NP /NJH /NJS | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Could not copy $folder (robocopy exit $LASTEXITCODE)" }
  }
  # This revision's optional inspector toolbar references missing Editor-only classes.
  # A new stage is a private copy; its project assets and scene-runtime scripts stay intact.
  $optionalTools = Join-Path $stageRoot 'Assets/LcL-Tools-Unity/Editor/Other'
  if (Test-Path $optionalTools) {
    $disabled = Join-Path $stageRoot 'ArchiveDisabledEditorTools'
    New-Item -ItemType Directory -Force $disabled | Out-Null
    & robocopy $optionalTools $disabled /E /MOVE /R:1 /W:1 /NFL /NDL /NP /NJH /NJS | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Could not isolate the optional toolbar" }
    if (Test-Path "$optionalTools.meta") { Move-Item -Force "$optionalTools.meta" (Join-Path $disabled 'folder.meta') }
  }
  $editorDir=Join-Path $stageRoot 'Assets/Editor/SceneArchive'
  New-Item -ItemType Directory -Force $editorDir | Out-Null
  Copy-Item "$PSScriptRoot/*.cs","$PSScriptRoot/*.shader" -Destination $editorDir
  $previous = $env:UNITY_CASE_EXPORT
  $log = Join-Path $stageRoot 'archive-export.log'
  try {
    $env:UNITY_CASE_EXPORT = $archiveRoot
    & $UnityEditor -batchmode -force-d3d11 -projectPath $stageRoot -executeMethod UnitySceneExport.Run -quit -logFile $log | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Unity export failed. Review $log" }
  }
  finally { $env:UNITY_CASE_EXPORT = $previous }
}
$report = Get-Content -Raw -Encoding utf8 (Join-Path $archiveRoot 'export-report.json') | ConvertFrom-Json
$expected = @(Get-ChildItem (Join-Path $sourceRoot 'Assets') -Recurse -File -Filter '*.unity').Count
if ($report.failed.Count -or $report.scenes.Count -ne $expected) { throw "Complete the source export before preparing an archive ($($report.scenes.Count)/$expected scenes)" }
$revision = (git -C $sourceRoot rev-parse HEAD)
if ($LASTEXITCODE -ne 0) { throw 'Could not identify the source Git revision' }
& python "$PSScriptRoot/prepare_archive.py" $archiveRoot $publicRoot --source $sourceRoot --revision $revision
if ($LASTEXITCODE -ne 0) { throw 'Cannot prepare archive. Check the Python output and Pillow installation' }
