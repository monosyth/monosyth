/**
 * Google refuses to sign anyone in inside the browsers built into Messenger, Instagram and similar apps.
 * Returns which real browser to send the person to, or null when this one is fine.
 */
export function inAppBrowser(userAgent: string): "ios" | "android" | null {
  const ios = /iPhone|iPad|iPod/.test(userAgent), android = /Android/.test(userAgent);
  if (!ios && !android) return null;
  const app = /FBAN|FBAV|FB_IAB|FBIOS|MessengerForiOS|Instagram|Line\/|MicroMessenger|Snapchat|TikTok|musical_ly|BytedanceWebview|LinkedInApp|Pinterest\/|Twitter for|Discord|Slack/i.test(userAgent);
  const webview = android ? /; wv\)/.test(userAgent) : !/Safari\//.test(userAgent);
  return app || webview ? (ios ? "ios" : "android") : null;
}

/** An address that asks the phone to open this page in its real browser. */
export function escapeHref(kind: "ios" | "android", href: string) {
  const url = new URL(href);
  const rest = `${url.host}${url.pathname}${url.search}`;
  // Android reads an intent's settings from its last #, so the page's own hash stays in front of them.
  return kind === "ios"
    ? `x-safari-https://${rest}${url.hash}`
    : `intent://${rest}${url.hash}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url.href)};end`;
}
