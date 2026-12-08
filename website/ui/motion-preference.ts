export const motionPreferenceKey = "gamedev-ui-motion";

// Also embedded in the document head so saved preferences apply before the first paint.
export function readMotionPause(key: string) {
  try {
    return localStorage.getItem(key) === "off";
  } catch {
    return false;
  }
}
