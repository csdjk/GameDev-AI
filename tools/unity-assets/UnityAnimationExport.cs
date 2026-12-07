using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

public static partial class UnitySceneExport
{
    static readonly HashSet<string> madeSkins = new HashSet<string>();
    static readonly Dictionary<string, object> clips = new Dictionary<string, object>();
    static object Skin(SkinnedMeshRenderer renderer)
    {
        if (!renderer || !renderer.sharedMesh || renderer.bones.Length == 0)
            return null;
        var mesh = renderer.sharedMesh;
        string key = ID(mesh);
        if (!madeSkins.Contains(key))
        {
            try
            {
                var weights = mesh.boneWeights;
                var bind = mesh.bindposes;
                if (weights.Length != mesh.vertexCount || bind.Length == 0)
                    return null;
                WriteMesh(mesh, key);
                using (var w = new BinaryWriter(File.Create(Path.Combine(output, "skins", key + ".bin"))))
                {
                    w.Write(new byte[] { 85, 51, 83, 49 });
                    w.Write(weights.Length);
                    w.Write(bind.Length);
                    foreach (var b in weights)
                    {
                        w.Write((ushort)b.boneIndex0);
                        w.Write((ushort)b.boneIndex1);
                        w.Write((ushort)b.boneIndex2);
                        w.Write((ushort)b.boneIndex3);
                    }

                    foreach (var b in weights)
                    {
                        w.Write(b.weight0);
                        w.Write(b.weight1);
                        w.Write(b.weight2);
                        w.Write(b.weight3);
                    }

                    foreach (var matrix in bind)
                        for (int col = 0; col < 4; col++)
                            for (int row = 0; row < 4; row++)
                                w.Write(matrix[row, col] * ((col == 2) != (row == 2) ? -1 : 1));
                }

                madeSkins.Add(key);
            }
            catch (Exception ex)
            {
                Issue("Skin " + mesh.name + ": " + ex.Message);
                return null;
            }
        }

        return new
        {
            id = key,
            source = AssetDatabase.GetAssetPath(mesh),
            file = "skins/" + key + ".bin"
        };
    }

    static bool Near(Vector3 a, Vector3 b)
    {
        return (a - b).sqrMagnitude < 1e-10f;
    }

    static object Clip(Animator anim, AnimationClip clip, List<Transform> trs)
    {
        var below = anim.GetComponentsInChildren<Transform>(true).Where(t => t != anim.transform).ToArray();
        var paths = below.Select(t => AnimationUtility.CalculateTransformPath(t, anim.transform)).ToArray();
        var baselineP = below.Select(t => t.localPosition).ToArray();
        var baselineQ = below.Select(t => t.localRotation).ToArray();
        var baselineS = below.Select(t => t.localScale).ToArray();
        var location = anim.transform.localPosition;
        var rotation = anim.transform.localRotation;
        var scale = anim.transform.localScale;
        var source = AssetDatabase.GetAssetPath(clip);
        string id = ID(clip) + "_" + Hash128.Compute(string.Join("|", paths) + ID(anim.avatar)).ToString();
        if (!clips.ContainsKey(id))
        {
            int frames = Mathf.Clamp(Mathf.CeilToInt(clip.length * 24) + 1, 2, 361);
            int count = below.Length;
            var pos = new Vector3[frames, count];
            var rot = new Quaternion[frames, count];
            var scales = new Vector3[frames, count];
            var positionChanges = new bool[count];
            var rotationChanges = new bool[count];
            var scaleChanges = new bool[count];
            var mode = anim.cullingMode;
            var root = anim.applyRootMotion;
            var graph = PlayableGraph.Create("Archive pose sampling");
            try
            {
                anim.cullingMode = AnimatorCullingMode.AlwaysAnimate;
                anim.applyRootMotion = false;
                graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
                var playable = AnimationClipPlayable.Create(graph, clip);
                playable.SetSpeed(0);
                var endpoint = AnimationPlayableOutput.Create(graph, "Pose", anim);
                endpoint.SetSourcePlayable(playable);
                graph.Play();
                for (int f = 0; f < frames; f++)
                {
                    playable.SetTime(f * clip.length / (frames - 1));
                    graph.Evaluate(0);
                    for (int j = 0; j < count; j++)
                    {
                        var t = below[j];
                        pos[f, j] = t.localPosition;
                        rot[f, j] = t.localRotation;
                        scales[f, j] = t.localScale;
                        positionChanges[j] |= !Near(pos[f, j], baselineP[j]);
                        rotationChanges[j] |= Quaternion.Angle(rot[f, j], baselineQ[j]) > .015f;
                        scaleChanges[j] |= !Near(scales[f, j], baselineS[j]);
                    }
                }
            }
            finally
            {
                graph.Destroy();
                anim.cullingMode = mode;
                anim.applyRootMotion = root;
                for (int j = 0; j < count; j++)
                {
                    below[j].localPosition = baselineP[j];
                    below[j].localRotation = baselineQ[j];
                    below[j].localScale = baselineS[j];
                }

                anim.transform.localPosition = location;
                anim.transform.localRotation = rotation;
                anim.transform.localScale = scale;
            }

            var keys = Enumerable.Range(0, count).Where(j => positionChanges[j] || rotationChanges[j] || scaleChanges[j]).ToArray();
            using (var w = new BinaryWriter(File.Create(Path.Combine(output, "animations", id + ".bin"))))
            {
                w.Write(new byte[] { 85, 51, 65, 49 });
                w.Write(frames);
                w.Write(clip.length);
                w.Write(keys.Length);
                foreach (int j in keys)
                {
                    int mask = (positionChanges[j] ? 1 : 0) | (rotationChanges[j] ? 2 : 0) | (scaleChanges[j] ? 4 : 0);
                    w.Write(j);
                    w.Write(mask);
                    for (int f = 0; f < frames; f++)
                    {
                        if ((mask & 1) != 0)
                        {
                            var p = pos[f, j];
                            w.Write(p.x);
                            w.Write(p.y);
                            w.Write(-p.z);
                        }

                        if ((mask & 2) != 0)
                        {
                            var q = rot[f, j];
                            if (f > 0 && Quaternion.Dot(rot[f - 1, j], q) < 0)
                            {
                                q = new Quaternion(-q.x, -q.y, -q.z, -q.w);
                                rot[f, j] = q;
                            }

                            w.Write(-q.x);
                            w.Write(-q.y);
                            w.Write(q.z);
                            w.Write(q.w);
                        }

                        if ((mask & 4) != 0)
                        {
                            var s = scales[f, j];
                            w.Write(s.x);
                            w.Write(s.y);
                            w.Write(s.z);
                        }
                    }
                }
            }

            clips[id] = new
            {
                id,
                name = clip.name,
                source,
                file = "animations/" + id + ".bin",
                duration = clip.length,
                loop = clip.isLooping,
                frames,
                tracks = keys.Length
            };
        }

        return new
        {
            clip = clips[id],
            nodes = below.Select(t => trs.IndexOf(t)).ToArray()
        };
    }

    static object Animation(Animator animator, List<Transform> trs)
    {
        if (!animator)
            return null;
        var rc = animator.runtimeAnimatorController;
        string cn = rc ? AssetDatabase.GetAssetPath(rc) : "";
        var list = new List<object>();
        var all = rc ? rc.animationClips.Where(c => c != null).Distinct().ToArray() : new AnimationClip[0];
        var control = rc as AnimatorController;
        var first = (control && control.layers.Length > 0) ? control.layers[0].stateMachine.defaultState : null;
        var defaultClip = first ? first.motion as AnimationClip : null;
        if (defaultClip == null && all.Length == 1)
            defaultClip = all[0];
        foreach (var c in all)
        {
            try
            {
                list.Add(Clip(animator, c, trs));
            }
            catch (Exception e)
            {
                Issue("Animation " + c.name + ": " + e.Message);
            }
        }

        return new
        {
            enabled = animator.enabled,
            controller = cn,
            defaultClip = defaultClip ? defaultClip.name : "",
            speed = animator.speed,
            clips = list
        };
    }
}
