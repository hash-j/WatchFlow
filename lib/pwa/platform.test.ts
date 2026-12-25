import { describe, expect, it } from "vitest";

import { resolveInstallPlatform } from "./platform";

const UA = {
  iosSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  // WhatsApp, Instagram and Messenger all open links in a bare WKWebView:
  // no Version/ and no Safari/ token.
  iosInAppWebView:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  iosChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.108 Mobile/15E148 Safari/604.1",
  iosFirefox:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15",
  ipadSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  androidChrome:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
  androidWebView:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A.240205.004; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36",
  androidFacebook:
    "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 [FBAN/EMA;FBLC/en_US]",
  desktopChrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  desktopSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
};

const read = (userAgent: string, maxTouchPoints = 5, standalone = false) =>
  resolveInstallPlatform({ userAgent, maxTouchPoints, standalone });

describe("install platform detection", () => {
  it("sends an in-app browser visitor to Safari, not to a Share menu they do not have", () => {
    // The reported failure: a link shared in a WhatsApp group.
    expect(read(UA.iosInAppWebView)).toBe("ios-needs-safari");
  });

  it("treats the third-party iOS browsers as unable to install", () => {
    expect(read(UA.iosChrome)).toBe("ios-needs-safari");
    expect(read(UA.iosFirefox)).toBe("ios-needs-safari");
  });

  it("gives real Safari the Add to Home Screen steps", () => {
    expect(read(UA.iosSafari)).toBe("ios-safari");
    // iPadOS reports a desktop user agent and is only told apart by touch.
    expect(read(UA.ipadSafari, 5)).toBe("ios-safari");
  });

  it("does not mistake a desktop Mac for an iPad", () => {
    expect(read(UA.desktopSafari, 0)).toBe("prompt-capable");
  });

  it("sends Android in-app browsers to Chrome", () => {
    expect(read(UA.androidWebView)).toBe("android-in-app");
    expect(read(UA.androidFacebook)).toBe("android-in-app");
  });

  it("leaves ordinary browsers on the real install prompt", () => {
    expect(read(UA.androidChrome)).toBe("prompt-capable");
    expect(read(UA.desktopChrome, 0)).toBe("prompt-capable");
  });

  it("reports an already-installed app regardless of user agent", () => {
    expect(read(UA.iosInAppWebView, 5, true)).toBe("standalone");
    expect(read(UA.androidChrome, 5, true)).toBe("standalone");
  });
});
