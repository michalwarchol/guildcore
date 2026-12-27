export type DeviceKind = 'desktop' | 'mobile';

export type DeviceDescription = {
  label: string;
  kind: DeviceKind;
};

const BROWSERS: [RegExp, string][] = [
  [/\bElectron\//, 'Guildcore Desktop'],
  [/\bEdg(?:e|A|iOS)?\//, 'Edge'],
  [/\b(?:OPR|Opera)\//, 'Opera'],
  [/\bSamsungBrowser\//, 'Samsung Internet'],
  [/\b(?:Firefox|FxiOS)\//, 'Firefox'],
  [/\b(?:Chrome|CriOS|Chromium)\//, 'Chrome'],
  [/\bVersion\/[\d.]+.*Safari\//, 'Safari'],
];

const SYSTEMS: [RegExp, string][] = [
  [/\b(?:iPhone|iPod)\b/, 'iOS'],
  [/\biPad\b/, 'iPadOS'],
  [/\bAndroid\b/, 'Android'],
  [/\bCrOS\b/, 'ChromeOS'],
  [/\bWindows\b/, 'Windows'],
  [/\bMac OS X\b|\bMacintosh\b/, 'macOS'],
  [/\bLinux\b/, 'Linux'],
];

/** Turns a User-Agent header into a short label such as "Firefox on Linux". */
export function describeUserAgent(userAgent: string | null): DeviceDescription {
  if (!userAgent) {
    return { label: 'Unknown device', kind: 'desktop' };
  }
  const browser = BROWSERS.find(([pattern]) => pattern.test(userAgent))?.[1];
  const system = SYSTEMS.find(([pattern]) => pattern.test(userAgent))?.[1];
  const kind: DeviceKind = /\bMobi|\biPhone\b|\biPad\b|\bAndroid\b/.test(
    userAgent,
  )
    ? 'mobile'
    : 'desktop';
  if (browser && system) {
    return { label: `${browser} on ${system}`, kind };
  }
  return { label: browser ?? system ?? 'Unknown device', kind };
}
