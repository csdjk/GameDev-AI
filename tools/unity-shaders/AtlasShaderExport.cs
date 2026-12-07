using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Rendering;
using UnityEngine;
using UnityEngine.Rendering;

// Installed into Assets/Editor in a temporary import-only project by extract.py.
public static class AtlasShaderExport {
    [Serializable] class PassInfo {
        public int subshader, index;
        public string name, lightMode, vertex, fragment, failure;
    }
    [Serializable] class DefaultValue { public string name,type,texture; public float[] value; }
    [Serializable] class Item {
        public string guid, path, shader;
        public List<DefaultValue> defaults = new List<DefaultValue>();
        public List<PassInfo> passes = new List<PassInfo>();
    }
    [Serializable] class Catalogue { public List<Item> shaders = new List<Item>(); }
    public static void Export() {
        var output = Environment.GetEnvironmentVariable("ATLAS_SHADER_OUTPUT");
        if (string.IsNullOrEmpty(output)) throw new Exception("Set ATLAS_SHADER_OUTPUT");
        Directory.CreateDirectory(output);
        var catalogue = new Catalogue();
        foreach (var guid in AssetDatabase.FindAssets("t:Shader", new [] { "Assets" }).OrderBy(x=>x)) {
            var path=AssetDatabase.GUIDToAssetPath(guid);
            var shader=AssetDatabase.LoadAssetAtPath<Shader>(path);
            if (shader == null || !path.EndsWith(".shader", StringComparison.OrdinalIgnoreCase)) continue;
            var item = new Item {guid=guid,path=path,shader=shader.name};
            catalogue.shaders.Add(item);
            var material = new Material(shader);
            for(int i=0; i<shader.GetPropertyCount();++i) {
                var name=shader.GetPropertyName(i); var kind=shader.GetPropertyType(i);
                var d=new DefaultValue{name=name,type=kind.ToString()};
                if(kind==ShaderPropertyType.Texture) d.texture=shader.GetPropertyTextureDefaultName(i);
                else if(kind==ShaderPropertyType.Color || kind==ShaderPropertyType.Vector) {
                    var v=material.GetVector(name); d.value=new[]{v.x,v.y,v.z,v.w};
                } else d.value=new[]{material.GetFloat(name)};
                item.defaults.Add(d);
            }
            UnityEngine.Object.DestroyImmediate(material);
            var data = ShaderUtil.GetShaderData(shader);
            for (int s = 0; s < data.SubshaderCount; ++s) {
                var sub = data.GetSubshader(s);
                for (int k=0;k<sub.PassCount;++k) {
                    var pass=sub.GetPass(k);
                    var info = new PassInfo{ subshader=s,index=k,name=pass.Name,lightMode=pass.FindTagValue(new ShaderTagId("LightMode")).name ?? "" };
                    item.passes.Add(info);
                    try {
                        var words = info.lightMode.Equals("FORWARDADD",StringComparison.OrdinalIgnoreCase) ? new[]{"POINT"}
                            : info.lightMode.Equals("FORWARDBASE",StringComparison.OrdinalIgnoreCase) ? new[]{"DIRECTIONAL"} : new string[0];
                        foreach(var stage in new[]{ShaderType.Vertex,ShaderType.Fragment}) {
                            var result=pass.CompileVariant(stage,words,ShaderCompilerPlatform.GLES3x,BuildTarget.WebGL,true);
                            if(result.Success && result.ShaderData!=null && result.ShaderData.Length>0) {
                                var file=guid+"-"+s+"-"+k+(stage==ShaderType.Vertex?".vert":".frag");
                                File.WriteAllBytes(Path.Combine(output,file),result.ShaderData);
                                if(stage==ShaderType.Vertex) info.vertex=file; else info.fragment=file;
                            } else info.failure+=stage+": "+String.Join("; ",result.Messages.Select(m=>m.message).Distinct().Take(3).ToArray())+" ";
                        }
                    } catch(Exception error) { info.failure=error.Message; }
                }
            }
            File.WriteAllText(Path.Combine(output,"manifest.json"),JsonUtility.ToJson(catalogue));
        }
        Debug.Log("Shader exports finished: "+catalogue.shaders.Count);
    }
}
