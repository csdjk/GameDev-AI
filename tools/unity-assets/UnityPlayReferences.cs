using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;

[InitializeOnLoad]
public static class UnityPlayReferences {
    const string Key = "UnityStudyPlayCapture";
    static string[] paths;
    static int index, frame;
    static string active;
    static string Output => Environment.GetEnvironmentVariable("UNITY_CASE_EXPORT");
    static UnityPlayReferences() {
        EditorApplication.playModeStateChanged += state => {
            if (state == PlayModeStateChange.EnteredPlayMode && SessionState.GetBool(Key,false)) Begin();
        };
    }
    public static void Run() {
        if(string.IsNullOrEmpty(Output)) throw new Exception("Set UNITY_CASE_EXPORT");
        Directory.CreateDirectory(Path.Combine(Output,"play-references"));
        SessionState.SetBool(Key,true);
        // Start with an empty scene so an open source scene cannot change the initial simulation.
        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
        EditorApplication.isPlaying=true;
    }
    static void Begin() {
        paths=AssetDatabase.GetAllAssetPaths().Where(p=>p.StartsWith("Assets/")&&p.EndsWith(".unity")).OrderBy(p=>p).ToArray();
        index=0;active=null;Time.captureDeltaTime=1f/30;
        EditorApplication.update+=Tick;
    }
    static void Tick() {
        if(!EditorApplication.isPlaying)return;
        if(active==null){
            if(index>=paths.Length){
                SessionState.SetBool(Key,false);EditorApplication.update-=Tick;
                Debug.Log("UNITY_PLAY_CAPTURE_COMPLETE "+paths.Length);EditorApplication.Exit(0);return;
            }
            active=paths[index++];var id=AssetDatabase.AssetPathToGUID(active);
            try{
                UnityEngine.Random.InitState(1979);
                EditorSceneManager.LoadSceneInPlayMode(active,new LoadSceneParameters(LoadSceneMode.Single));
                frame=Time.frameCount;
            }catch(Exception ex){Debug.LogWarning("PLAY_SKIP "+id+" "+ex.Message);active=null;}
            return;
        }
        if(Time.frameCount-frame<8)return;
        var guid=AssetDatabase.AssetPathToGUID(active);
        try{
            var cams=Camera.allCameras.Where(c=>c.enabled&&c.gameObject.activeInHierarchy&&!c.targetTexture).OrderByDescending(c=>c.CompareTag("MainCamera")).ThenByDescending(c=>c.depth).ToArray();
            if(cams.Length>0)Capture(cams[0],guid);
            else Debug.LogWarning("PLAY_NO_CAMERA "+guid);
        }catch(Exception ex){Debug.LogWarning("PLAY_CAPTURE_ERROR "+guid+" "+ex.Message);}
        active=null;
    }
    static void Capture(Camera camera,string id) {
        var target=RenderTexture.GetTemporary(512,288,24,RenderTextureFormat.ARGB32);
        var prev=RenderTexture.active;var old=camera.targetTexture;var aspect=camera.aspect;
        var canvases=UnityEngine.Object.FindObjectsOfType<Canvas>().Where(c=>c.isRootCanvas&&c.renderMode==RenderMode.ScreenSpaceOverlay).ToArray();
        var former=canvases.Select(c=>c.worldCamera).ToArray();
        var image=new Texture2D(512,288,TextureFormat.RGB24,false);
        try{
            camera.targetTexture=target;camera.aspect=16f/9f;
            foreach(var canvas in canvases){canvas.renderMode=RenderMode.ScreenSpaceCamera;canvas.worldCamera=camera;}
            Canvas.ForceUpdateCanvases();camera.Render();RenderTexture.active=target;
            image.ReadPixels(new Rect(0,0,512,288),0,0);image.Apply();
            File.WriteAllBytes(Path.Combine(Output,"play-references",id+".jpg"),image.EncodeToJPG(85));
        }finally{
            for(int k=0;k<canvases.Length;k++){canvases[k].renderMode=RenderMode.ScreenSpaceOverlay;canvases[k].worldCamera=former[k];}
            camera.targetTexture=old;camera.aspect=aspect;RenderTexture.active=prev;RenderTexture.ReleaseTemporary(target);UnityEngine.Object.Destroy(image);
        }
    }
}
