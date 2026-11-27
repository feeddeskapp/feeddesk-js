export interface ParsedUserAgent {
  os: string;
  osVersion?: string;
  browser: string;
  browserVersion?: string;
  device: 'desktop' | 'mobile' | 'tablet';
  deviceModel?: string;
}

const version = (v: string | undefined) => (v ? v.replace(/_/g, '.') : undefined);

export function parseUserAgent(ua: string, maxTouchPoints = 0): ParsedUserAgent {
  let os = 'Unknown';
  let osVersion: string | undefined;
  let device: ParsedUserAgent['device'] = 'desktop';
  let deviceModel: string | undefined;
  let m: RegExpMatchArray | null;

  if ((m = ua.match(/(iPhone|iPad|iPod).*? OS (\d+[_.\d]*)/))) {
    os = m[1] === 'iPad' ? 'iPadOS' : 'iOS';
    osVersion = version(m[2]);
    deviceModel = m[1];
    device = m[1] === 'iPad' ? 'tablet' : 'mobile';
  } else if ((m = ua.match(/Android (\d+[.\d]*)/))) {
    os = 'Android';
    osVersion = m[1];
    device = /Mobile/.test(ua) ? 'mobile' : 'tablet';
    const model = ua.match(/Android [^;)]*;\s*([^;)]+?)(?:\s+Build\/[^;)]*)?\)/);
    if (model?.[1] && model[1] !== 'K' && !/^wv$/.test(model[1])) deviceModel = model[1].trim();
  } else if ((m = ua.match(/Windows NT (\d+\.\d+)/))) {
    os = 'Windows';
    osVersion = m[1] === '10.0' ? '10/11' : m[1];
    deviceModel = 'PC';
  } else if ((m = ua.match(/Mac OS X (\d+[_.\d]*)/))) {
    if (maxTouchPoints > 1) {
      os = 'iPadOS';
      device = 'tablet';
      deviceModel = 'iPad';
    } else {
      os = 'macOS';
      deviceModel = 'Mac';
    }
    osVersion = version(m[1]);
  } else if (/CrOS/.test(ua)) {
    os = 'ChromeOS';
  } else if (/Linux/.test(ua)) {
    os = 'Linux';
  }

  const browsers: Array<[string, RegExp]> = [
    ['Edge', /Edg(?:e|A|iOS)?\/([\d.]+)/],
    ['Opera', /(?:OPR|Opera)\/([\d.]+)/],
    ['Samsung Internet', /SamsungBrowser\/([\d.]+)/],
    ['Firefox', /(?:Firefox|FxiOS)\/([\d.]+)/],
    ['Chrome', /(?:Chrome|CriOS)\/([\d.]+)/],
    ['Safari', /Version\/([\d.]+).*Safari/],
  ];
  let browser = 'Unknown';
  let browserVersion: string | undefined;
  for (const [name, re] of browsers) {
    const b = ua.match(re);
    if (b) {
      browser = name;
      browserVersion = b[1];
      break;
    }
  }

  const parsed: ParsedUserAgent = { os, browser, device };
  if (osVersion) parsed.osVersion = osVersion;
  if (browserVersion) parsed.browserVersion = browserVersion;
  if (deviceModel) parsed.deviceModel = deviceModel;
  return parsed;
}
