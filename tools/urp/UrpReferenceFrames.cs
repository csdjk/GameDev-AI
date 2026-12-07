using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

public static class UrpReferenceFrames
{
    [Serializable] private class Item { public string id, kind, sourcePath; }
    [Serializable] private class Inventory { public Item[] items; }
    [Serializable] private class Curation { public string[] hidden; }

    public static void Run()
    {
        var gallery = Environment.GetEnvironmentVariable("GAMEDEV_AI_ROOT");
        var output = Environment.GetEnvironmentVariable("UNITY_URP_REFERENCE_OUT");
        if (string.IsNullOrWhiteSpace(gallery) || string.IsNullOrWhiteSpace(output))
            throw new ArgumentException("Set GAMEDEV_AI_ROOT and UNITY_URP_REFERENCE_OUT before capture.");
        var inventory = Read<Inventory>(Path.Combine(gallery, "website/urp/source-index.json"));
        var curation = Read<Curation>(Path.Combine(gallery, "website/content/gallery-curation.json"));
        var hidden = new HashSet<string>(curation.hidden);
        Directory.CreateDirectory(output);
        int failures = 0;
        using (var log = File.CreateText(Path.Combine(output, "results.tsv")))
        {
            foreach (var item in inventory.items.Where(i => i.kind == "scene" && !hidden.Contains("urp:" + i.id)))
            {
                try
                {
                    var scene = EditorSceneManager.OpenScene(item.sourcePath);
                    var camera = scene.GetRootGameObjects()
                        .SelectMany(obj => obj.GetComponentsInChildren<Camera>(false))
                        .Where(c => c.enabled && !c.targetTexture)
                        .OrderByDescending(c => c.CompareTag("MainCamera"))
                        .ThenByDescending(c => c.depth)
                        .FirstOrDefault();
                    if (camera == null) throw new InvalidOperationException("No enabled scene camera.");
                    Capture(camera, Path.Combine(output, item.id + ".jpg"));
                    log.WriteLine(item.id + "\t" + camera.name);
                }
                catch (Exception e)
                {
                    failures++;
                    log.WriteLine(item.id + "\tERROR " + e.Message.Replace('\n', ' '));
                }
            }
        }
        if (failures > 0) throw new InvalidOperationException(failures + " scenes failed. See results.tsv.");
    }

    private static T Read<T>(string path)
    {
        return JsonUtility.FromJson<T>(File.ReadAllText(path));
    }

    private static void Capture(Camera camera, string path)
    {
        var target = RenderTexture.GetTemporary(640, 360, 24, RenderTextureFormat.ARGB32, RenderTextureReadWrite.sRGB);
        var oldTarget = camera.targetTexture;
        var oldActive = RenderTexture.active;
        var oldAspect = camera.aspect;
        Texture2D image = null;
        try
        {
            camera.targetTexture = target;
            camera.aspect = 16f / 9;
            camera.Render();
            camera.Render();
            RenderTexture.active = target;
            image = new Texture2D(640, 360, TextureFormat.RGB24, false);
            image.ReadPixels(new Rect(0, 0, 640, 360), 0, 0);
            image.Apply();
            File.WriteAllBytes(path, image.EncodeToJPG(92));
        }
        finally
        {
            if (image != null) UnityEngine.Object.DestroyImmediate(image);
            camera.targetTexture = oldTarget;
            camera.aspect = oldAspect;
            RenderTexture.active = oldActive;
            RenderTexture.ReleaseTemporary(target);
        }
    }
}
