using System;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using Object = UnityEngine.Object;

public static partial class UnitySceneExport
{
    static readonly Dictionary<string, string> skies = new Dictionary<string, string>();
    static float[] AmbientSH()
    {
        var probe = RenderSettings.ambientProbe;
        var values = new float[27];
        for (int band = 0; band < 9; band++)
            for (int c = 0; c < 3; c++)
                values[band * 3 + c] = probe[c, band];
        return values;
    }

    static string CaptureSky()
    {
        var material = RenderSettings.skybox;
        if (!material)
            return "";
        var sun = RenderSettings.sun;
        if (!sun)
            sun = Object.FindObjectsOfType<Light>().Where(l => l.type == LightType.Directional && l.enabled).OrderByDescending(l => l.intensity).FirstOrDefault();
        var rotation = sun ? sun.transform.rotation : Quaternion.identity;
        string key = ID(material) + "_" + rotation.ToString("F3") + "_" + (sun ? sun.color.ToString() + sun.intensity.ToString(CultureInfo.InvariantCulture) : "");
        if (skies.TryGetValue(key, out string cached))
        {
            usedTex.Add(cached);
            return cached;
        }

        var go = new GameObject("Sky probe");
        var cam = go.AddComponent<Camera>();
        cam.enabled = false;
        cam.cullingMask = 0;
        cam.clearFlags = CameraClearFlags.Skybox;
        var cube = new Cubemap(128, TextureFormat.RGBAHalf, false)
        {
            name = "sky_" + Hash128.Compute(key)
        };
        try
        {
            if (!cam.RenderToCubemap(cube))
                return "";
            string id = Tex(cube);
            skies[key] = id;
            return id;
        }
        catch (Exception ex)
        {
            Issue("Sky capture: " + ex.Message);
            return "";
        }
        finally
        {
            Object.DestroyImmediate(cube);
            Object.DestroyImmediate(go);
        }
    }
}
