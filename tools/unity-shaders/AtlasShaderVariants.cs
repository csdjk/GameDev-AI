using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEditor;
using UnityEditor.Rendering;

public static class AtlasShaderVariants {
    [Serializable] class WordSet { public string key; public string[] words; }
    [Serializable] class Request { public string guid; public string @base; public WordSet[] variants; }
    [Serializable] class Requests { public Request[] items; }
    [Serializable] class Pair { public int index; public string key,vertex,fragment; }
    [Serializable] class Item { public string guid,defaultKey; public List<Pair> pairs=new List<Pair>(); }
    [Serializable] class Result { public List<Item> items=new List<Item>(); }
    public static void Export() {
        var output=Environment.GetEnvironmentVariable("ATLAS_SHADER_OUTPUT");
        var config=JsonUtility.FromJson<Requests>(File.ReadAllText(Environment.GetEnvironmentVariable("ATLAS_SHADER_REQUESTS")));
        var results=new Result();
        foreach(var request in config.items){
            var shader=AssetDatabase.LoadAssetAtPath<Shader>(AssetDatabase.GUIDToAssetPath(request.guid));
            if(!shader)continue;
            var sub=ShaderUtil.GetShaderData(shader).GetSubshader(0);
            var item=new Item { guid=request.guid,defaultKey=request.@base };
            results.items.Add(item);
            for(int i=0;i<sub.PassCount;i++){
                var pass=sub.GetPass(i);
                var mode=(pass.FindTagValue(new ShaderTagId("LightMode")).name??"").ToUpperInvariant();
                var light=mode=="FORWARDBASE"?new[]{"DIRECTIONAL"}:mode=="FORWARDADD"?new[]{"POINT"}:new string[0];
                int n=0;
                foreach(var variant in request.variants){
                    ++n;
                    if(String.IsNullOrEmpty(variant.key))continue;
                    var words=light.Concat(variant.words).Distinct().ToArray();
                    var pair=new Pair{index=i,key=variant.key};
                    foreach(var stage in new[]{ShaderType.Vertex,ShaderType.Fragment}){
                        var compiled=pass.CompileVariant(stage,words,ShaderCompilerPlatform.GLES3x,BuildTarget.WebGL,true);
                        if(!compiled.Success||compiled.ShaderData==null||compiled.ShaderData.Length==0)continue;
                        var file=request.guid+"-"+i+"-kw"+n+(stage==ShaderType.Vertex?".vert":".frag");
                        File.WriteAllBytes(Path.Combine(output,file),compiled.ShaderData);
                        if(stage==ShaderType.Vertex)pair.vertex=file;else pair.fragment=file;
                    }
                    if(pair.vertex!=null && pair.fragment!=null)item.pairs.Add(pair);
                }
            }
        }
        File.WriteAllText(Path.Combine(output,"variants.json"),JsonUtility.ToJson(results));
    }
}
