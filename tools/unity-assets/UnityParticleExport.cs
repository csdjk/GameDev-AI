using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEngine;
using Object = UnityEngine.Object;

public static partial class UnitySceneExport
{
    static object CaptureParticles(ParticleSystem sys, string sceneId, int node, List<Transform> trs)
    {
        if (!sys)
            return null;
        var descriptor = Particles(sys);
        var r = sys.GetComponent<ParticleSystemRenderer>();
        if (!r || !sys.main.playOnAwake || !sys.gameObject.activeInHierarchy)
            return new
            {
                settings = descriptor,
                stream = "",
                frames = 0,
                frameRate = 24,
                duration = 0
            };
        var cams = trs.Select(t => t.GetComponent<Camera>()).Where(c => c && c.enabled).ToList();
        var camera = cams.FirstOrDefault(c => (c.cullingMask & (1 << sys.gameObject.layer)) != 0);
        if (!camera)
            return new
            {
                settings = descriptor,
                stream = "",
                frames = 0,
                frameRate = 24,
                duration = 0
            };
        string file = "particles/" + sceneId + "_" + node + ".bin";
        const int frameRate = 24;
        const int frames = 145;
        bool autoSeed = sys.useAutoRandomSeed;
        uint oldSeed = sys.randomSeed;
        bool playing = sys.isPlaying;
        var mesh = new Mesh();
        try
        {
            sys.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
            sys.useAutoRandomSeed = false;
            sys.randomSeed = oldSeed == 0 ? 34219u : oldSeed;
            sys.Simulate(0, true, true, false);
            using (var w = new BinaryWriter(File.Create(Path.Combine(output, file))))
            {
                w.Write(new byte[] { 85, 51, 80, 49 });
                w.Write(frames);
                w.Write(frameRate);
                for (int i = 0; i < frames; i++)
                {
                    if (i > 0)
                        sys.Simulate(1f / frameRate, true, false, false);
                    mesh.Clear();
                    r.BakeMesh(mesh, camera, false);
                    if (mesh.vertexCount == 0)
                    {
                        w.Write(0);
                        continue;
                    }

                    const string tmp = "particle_frame_buffer";
                    string path = Path.Combine(output, "meshes", tmp + ".bin");
                    try
                    {
                        WriteMesh(mesh, tmp);
                        var bytes = File.ReadAllBytes(path);
                        w.Write(bytes.Length);
                        w.Write(bytes);
                    }
                    finally
                    {
                        madeMeshes.Remove(tmp);
                        if (File.Exists(path))
                            File.Delete(path);
                    }
                }
            }
        }
        catch (Exception ex)
        {
            Issue("Particle bake " + sys.name + ": " + ex.Message);
            file = "";
        }
        finally
        {
            Object.DestroyImmediate(mesh);
            sys.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
            sys.randomSeed = oldSeed;
            sys.useAutoRandomSeed = autoSeed;
            if (playing)
                sys.Play(true);
        }

        return new
        {
            settings = descriptor,
            stream = file,
            frames,
            frameRate,
            duration = (frames - 1) / (float)frameRate
        };
    }

    static object Values(SerializedProperty p, List<Transform> trs, int depth = 0)
    {
        if (depth > 3)
            return null;
        if (p.isArray && p.propertyType != SerializedPropertyType.String)
        {
            var items = new List<object>();
            for (int i = 0; i < p.arraySize; i++)
                items.Add(Values(p.GetArrayElementAtIndex(i), trs, depth + 1));
            return items;
        }

        switch (p.propertyType)
        {
            case SerializedPropertyType.Boolean:
                return p.boolValue;
            case SerializedPropertyType.Float:
                return p.floatValue;
            case SerializedPropertyType.Integer:
                return p.longValue;
            case SerializedPropertyType.Enum:
                return p.enumValueIndex;
            case SerializedPropertyType.Color:
                return C(p.colorValue);
            case SerializedPropertyType.Vector2:
                return V(p.vector2Value);
            case SerializedPropertyType.Vector3:
                return V(p.vector3Value);
            case SerializedPropertyType.Vector4:
                return V(p.vector4Value);
            case SerializedPropertyType.Quaternion:
                return Q(p.quaternionValue);
            case SerializedPropertyType.String:
                return p.stringValue;
            case SerializedPropertyType.ObjectReference:
                var o = p.objectReferenceValue;
                if (!o)
                    return null;
                if (o is Texture tx)
                    return Tex(tx);
                if (o is Material mat)
                    return Mat(mat);
                if (o is Mesh mesh)
                {
                    string key = ID(mesh);
                    WriteMesh(mesh, key);
                    meshAssets[key] = AssetDatabase.GetAssetPath(mesh);
                    return key;
                }

                var tr = o is Component component ? component.transform : o is GameObject go ? go.transform : null;
                return new
                {
                    id = ID(o),
                    path = AssetDatabase.GetAssetPath(o),
                    node = tr ? trs.IndexOf(tr) : -1
                };
        }

        return null;
    }
}
