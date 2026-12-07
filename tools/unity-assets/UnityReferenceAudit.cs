using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

public static partial class UnitySceneExport {
    // Run only in a disposable Unity project from which reviewed asset files and .meta files have been removed.
    public static void AuditFilteredReferences() {
        output=Environment.GetEnvironmentVariable("UNITY_CASE_EXPORT");
        Directory.CreateDirectory(Path.Combine(output,"references"));
        var expectedMissing=File.ReadAllLines(Path.Combine(output,"removed-guids.txt"));
        foreach (string id in expectedMissing) {
            var path=AssetDatabase.GUIDToAssetPath(id);
            if(!string.IsNullOrEmpty(path)&&AssetDatabase.LoadMainAssetAtPath(path))
                throw new InvalidOperationException("The filtered project still resolves "+path);
        }
        foreach(var path in File.ReadAllLines(Path.Combine(output,"audit-scenes.txt"))) {
            var scene=EditorSceneManager.OpenScene(path,OpenSceneMode.Single);
            var transforms=scene.GetRootGameObjects().SelectMany(go=>go.GetComponentsInChildren<Transform>(true)).ToArray();
            var cameras=transforms.Select(t=>t.GetComponent<Camera>()).Where(c=>c&&c.isActiveAndEnabled&&!c.targetTexture);
            var cam=cameras.OrderByDescending(c=>c.CompareTag("MainCamera")).ThenBy(c=>c.depth).FirstOrDefault();
            if(!cam)continue;
            var rs=transforms.Select(t=>t.GetComponent<Renderer>()).Where(r=>r).ToList();
            string id=AssetDatabase.AssetPathToGUID(path);
            Reference(id,cam,cam.name,rs,false);
            Debug.Log("FILTERED_REFERENCE "+id);
        }
    }
}
