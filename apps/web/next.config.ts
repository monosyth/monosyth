import type { NextConfig } from "next";

// App Hosting forwards the visitor's domain in X-Forwarded-Host; direct
// local requests use Host. Match either so the same routes work in both places.
function domainMatches(domain: string) {
  return [
    { type: "host" as const, value: domain },
    { type: "header" as const, key: "x-forwarded-host", value: domain },
  ];
}

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/weather/field-listen/index.html": ["./src/private/weather/field-listen/index.html"],
  },
  async redirects() {
    return [
      // The bag studio moved out of the private area. Browsers carry the #bag and #open parts along.
      { source: "/app/bag-studio", destination: "/bag-studio", permanent: false },
      // Facebook keeps an old preview of /bags that sends Messenger taps to the homepage. Share /bag-studio instead.
      { source: "/bags", destination: "/bag-studio", permanent: false },
      ...domainMatches("www\\.vtmultifamily\\.com").map(match => ({
      source: "/:path*",
      has: [match],
      destination: "https://vtmultifamily.com/:path*",
      permanent: true,
    }))];
  },
  async rewrites() {
    return {
      beforeFiles: [
        // VT pages now publish independently to Firebase Hosting. These
        // external rewrites keep the Monosyth folder URLs stable.
        {
          source: "/vtmultifamily",
          destination: "https://vtmultifamily-monosyth.firebaseapp.com/",
        },
        {
          source: "/vtmultifamily/michellehebert",
          destination: "https://vtmultifamily-monosyth.firebaseapp.com/michellehebert",
        },
        {
          source: "/vtmultifamily/:path*",
          destination: "https://vtmultifamily-monosyth.firebaseapp.com/vtmultifamily/:path*",
        },
        // Until the custom domain moves directly to Hosting, proxy its
        // existing App Hosting entry point to the same independent site.
        ...domainMatches("vtmultifamily\\.com").map(match => ({
          source: "/michellehebert",
          has: [match],
          destination: "https://vtmultifamily-monosyth.firebaseapp.com/michellehebert",
        })),
        ...domainMatches("vtmultifamily\\.com").map(match => ({
          source: "/:path((?!vtmultifamily(?:/|$)).+)",
          has: [match],
          destination: "https://vtmultifamily-monosyth.firebaseapp.com/vtmultifamily/:path",
        })),
        ...domainMatches("vtmultifamily\\.com").map(match => ({
          source: "/",
          has: [match],
          destination: "https://vtmultifamily-monosyth.firebaseapp.com/",
        })),
        {
          source: "/vtmultifamily",
          destination: "/vtmultifamily/index.html",
        },
        {
          source: "/vtmultifamily/michellehebert",
          destination: "/vtmultifamily/michellehebert/index.html",
        },
      ],
    };
  },
  async headers() {
    return [{
      // Named by their contents, so a changed font always has a new address.
      source: "/fonts/:file*.woff2",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    }, {
      source: "/dallas-and-scott/:path*",
      headers: [
        { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive, noimageindex" },
        { key: "Referrer-Policy", value: "no-referrer" },
      ],
    }, {
      source: "/kitchen",
      headers: [
        { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive, noimageindex" },
      ],
    }, {
      source: "/shop/order",
      headers: [
        { key: "Cache-Control", value: "private, no-store, max-age=0" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
      ],
    }];
  },
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
