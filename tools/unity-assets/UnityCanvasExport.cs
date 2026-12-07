using System;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.Sprites;

public static partial class UnitySceneExport
{
    static object RectDescriptor(RectTransform rt)
    {
        if (!rt)
            return null;
        var rect = rt.rect;
        return new
        {
            anchorMin = V(rt.anchorMin),
            anchorMax = V(rt.anchorMax),
            pivot = V(rt.pivot),
            anchoredPosition = V(rt.anchoredPosition),
            sizeDelta = V(rt.sizeDelta),
            offsetMin = V(rt.offsetMin),
            offsetMax = V(rt.offsetMax),
            rect = new[]
            {
                rect.x,
                rect.y,
                rect.width,
                rect.height
            }
        };
    }

    static object ImageDescriptor(GameObject go)
    {
        var img = go.GetComponent<Image>();
        var raw = go.GetComponent<RawImage>();
        if (img)
        {
            var sprite = img.overrideSprite ? img.overrideSprite : img.sprite;
            return new
            {
                type = img.type.ToString(),
                enabled = img.enabled,
                spriteTexture = sprite ? Tex(sprite.texture) : "",
                spriteSource = sprite ? UnityEditor.AssetDatabase.GetAssetPath(sprite) : "",
                uv = sprite ? V(DataUtility.GetOuterUV(sprite)) : new[]
                {
                    0f,
                    0f,
                    1f,
                    1f
                },
                color = C(img.color),
                preserveAspect = img.preserveAspect,
                pixelsPerUnit = img.pixelsPerUnit,
                spriteSize = sprite ? new[]
                {
                    sprite.rect.width,
                    sprite.rect.height
                }

                : new[]
                {
                    0f,
                    0f
                },
                border = sprite ? V(sprite.border) : new[]
                {
                    0f,
                    0f,
                    0f,
                    0f
                },
                fill = img.fillAmount
            };
        }

        if (raw)
        {
            var uv = raw.uvRect;
            return new
            {
                type = "RawImage",
                enabled = raw.enabled,
                spriteTexture = Tex(raw.texture),
                spriteSource = UnityEditor.AssetDatabase.GetAssetPath(raw.texture),
                uv = new[]
                {
                    uv.xMin,
                    uv.yMin,
                    uv.xMax,
                    uv.yMax
                },
                color = C(raw.color),
                preserveAspect = false,
                pixelsPerUnit = 1f,
                spriteSize = raw.texture ? new[]
                {
                    (float)raw.texture.width,
                    (float)raw.texture.height
                }

                : new[]
                {
                    0f,
                    0f
                },
                border = new[]
                {
                    0f,
                    0f,
                    0f,
                    0f
                },
                fill = 1f
            };
        }

        return null;
    }

    static object CanvasDescriptor(GameObject go, List<Transform> nodes)
    {
        var c = go.GetComponent<Canvas>();
        if (!c)
            return null;
        var s = go.GetComponent<CanvasScaler>();
        return new
        {
            mode = c.renderMode.ToString(),
            enabled = c.enabled,
            worldCamera = c.worldCamera ? nodes.IndexOf(c.worldCamera.transform) : -1,
            sortingOrder = c.sortingOrder,
            planeDistance = c.planeDistance,
            scaleFactor = c.scaleFactor,
            scaler = s ? new
            {
                mode = s.uiScaleMode.ToString(),
                referenceResolution = V(s.referenceResolution),
                match = s.matchWidthOrHeight,
                screenMatchMode = s.screenMatchMode.ToString()
            }

            : null
        };
    }

    sealed class OverlayCapture : IDisposable
    {
        readonly List<Canvas> touched = new List<Canvas>();
        readonly List<Camera> oldCamera = new List<Camera>();
        readonly List<float> distance = new List<float>();
        public OverlayCapture(Camera cam, List<string> warnings)
        {
            foreach (var canvas in UnityEngine.Object.FindObjectsOfType<Canvas>().Where(c => c.enabled && c.isRootCanvas && c.renderMode == RenderMode.ScreenSpaceOverlay))
            {
                touched.Add(canvas);
                oldCamera.Add(canvas.worldCamera);
                distance.Add(canvas.planeDistance);
                canvas.renderMode = RenderMode.ScreenSpaceCamera;
                canvas.worldCamera = cam;
                canvas.planeDistance = Mathf.Max(cam.nearClipPlane + .05f, .1f);
            }

            if (touched.Count > 0)
            {
                Canvas.ForceUpdateCanvases();
                warnings.Add("Screen-space overlays were temporarily rendered by the capture camera at the reference resolution.");
            }
        }

        public void Dispose()
        {
            for (int i = 0; i < touched.Count; i++)
            {
                var c = touched[i];
                c.worldCamera = oldCamera[i];
                c.planeDistance = distance[i];
                c.renderMode = RenderMode.ScreenSpaceOverlay;
            }

            if (touched.Count > 0)
                Canvas.ForceUpdateCanvases();
        }
    }
}
