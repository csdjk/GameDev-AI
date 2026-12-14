import { DataTexture, FloatType, RGBAFormat, Vector3, type BufferAttribute } from "three";

// Each group of 20 surface anchors has 14 attached points, 5 motes and 1 spark.
// Only the latter six need history. Two RGBA texels per particle hold the
// release position + time and the surface velocity + local sweep coordinate.
export const cloudPointCount = 48000;
export const sparks = cloudPointCount / 20;
export const motes = sparks * 5;
export const moteLife = 3.6, sparkLife = .92;
// 7417 * 7753 = 1 modulo both pool sizes. Keep surface samples scattered
// while writes in the two lifetime rings stay contiguous.
const anchorStride = 7417;
export const slotStride = 7753;
const rowSize = 120;

export function createCloudEmission() {
  const data = new Float32Array((motes + sparks) * 8);
  const texture = new DataTexture(data, rowSize * 2, (motes + sparks) / rowSize, RGBAFormat, FloatType);
  let fullUpload = true;
  texture.onUpdate = () => { fullUpload = false; };
  const previous = new Float32Array(cloudPointCount * 3);
  const position = new Vector3(), velocity = new Vector3();
  let lastTime = NaN, lastYaw = 0;

  function update(time: number, yaw: number, origin: Vector3, span: number, points: BufferAttribute) {
    const dt = time - lastTime;
    const restart = !Number.isFinite(dt) || dt < 0 || dt > .25;
    const turn = Math.atan2(Math.sin(yaw - lastYaw), Math.cos(yaw - lastYaw));
    const current = points.array;
    function emit(count: number, lifetime: number, spark: boolean) {
      const rate = count / lifetime;
      const end = Math.floor(time * rate);
      const start = restart ? end - count : Math.floor(lastTime * rate);
      let nextRange = start + 1;
      for (let serial = start + 1; serial <= end; serial++) {
        const slot = (serial % count + count) % count;
        const sample = slot * anchorStride % count;
        const anchor = spark ? sample * 20 + 5 : Math.floor(sample / 5) * 20 + sample % 5;
        const index = anchor * 3;
        const birth = serial / rate;
        position.fromArray(current, index);
        velocity.set(0, 0, 0);
        let angle = yaw;
        if (!restart) {
          // Interpolate the actual arc, even when a single frame spans a fast
          // flick. Bone deformation and angular velocity both contribute.
          const fraction = Math.min(1, Math.max(0, (birth - lastTime) / dt));
          velocity.fromArray(previous, index);
          position.lerp(velocity, 1 - fraction);
          velocity.set(current[index] - previous[index], current[index + 1] - previous[index + 1],
            current[index + 2] - previous[index + 2]);
          angle = lastYaw + turn * fraction;
        }
        position.add(origin);
        const offset = (slot + (spark ? motes : 0)) * 8;
        // Three.js texture ranges cannot cross scanlines or the ring boundary.
        if (!fullUpload && serial === nextRange) {
          const batch = Math.min(rowSize - slot % rowSize, end - serial + 1);
          texture.addUpdateRange(offset, batch * 8);
          nextRange += batch;
        }
        const c = Math.cos(angle), s = Math.sin(angle);
        data[offset] = c * position.x + s * position.z;
        data[offset + 1] = position.y;
        data[offset + 2] = c * position.z - s * position.x;
        data[offset + 3] = birth;
        if (!restart) {
          velocity.x += turn * position.z;
          velocity.z -= turn * position.x;
          velocity.multiplyScalar(1 / dt).clampLength(0, 3.5 * span);
        }
        data[offset + 4] = c * velocity.x + s * velocity.z;
        data[offset + 5] = velocity.y;
        data[offset + 6] = c * velocity.z - s * velocity.x;
        data[offset + 7] = (position.y - .5 * position.x) / span;
      }
    }
    if (restart || dt > 0) {
      if (restart) {
        texture.clearUpdateRanges();
        fullUpload = true;
      }
      emit(motes, moteLife, false);
      emit(sparks, sparkLife, true);
      texture.needsUpdate = true;
    }
    // A paused drag moves only the source. Resuming must not replay that motion.
    previous.set(current);
    lastTime = time;
    lastYaw = yaw;
  }
  return {
    texture, update,
    reset() { lastTime = NaN; },
    dispose() { texture.dispose(); },
  };
}
