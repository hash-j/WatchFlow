export type InstallPlatform =
  | "standalone"
  | "ios-safari"
  | "ios-needs-safari"
  | "android-in-app"
  | "prompt-capable";

export type PlatformSignals = {
  userAgent: string;
  /** True when the page is already running as an installed app. */
  standalone: boolean;
  /** Disambiguates iPadOS, which reports a desktop user agent. */
  maxTouchPoints: number;
};

/**
 * Decides which install instruction a visitor can actually follow.
 *
 * Kept pure and separate from the component so it can be checked against
 * real user-agent strings — this is exactly the kind of logic that breaks
 * silently and is never noticed until someone says "it doesn't work on my
 * phone".
 *
 * The case that matters is the in-app browser. A link shared in WhatsApp
 * opens in that app's own WebView, which cannot add anything to the home
 * screen. Telling such a visitor to "tap Share in Safari" is advice they
 * cannot act on, and it reads to them as the app being broken on iPhone.
 */
export function resolveInstallPlatform(
  signals: PlatformSignals,
): InstallPlatform {
  if (signals.standalone) return "standalone";

  const ua = signals.userAgent;
  const isIos =
    /iPhone|iPad|iPod/.test(ua) ||
    (/Macintosh/.test(ua) && signals.maxTouchPoints > 1);

  if (isIos) {
    // Genuine Safari carries BOTH a `Version/` and a `Safari/` token. An
    // in-app WKWebView carries neither; the third-party iOS browsers all
    // announce themselves with their own token. Only Safari can be relied
    // on for Add to Home Screen.
    const isThirdParty = /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
    const isRealSafari =
      /Safari\//.test(ua) && /Version\//.test(ua) && !isThirdParty;
    return isRealSafari ? "ios-safari" : "ios-needs-safari";
  }

  // Android in-app browsers are WebViews and never fire the install prompt.
  // `; wv)` is the WebView marker; the app tokens cover those that omit it.
  if (/Android/.test(ua) && (/;\s*wv\)/.test(ua) || /FBAN|FBAV|Instagram|Line\//.test(ua))) {
    return "android-in-app";
  }

  return "prompt-capable";
}
