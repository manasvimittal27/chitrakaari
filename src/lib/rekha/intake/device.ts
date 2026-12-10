export type DeviceClass = "low" | "mid" | "high";

/**
 * Rough device class from what the browser exposes. Logged with intake timings so slow runs can
 * be understood without fingerprinting (no model names, no user agent).
 */
export function deviceClass(info: { cores?: number; memoryGb?: number }): DeviceClass {
  const cores = info.cores ?? 4;
  const mem = info.memoryGb ?? 4;
  if (cores <= 4 || mem <= 2) return "low";
  if (cores >= 8 && mem >= 8) return "high";
  return "mid";
}

export function currentDeviceClass(): DeviceClass {
  if (typeof navigator === "undefined") return "mid";
  const nav = navigator as Navigator & { deviceMemory?: number };
  return deviceClass({ cores: nav.hardwareConcurrency, memoryGb: nav.deviceMemory });
}
