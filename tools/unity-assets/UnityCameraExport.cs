using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using Newtonsoft.Json;

public static partial class UnitySceneExport
{
    static float[] Mat4(Matrix4x4 m)
    {
        var v = new float[16];
        for (int i = 0; i < 16; i++)
            v[i] = m[i];
        return v;
    }

    public static void CameraAudit()
    {
        var table = new Dictionary<string, object>();
        foreach (var path in AssetDatabase.GetAllAssetPaths().Where(p => p.StartsWith("Assets/") && p.EndsWith(".unity")).OrderBy(p => p))
        {
            var sc = EditorSceneManager.OpenScene(path, OpenSceneMode.Single);
            var cameras = new List<object>();
            int next = 0;
            Action<Transform, string> visit = null;
            visit = (t, prefix) =>
            {
                int index = next++;
                string name = prefix + t.name;
                var camera = t.GetComponent<Camera>();
                if (camera)
                    cameras.Add(new { node = index, path = name, depthTextureMode = camera.depthTextureMode.ToString(), hdr = camera.allowHDR, msaa = camera.allowMSAA, projectionMatrix = Mat4(camera.projectionMatrix), worldToCameraMatrix = Mat4(camera.worldToCameraMatrix) });
                foreach (Transform child in t)
                    visit(child, name + "/");
            };
            foreach (var root in sc.GetRootGameObjects())
                visit(root.transform, "");
            table[AssetDatabase.AssetPathToGUID(path)] = cameras;
        }

        File.WriteAllText(Path.Combine(Environment.GetEnvironmentVariable("UNITY_CASE_EXPORT"), "camera-state.json"), JsonConvert.SerializeObject(table));
    }
}
