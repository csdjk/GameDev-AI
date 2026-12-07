using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using Unity.Collections;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using Object = UnityEngine.Object;

public static partial class UnitySceneExport
{
    static readonly HashSet<string> usedTex = new HashSet<string>();
    static string Tex(Texture tex)
    {
        if (!tex)
            return "";
        string id = ID(tex);
        usedTex.Add(id);
        if (textureRecords.ContainsKey(id))
            return id;
        string src = AssetDatabase.GetAssetPath(tex);
        string ext = Path.GetExtension(src).ToLowerInvariant();
        string file = "";
        bool cube = tex is Cubemap;
        var imp = AssetImporter.GetAtPath(src) as TextureImporter;
        bool normal = imp && imp.textureType == TextureImporterType.NormalMap;
        bool srgb = imp ? imp.sRGBTexture : true;
        bool original = false;
        try
        {
            if (normal && imp.convertToNormalmap)
            {
                // The on-disk image contains height, not the tangent-space normal used in Unity.
                file = "textures/" + id + ".png";
                ExportImportedNormal(tex, Path.Combine(output, file));
            }
            else if (!cube && File.Exists(src) && new[]
            {
                ".png",
                ".jpg",
                ".jpeg",
                ".hdr",
                ".exr"
            }.Contains(ext))
            {
                file = "textures/" + id + ext;
                File.Copy(src, Path.Combine(output, file), true);
                original = true;
            }
            else if (!cube && File.Exists(src) && new[]
            {
                ".tga",
                ".psd",
                ".bmp",
                ".dds",
                ".gif"
            }.Contains(ext))
            {
                // Retain the original channels, including unpacked normals. The publishing step converts these source files to PNG.
                file = "textures/" + id + ".png";
                File.Copy(src, Path.Combine(output, "textures/" + id + ".source" + ext), true);
                original = true;
            }
            else if (tex is Texture2D || cube || tex is RenderTexture)
            {
                file = "textures/" + id + (cube ? ".exr" : ".png");
                int w = cube ? 1024 : Math.Min(tex.width, 2048), h = cube ? 512 : Math.Min(tex.height, 2048);
                var target = RenderTexture.GetTemporary(w, h, 0, cube ? RenderTextureFormat.ARGBHalf : RenderTextureFormat.ARGB32, cube || !srgb ? RenderTextureReadWrite.Linear : RenderTextureReadWrite.sRGB);
                Texture2D img = null;
                Material unwrap = null;
                var prev = RenderTexture.active;
                try
                {
                    if (cube)
                    {
                        unwrap = new Material(Shader.Find("Hidden/ExportUnityEquirect"));
                        unwrap.SetTexture("_SourceCube", tex);
                        Graphics.Blit(null, target, unwrap);
                    }
                    else
                        Graphics.Blit(tex, target);
                    RenderTexture.active = target;
                    img = new Texture2D(w, h, cube ? TextureFormat.RGBAHalf : TextureFormat.RGBA32, false, cube || !srgb);
                    img.ReadPixels(new Rect(0, 0, w, h), 0, 0);
                    img.Apply();
                    File.WriteAllBytes(Path.Combine(output, file), cube ? img.EncodeToEXR(Texture2D.EXRFlags.CompressZIP) : img.EncodeToPNG());
                }
                finally
                {
                    RenderTexture.active = prev;
                    RenderTexture.ReleaseTemporary(target);
                    if (img)
                        Object.DestroyImmediate(img);
                    if (unwrap)
                        Object.DestroyImmediate(unwrap);
                }
            }
        }
        catch (Exception error)
        {
            Issue("Texture " + src + ": " + error.Message);
            file = "";
        }

        textureRecords[id] = new
        {
            id,
            name = tex.name,
            source = src,
            file,
            original,
            normal,
            sRGB = srgb && !normal,
            shape = cube ? "cube" : tex.dimension.ToString(),
            wrapU = tex.wrapModeU.ToString(),
            wrapV = tex.wrapModeV.ToString(),
            filter = tex.filterMode.ToString(),
            aniso = tex.anisoLevel,
            width = tex.width,
            height = tex.height
        };
        return id;
    }

    internal static void ExportImportedNormal(Texture tex, string path)
    {
        var unpack = new Material(Shader.Find("Hidden/ExportUnityImportedNormal"));
        var rt = RenderTexture.GetTemporary(tex.width, tex.height, 0, RenderTextureFormat.ARGB32, RenderTextureReadWrite.Linear);
        var previous = RenderTexture.active;
        var image = new Texture2D(tex.width, tex.height, TextureFormat.RGB24, false, true);
        try
        {
            unpack.SetTexture("_MainTex", tex);
            Graphics.Blit(tex, rt, unpack);
            RenderTexture.active = rt;
            image.ReadPixels(new Rect(0, 0, rt.width, rt.height), 0, 0);
            image.Apply();
            File.WriteAllBytes(path, image.EncodeToPNG());
        }
        finally
        {
            RenderTexture.active = previous;
            RenderTexture.ReleaseTemporary(rt);
            Object.DestroyImmediate(image);
            Object.DestroyImmediate(unpack);
        }
    }

    static void WriteMesh(Mesh mesh, string id)
    {
        if (madeMeshes.Contains(id))
            return;
        string file = Path.Combine(output, "meshes", id + ".bin");
        using (var data = UnityEditor.MeshUtility.AcquireReadOnlyMeshData(mesh))
        using (var stream = new MemoryStream())
        using (var w = new BinaryWriter(stream))
        {
            var d = data[0];
            int size = d.vertexCount;
            w.Write(new byte[] { 85, 51, 77, 49 });
            w.Write(size);
            int flags = 0;
            var attr = new[]
            {
                VertexAttribute.Normal,
                VertexAttribute.Tangent,
                VertexAttribute.Color,
                VertexAttribute.TexCoord0,
                VertexAttribute.TexCoord1,
                VertexAttribute.TexCoord2,
                VertexAttribute.TexCoord3
            };
            for (int a = 0; a < attr.Length; a++)
                if (d.HasVertexAttribute(attr[a]))
                    flags |= 1 << a;
            for (int j = 0; j < 4; j++)
                if ((flags & (8 << j)) != 0)
                {
                    var attribute = (VertexAttribute)((int)VertexAttribute.TexCoord0 + j);
                    int extra = Math.Max(0, d.GetVertexAttributeDimension(attribute) - 2);
                    flags |= extra << (12 + j * 2);
                }

            w.Write(flags);
            w.Write(d.subMeshCount);
            using (var pos = new NativeArray<Vector3>(size, Allocator.Temp))
            {
                d.GetVertices(pos);
                foreach (var p in pos)
                {
                    w.Write(p.x);
                    w.Write(p.y);
                    w.Write(-p.z);
                }
            }

            if ((flags & 1) != 0)
                using (var norm = new NativeArray<Vector3>(size, Allocator.Temp))
                {
                    d.GetNormals(norm);
                    foreach (var p in norm)
                    {
                        w.Write(p.x);
                        w.Write(p.y);
                        w.Write(-p.z);
                    }
                }

            if ((flags & 2) != 0)
                using (var tan = new NativeArray<Vector4>(size, Allocator.Temp))
                {
                    d.GetTangents(tan);
                    foreach (var p in tan)
                    {
                        w.Write(p.x);
                        w.Write(p.y);
                        w.Write(-p.z);
                        w.Write(-p.w);
                    }
                }

            if ((flags & 4) != 0)
                using (var cols = new NativeArray<Color32>(size, Allocator.Temp))
                {
                    d.GetColors(cols);
                    foreach (var p in cols)
                    {
                        w.Write(p.r);
                        w.Write(p.g);
                        w.Write(p.b);
                        w.Write(p.a);
                    }
                }

            for (int j = 0; j < 4; j++)
                if ((flags & (8 << j)) != 0)
                    using (var uv = new NativeArray<Vector4>(size, Allocator.Temp))
                    {
                        d.GetUVs(j, uv);
                        int extra = (flags >> (12 + j * 2)) & 3;
                        foreach (var p in uv)
                        {
                            w.Write(p.x);
                            w.Write(p.y);
                            if (extra > 0)
                                w.Write(p.z);
                            if (extra > 1)
                                w.Write(p.w);
                        }
                    }

            for (int j = 0; j < d.subMeshCount; j++)
            {
                var sub = d.GetSubMesh(j);
                using (var ix = new NativeArray<int>(sub.indexCount, Allocator.Temp))
                {
                    d.GetIndices(ix, j, true);
                    w.Write((int)sub.topology);
                    w.Write(sub.indexCount);
                    if (sub.topology == MeshTopology.Triangles)
                        for (int k = 0; k < ix.Length; k += 3)
                        {
                            w.Write(ix[k]);
                            w.Write(ix[k + 2]);
                            w.Write(ix[k + 1]);
                        }
                    else
                        foreach (var v in ix)
                            w.Write(v);
                }
            }

            w.Flush();
            var bytes = stream.ToArray();
            if (!File.Exists(file) || !File.ReadAllBytes(file).SequenceEqual(bytes))
                File.WriteAllBytes(file, bytes);
        }

        madeMeshes.Add(id);
    }

    static Mesh TerrainMesh(TerrainData terrain)
    {
        int n = Math.Min(257, terrain.heightmapResolution);
        var heights = terrain.GetHeights(0, 0, terrain.heightmapResolution, terrain.heightmapResolution);
        var p = new Vector3[n * n];
        var uv = new Vector2[n * n];
        var indices = new int[(n - 1) * (n - 1) * 6];
        int it = 0;
        for (int z = 0; z < n; z++)
            for (int x = 0; x < n; x++)
            {
                int k = z * n + x;
                float u = (float)x / (n - 1), v = (float)z / (n - 1);
                p[k] = new Vector3(u * terrain.size.x, heights[Mathf.RoundToInt(v * (terrain.heightmapResolution - 1)), Mathf.RoundToInt(u * (terrain.heightmapResolution - 1))] * terrain.size.y, v * terrain.size.z);
                uv[k] = new Vector2(u, v);
                if (z + 1 < n && x + 1 < n)
                {
                    foreach (int j in new[]
                    {
                        k,
                        k + n,
                        k + 1,
                        k + 1,
                        k + n,
                        k + n + 1
                    }

                    )
                        indices[it++] = j;
                }
            }

        var mesh = new Mesh
        {
            indexFormat = IndexFormat.UInt32,
            vertices = p,
            uv = uv,
            triangles = indices
        };
        mesh.RecalculateNormals();
        return mesh;
    }

    static string SpriteMesh(SpriteRenderer r, string meshId)
    {
        var s = r.sprite;
        string id = "sprite_" + ID(s) + (r.flipX ? "x" : "") + (r.flipY ? "y" : "");
        if (!madeMeshes.Contains(id))
        {
            var mesh = new Mesh();
            try
            {
                mesh.vertices = s.vertices.Select(v => new Vector3(v.x * (r.flipX ? -1 : 1), v.y * (r.flipY ? -1 : 1), 0)).ToArray();
                mesh.uv = s.uv;
                var ix = s.triangles.Select(j => (int)j).ToArray();
                if (r.flipX != r.flipY)
                    for (int j = 0; j < ix.Length; j += 3)
                    {
                        int t = ix[j + 1];
                        ix[j + 1] = ix[j + 2];
                        ix[j + 2] = t;
                    }

                mesh.triangles = ix;
                mesh.RecalculateNormals();
                WriteMesh(mesh, id);
            }
            finally
            {
                Object.DestroyImmediate(mesh);
            }
        }

        return id;
    }
}
