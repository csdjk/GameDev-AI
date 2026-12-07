using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

public static partial class UnitySceneExport
{
    static float[] Coeff(SphericalHarmonicsL2 s)
    {
        var values = new float[27];
        for (int i = 0; i < 9; i++)
            for (int c = 0; c < 3; c++)
                values[i * 3 + c] = s[c, i];
        return values;
    }

    static object Lighting()
    {
        var lightmaps = LightmapSettings.lightmaps.Select(m => new { color = Tex(m.lightmapColor), direction = Tex(m.lightmapDir), shadow = Tex(m.shadowMask) }).ToArray();
        var probes = LightmapSettings.lightProbes;
        return new
        {
            mode = LightmapSettings.lightmapsMode.ToString(),
            lightmaps,
            probePositions = probes ? probes.positions.Select(V).ToArray() : null,
            probeCoefficients = probes ? probes.bakedProbes.Select(Coeff).ToArray() : null
        };
    }

    static object Reflection(ReflectionProbe p)
    {
        if (!p)
            return null;
        var texture = p.mode == ReflectionProbeMode.Custom ? p.customBakedTexture : p.bakedTexture;
        return new
        {
            center = V(p.center),
            size = V(p.size),
            mode = p.mode.ToString(),
            boxProjection = p.boxProjection,
            importance = p.importance,
            texture = Tex(texture),
            intensity = p.intensity,
            blend = p.blendDistance,
            enabled = p.enabled
        };
    }

    static object BakedRenderer(Renderer r, List<Transform> ns)
    {
        if (!r)
            return null;
        var list = new List<ReflectionProbeBlendInfo>();
        r.GetClosestReflectionProbes(list);
        float[] shadow = null;
        if (LightmapSettings.lightProbes && LightmapSettings.lightProbes.count > 0 && r.lightProbeUsage != LightProbeUsage.Off)
        {
            SphericalHarmonicsL2 probe;
            LightProbes.GetInterpolatedProbe(r.probeAnchor ? r.probeAnchor.position : r.bounds.center, r, out probe);
            shadow = Coeff(probe);
        }

        return new
        {
            lightmap = r.lightmapIndex,
            scaleOffset = V(r.lightmapScaleOffset),
            probe = shadow,
            probeUsage = r.lightProbeUsage.ToString(),
            reflections = list.Where(info => info.probe).Select(info => new { node = ns.IndexOf(info.probe.transform), weight = info.weight }).Where(info => info.node >= 0).ToArray()
        };
    }

    static object Curve(ParticleSystem.MinMaxCurve v)
    {
        var lo = new List<float>();
        var hi = new List<float>();
        for (int i = 0; i <= 8; i++)
        {
            float t = i / 8f;
            lo.Add(v.Evaluate(t, 0));
            hi.Add(v.Evaluate(t, 1));
        }

        return new
        {
            mode = v.mode.ToString(),
            lo,
            hi
        };
    }

    static object Gradient(ParticleSystem.MinMaxGradient v)
    {
        var lo = new List<float[]>();
        var hi = new List<float[]>();
        for (int i = 0; i <= 8; i++)
        {
            float t = i / 8f;
            lo.Add(C(v.Evaluate(t, 0)));
            hi.Add(C(v.Evaluate(t, 1)));
        }

        return new
        {
            lo,
            hi
        };
    }

    static object Particles(ParticleSystem sys)
    {
        if (!sys)
            return null;
        var m = sys.main;
        var em = sys.emission;
        var shape = sys.shape;
        var vel = sys.velocityOverLifetime;
        var col = sys.colorOverLifetime;
        var size = sys.sizeOverLifetime;
        var r = sys.GetComponent<ParticleSystemRenderer>();
        var bursts = new ParticleSystem.Burst[em.burstCount];
        em.GetBursts(bursts);
        return new
        {
            name = sys.name,
            max = m.maxParticles,
            duration = m.duration,
            loop = m.loop,
            playOnAwake = m.playOnAwake,
            space = m.simulationSpace.ToString(),
            seed = sys.randomSeed,
            speed = m.simulationSpeed,
            delay = Curve(m.startDelay),
            lifetime = Curve(m.startLifetime),
            startSpeed = Curve(m.startSpeed),
            startSize = Curve(m.startSize),
            startRotation = Curve(m.startRotation),
            startColor = Gradient(m.startColor),
            gravity = Curve(m.gravityModifier),
            emission = em.enabled,
            rate = Curve(em.rateOverTime),
            rateDistance = Curve(em.rateOverDistance),
            bursts = bursts.Select(b => new { time = b.time, count = Curve(b.count), cycles = b.cycleCount, interval = b.repeatInterval, probability = b.probability }).ToArray(),
            shape = shape.enabled ? new
            {
                type = shape.shapeType.ToString(),
                radius = shape.radius,
                angle = shape.angle,
                arc = shape.arc,
                position = V(shape.position),
                rotation = V(shape.rotation),
                scale = V(shape.scale)
            }

            : null,
            velocity = vel.enabled ? new
            {
                x = Curve(vel.x),
                y = Curve(vel.y),
                z = Curve(vel.z),
                space = vel.space.ToString()
            }

            : null,
            lifeColor = col.enabled ? Gradient(col.color) : null,
            lifeSize = size.enabled ? Curve(size.size) : null,
            renderMode = r ? r.renderMode.ToString() : "",
            alignment = r ? r.alignment.ToString() : ""
        };
    }
}
