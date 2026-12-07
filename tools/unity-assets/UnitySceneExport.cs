// Run in a disposable copy of the Unity project with its original editor version.
using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Object = UnityEngine.Object;

public static partial class UnitySceneExport
{
    static string output;
    static readonly HashSet<string> madeMeshes = new HashSet<string>();
    static readonly Dictionary<string, object> textureRecords = new Dictionary<string, object>();
    static readonly Dictionary<string, object> materials = new Dictionary<string, object>();
    static List<string> issues;
    static readonly Dictionary<string, string> meshAssets = new Dictionary<string, string>();
    static float[] V(Vector3 a) => new[]
    {
        a.x,
        a.y,
        a.z
    };
    static float[] V(Vector4 a) => new[]
    {
        a.x,
        a.y,
        a.z,
        a.w
    };
    static float[] V(Vector2 a) => new[]
    {
        a.x,
        a.y
    };
    static float[] Q(Quaternion a) => new[]
    {
        a.x,
        a.y,
        a.z,
        a.w
    };
    static float[] C(Color a) => new[]
    {
        a.r,
        a.g,
        a.b,
        a.a
    };
    static string ID(Object o)
    {
        if (!o)
            return "";
        if (AssetDatabase.TryGetGUIDAndLocalFileIdentifier(o, out string guid, out long file))
            return guid + "_" + file;
        return "generated_" + Hash128.Compute(o.name + "_" + o.GetType().Name).ToString();
    }

    static void Save(string file, object data)
    {
        File.WriteAllText(Path.Combine(output, file), JsonConvert.SerializeObject(data));
    }

    static void Issue(string s)
    {
        if (!issues.Contains(s))
            issues.Add(s);
    }

    public static void Run()
    {
        output = Environment.GetEnvironmentVariable("UNITY_CASE_EXPORT");
        if (string.IsNullOrEmpty(output))
            throw new Exception("Set UNITY_CASE_EXPORT to the destination.");
        foreach (var dir in new[]
        {
            "scenes",
            "meshes",
            "textures",
            "references",
            "skins",
            "animations",
            "particles"
        }

        )
            Directory.CreateDirectory(Path.Combine(output, dir));
        var failed = new List<object>();
        var reports = new List<object>();
        foreach (var path in AssetDatabase.GetAllAssetPaths().Where(p => p.StartsWith("Assets/") && p.EndsWith(".unity")).OrderBy(p => p))
        {
            if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("UNITY_CASE_INCLUDE")) && path != Environment.GetEnvironmentVariable("UNITY_CASE_INCLUDE"))
                continue;
            try
            {
                reports.Add(Export(path));
            }
            catch (Exception ex)
            {
                failed.Add(new { path, error = ex.ToString() });
                Debug.LogError(path + " " + ex);
            }

            Save("export-report.json", new { scenes = reports, failed });
            EditorUtility.UnloadUnusedAssetsImmediate();
        }

        Debug.Log("CASE_EXPORT_COMPLETE " + reports.Count + " failed=" + failed.Count);
        if (failed.Count > 0)
            EditorApplication.Exit(2);
    }

    static object Export(string path)
    {
        var sc = EditorSceneManager.OpenScene(path, OpenSceneMode.Single);
        string guid = AssetDatabase.AssetPathToGUID(path);
        materials.Clear();
        meshAssets.Clear();
        usedTex.Clear();
        issues = new List<string>();
        var nodes = new List<object>();
        var trs = new List<Transform>();
        var parents = new List<int>();
        var paths = new List<string>();
        var renderers = new List<Renderer>();
        var cameras = new List<Camera>();
        var lights = new List<Light>();
        Action<Transform, int, string> collect = null;
        collect = (t, p, prefix) =>
        {
            int i = trs.Count;
            trs.Add(t);
            parents.Add(p);
            paths.Add(prefix + t.name);
            foreach (Transform child in t)
                collect(child, i, prefix + t.name + "/");
        };
        foreach (var root in sc.GetRootGameObjects())
            collect(root.transform, -1, "");
        var scripts = new SortedSet<string>();
        var dependencyPaths = AssetDatabase.GetDependencies(path, true).OrderBy(x => x).ToArray();
        for (int i = 0; i < trs.Count; i++)
        {
            var t = trs[i];
            var go = t.gameObject;
            var r = go.GetComponent<Renderer>();
            var sk = r as SkinnedMeshRenderer;
            var mf = go.GetComponent<MeshFilter>();
            Mesh mesh = sk ? sk.sharedMesh : (mf ? mf.sharedMesh : null);
            var terrain = go.GetComponent<Terrain>();
            string meshId = "";
            string meshOrigin = "";
            var slots = new List<string>();
            string pose = "";
            int? skeleton = null;
            int[] bones = null;
            if (r)
            {
                renderers.Add(r);
                foreach (var m in r.sharedMaterials)
                    slots.Add(Mat(m));
                if (sk && mesh)
                {
                    pose = "baked-edit-pose";
                    skeleton = sk.rootBone ? trs.IndexOf(sk.rootBone) : -1;
                    bones = sk.bones.Select(b => b ? trs.IndexOf(b) : -1).ToArray();
                }
            }

            if (mesh)
            {
                meshOrigin = AssetDatabase.GetAssetPath(mesh);
                try
                {
                    if (sk)
                    {
                        var baked = new Mesh();
                        try
                        {
                            sk.BakeMesh(baked, false);
                            meshId = "pose_" + guid + "_" + i;
                            WriteMesh(baked, meshId);
                        }
                        finally
                        {
                            Object.DestroyImmediate(baked);
                        }
                    }
                    else
                    {
                        meshId = ID(mesh);
                        WriteMesh(mesh, meshId);
                    }
                }
                catch (Exception e)
                {
                    Issue("Mesh " + mesh.name + ": " + e.Message);
                    meshId = "";
                }
            }

            var sprite = r as SpriteRenderer;
            object spriteInfo = null;
            if (sprite && sprite.sprite)
            {
                meshId = SpriteMesh(sprite, meshId);
                meshOrigin = AssetDatabase.GetAssetPath(sprite.sprite);
                spriteInfo = new
                {
                    texture = Tex(sprite.sprite.texture),
                    color = C(sprite.color),
                    order = sprite.sortingOrder,
                    layer = SortingLayer.GetLayerValueFromID(sprite.sortingLayerID),
                    drawMode = sprite.drawMode.ToString()
                };
            }

            if (terrain && terrain.terrainData)
            {
                var data = terrain.terrainData;
                meshOrigin = AssetDatabase.GetAssetPath(data);
                meshId = "terrain_" + ID(data);
                if (!madeMeshes.Contains(meshId))
                {
                    var surface = TerrainMesh(data);
                    try
                    {
                        WriteMesh(surface, meshId);
                    }
                    finally
                    {
                        Object.DestroyImmediate(surface);
                    }
                }

                if (terrain.materialTemplate)
                    slots.Add(Mat(terrain.materialTemplate));
            }

            var cam = go.GetComponent<Camera>();
            if (cam)
                cameras.Add(cam);
            var light = go.GetComponent<Light>();
            if (light)
                lights.Add(light);
            var components = go.GetComponents<Component>().Where(v => v != null).Select(v => v.GetType().Name).ToArray();
            var behaviours = new List<object>();
            foreach (var b in go.GetComponents<MonoBehaviour>())
                if (b)
                {
                    var script = MonoScript.FromMonoBehaviour(b);
                    string sp = AssetDatabase.GetAssetPath(script);
                    scripts.Add(sp);
                    var state = new List<object>();
                    var so = new SerializedObject(b);
                    var prop = so.GetIterator();
                    bool descend = true;
                    while (prop.NextVisible(descend))
                    {
                        descend = false;
                        if (prop.name == "m_Script")
                            continue;
                        object val = Values(prop, trs);
                        if (val != null)
                            state.Add(new { name = prop.name, value = val });
                    }

                    var runInEditMode = System.Attribute.IsDefined(b.GetType(), typeof(ExecuteInEditMode), true)
                        || System.Attribute.IsDefined(b.GetType(), typeof(ExecuteAlways), true);
                    behaviours.Add(new { type = b.GetType().Name, source = sp, enabled = b.enabled, runInEditMode, properties = state });
                }

            object terrainInfo = null;
            if (terrain && terrain.terrainData)
            {
                var d = terrain.terrainData;
                terrainInfo = new
                {
                    size = V(d.size),
                    heightmapResolution = d.heightmapResolution,
                    control = d.alphamapTextures.Select(Tex).ToArray(),
                    layers = d.terrainLayers.Select(layer => layer ? new { source = AssetDatabase.GetAssetPath(layer), diffuse = Tex(layer.diffuseTexture), normal = Tex(layer.normalMapTexture), size = V(layer.tileSize), offset = V(layer.tileOffset) } : null).ToArray()
                };
            }

            nodes.Add(new { parent = parents[i], name = go.name, path = paths[i], active = go.activeSelf, layer = go.layer, tag = go.tag, position = V(t.localPosition), rotation = Q(t.localRotation), scale = V(t.localScale), components, behaviours, mesh = meshId, meshSource = meshOrigin, pose, skeleton, bones, enabled = r ? r.enabled : true, materials = slots, castShadow = r && r.shadowCastingMode != ShadowCastingMode.Off, receiveShadow = r && r.receiveShadows, terrain = terrainInfo, sprite = spriteInfo, skin = Skin(sk), animation = Animation(go.GetComponent<Animator>(), trs), reflectionProbe = Reflection(go.GetComponent<ReflectionProbe>()), baked = BakedRenderer(r, trs), particles = CaptureParticles(go.GetComponent<ParticleSystem>(), guid, i, trs), rect = RectDescriptor(t as RectTransform), image = ImageDescriptor(go), canvas = CanvasDescriptor(go, trs), camera = cam ? new { enabled = cam.enabled, orthographic = cam.orthographic, size = cam.orthographicSize, fov = cam.fieldOfView, near = cam.nearClipPlane, far = cam.farClipPlane, depth = cam.depth, depthTextureMode = cam.depthTextureMode.ToString(), projectionMatrix = Mat4(cam.projectionMatrix), worldToCameraMatrix = Mat4(cam.worldToCameraMatrix), hdr = cam.allowHDR, msaa = cam.allowMSAA, target = Tex(cam.targetTexture), clear = cam.clearFlags.ToString(), background = C(cam.backgroundColor), mask = cam.cullingMask, rect = new[] { cam.rect.x, cam.rect.y, cam.rect.width, cam.rect.height } } : null, light = light ? new { enabled = light.enabled, type = light.type.ToString(), color = C(light.color), intensity = light.intensity, range = light.range, spot = light.spotAngle, inner = light.innerSpotAngle, shadows = light.shadows.ToString(), mask = light.cullingMask } : null });
        }

        var main = cameras.Where(c => c.isActiveAndEnabled && !c.targetTexture).OrderByDescending(c => c.CompareTag("MainCamera")).ThenBy(c => c.depth).FirstOrDefault();
        var env = new
        {
            skyTexture = CaptureSky(),
            ambientProbe = AmbientSH(),
            ambientMode = RenderSettings.ambientMode.ToString(),
            ambient = C(RenderSettings.ambientLight),
            sky = C(RenderSettings.ambientSkyColor),
            equator = C(RenderSettings.ambientEquatorColor),
            ground = C(RenderSettings.ambientGroundColor),
            ambientIntensity = RenderSettings.ambientIntensity,
            fog = RenderSettings.fog,
            fogMode = RenderSettings.fogMode.ToString(),
            fogColor = C(RenderSettings.fogColor),
            fogStart = RenderSettings.fogStartDistance,
            fogEnd = RenderSettings.fogEndDistance,
            fogDensity = RenderSettings.fogDensity,
            skybox = Mat(RenderSettings.skybox),
            reflection = Tex(RenderSettings.customReflection),
            reflectionIntensity = RenderSettings.reflectionIntensity,
            sun = RenderSettings.sun ? trs.IndexOf(RenderSettings.sun.transform) : -1
        };
        var reference = Reference(guid, main, main ? paths[trs.IndexOf(main.transform)] : "", renderers, scripts.Count > 0);
        var lighting = Lighting();
        var txRecords = textureRecords.Where(p => usedTex.Contains(p.Key)).ToDictionary(p => p.Key, p => p.Value);
        Save("scenes/" + guid + ".json", new { version = 1, id = guid, name = sc.name, source = path, colorSpace = PlayerSettings.colorSpace.ToString(), camera = main ? trs.IndexOf(main.transform) : -1, environment = env, lighting, nodes, meshAssets = meshAssets.Select(pair => new { id = pair.Key, source = pair.Value }).ToArray(), materials = materials.Values.ToArray(), textures = txRecords.Values.ToArray(), dependencies = dependencyPaths, scripts, reference, issues });
        usedTex.Clear();
        var result = new
        {
            id = guid,
            source = path,
            nodes = nodes.Count,
            meshes = renderers.Count,
            cameras = cameras.Count,
            lights = lights.Count,
            issues = issues.Count,
            reference
        };
        Debug.Log("CASE_EXPORT " + path);
        return result;
    }

    static object Reference(string id, Camera src, string path, List<Renderer> rs, bool scripts)
    {
        var warns = new List<string>();
        if (scripts)
            warns.Add("Edit-mode capture at scene-open state; play-mode scripts and simulation have not advanced.");
        var cam = src;
        GameObject go = null;
        string mode = cam ? "authored" : "framed";
        string file = "references/" + id + ".jpg";
        if (!cam)
        {
            go = new GameObject("Export reference camera");
            cam = go.AddComponent<Camera>();
            var visible = rs.Where(r => r && r.enabled && r.gameObject.activeInHierarchy).ToList();
            var box = new Bounds(Vector3.zero, Vector3.one);
            if (visible.Count > 0)
            {
                box = visible[0].bounds;
                foreach (var r in visible.Skip(1))
                    box.Encapsulate(r.bounds);
            }

            float distance = Mathf.Max(1, box.extents.magnitude) * 2.4f;
            cam.transform.position = box.center + new Vector3(0.6f, 0.45f, -1).normalized * distance;
            cam.transform.LookAt(box.center);
            cam.nearClipPlane = Mathf.Max(0.01f, distance / 5000);
            cam.farClipPlane = Mathf.Max(100, distance * 8);
            warns.Add("No enabled on-screen camera; rendered using a bounds-framed camera.");
        }

        var target = RenderTexture.GetTemporary(640, 360, 24, RenderTextureFormat.ARGB32, RenderTextureReadWrite.sRGB);
        var previous = RenderTexture.active;
        var old = cam.targetTexture;
        float oldAspect = cam.aspect;
        Texture2D img = null;
        try
        {
            cam.targetTexture = target;
            cam.aspect = 640f / 360;
            using (var overlay = new OverlayCapture(cam, warns))
                cam.Render();
            RenderTexture.active = target;
            img = new Texture2D(640, 360, TextureFormat.RGB24, false);
            img.ReadPixels(new Rect(0, 0, 640, 360), 0, 0);
            img.Apply();
            File.WriteAllBytes(Path.Combine(output, file), img.EncodeToJPG(87));
        }
        catch (Exception e)
        {
            warns.Add(e.Message);
            mode = "unavailable";
            file = "";
        }
        finally
        {
            cam.targetTexture = old;
            cam.aspect = oldAspect;
            RenderTexture.active = previous;
            RenderTexture.ReleaseTemporary(target);
            if (img)
                Object.DestroyImmediate(img);
            if (go)
                Object.DestroyImmediate(go);
        }

        return new
        {
            file,
            mode,
            cameraPath = path,
            warnings = warns
        };
    }

    static string Mat(Material m)
    {
        if (!m)
            return "";
        string id = ID(m);
        if (materials.ContainsKey(id))
            return id;
        var floats = new List<object>();
        var colors = new List<object>();
        var vectors = new List<object>();
        var textures = new List<object>();
        var shader = m.shader;
        if (shader)
            for (int i = 0; i < shader.GetPropertyCount(); i++)
            {
                string name = shader.GetPropertyName(i);
                if (!m.HasProperty(name))
                    continue;
                var type = shader.GetPropertyType(i);
                if (type == ShaderPropertyType.Color)
                    colors.Add(new { name, value = C(m.GetColor(name)) });
                else if (type == ShaderPropertyType.Vector)
                    vectors.Add(new { name, value = V(m.GetVector(name)) });
                else if (type == ShaderPropertyType.Texture)
                {
                    var tx = m.GetTexture(name);
                    string t = Tex(tx);
                    string src = tx ? AssetDatabase.GetAssetPath(tx) : "";
                    var imp = AssetImporter.GetAtPath(src) as TextureImporter;
                    textures.Add(new { name, id = t, source = src, scale = V(m.GetTextureScale(name)), offset = V(m.GetTextureOffset(name)), normal = imp && imp.textureType == TextureImporterType.NormalMap, sRGB = !imp || imp.sRGBTexture });
                }
                else
                    floats.Add(new { name, value = m.GetFloat(name) });
            }

        string sp = shader ? AssetDatabase.GetAssetPath(shader) : "";
        materials[id] = new
        {
            id,
            name = m.name,
            source = AssetDatabase.GetAssetPath(m),
            shader = shader ? shader.name : "",
            shaderGuid = AssetDatabase.AssetPathToGUID(sp),
            shaderPath = sp,
            queue = m.renderQueue,
            keywords = m.shaderKeywords,
            floats,
            colors,
            vectors,
            textures
        };
        return id;
    }
}
