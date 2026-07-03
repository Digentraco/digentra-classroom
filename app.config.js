const appJson = require("./app.json");

const clerkExpoPlugin = "@clerk/expo";
const clerkGooglePublicEnvKeys = [
  "EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID",
  "EXPO_PUBLIC_CLERK_GOOGLE_IOS_CLIENT_ID",
  "EXPO_PUBLIC_CLERK_GOOGLE_ANDROID_CLIENT_ID",
  "EXPO_PUBLIC_CLERK_GOOGLE_IOS_URL_SCHEME"
];

const mobileIdentities = {
  development: {
    androidPackage: "com.digentra.classroom.dev",
    appScheme: "digentraclassroomdev",
    iosBundleIdentifier: "com.digentra.classroom.dev",
    name: "Digentra Classroom Dev",
    secureStoreKeychainService: "digentra.enterprise.session.development.v1",
    variant: "development"
  },
  preview: {
    androidPackage: "com.digentra.classroom.preview",
    appScheme: "digentraclassroompreview",
    iosBundleIdentifier: "com.digentra.classroom.preview",
    name: "Digentra Classroom Preview",
    secureStoreKeychainService: "digentra.enterprise.session.preview.v1",
    variant: "preview"
  },
  production: {
    androidPackage: "com.digentra.classroom",
    appScheme: "digentraclassroom",
    iosBundleIdentifier: "com.digentra.classroom",
    name: "Digentra Classroom",
    secureStoreKeychainService: "digentra.enterprise.session.production.v1",
    variant: "production"
  }
};

function normalizedVariantSignal(value) {
  const normalized = String(value ?? "").trim().toLowerCase();

  if (normalized === "production") {
    return "production";
  }

  if (["preview", "staging"].includes(normalized)) {
    return "preview";
  }

  if (["development", "dev", "test"].includes(normalized)) {
    return "development";
  }

  return "";
}

function resolveMobileAppIdentity(profile) {
  const variant =
    normalizedVariantSignal(profile) ||
    normalizedVariantSignal(process.env.EXPO_PUBLIC_MOBILE_APP_VARIANT) ||
    normalizedVariantSignal(process.env.EAS_BUILD_PROFILE) ||
    normalizedVariantSignal(process.env.APP_ENV) ||
    normalizedVariantSignal(process.env.NODE_ENV) ||
    "development";

  return mobileIdentities[variant] ?? mobileIdentities.development;
}

function pluginName(plugin) {
  return Array.isArray(plugin) ? plugin[0] : plugin;
}

function withClerkExpoPlugin(plugins = []) {
  if (plugins.some((plugin) => pluginName(plugin) === clerkExpoPlugin)) {
    return plugins;
  }

  return [...plugins, clerkExpoPlugin];
}

function clerkGoogleOAuthExtra() {
  return Object.fromEntries(
    clerkGooglePublicEnvKeys
      .map((key) => [key, process.env[key]?.trim()])
      .filter(([, value]) => Boolean(value))
  );
}

function buildExpoConfig(context = {}) {
  const identity = resolveMobileAppIdentity(context.profile);
  const baseConfig = JSON.parse(JSON.stringify(context.config ?? appJson.expo));
  const publicAppName = process.env.EXPO_PUBLIC_APP_NAME?.trim();

  return {
    ...baseConfig,
    name: publicAppName || identity.name,
    scheme: identity.appScheme,
    plugins: withClerkExpoPlugin(baseConfig.plugins),
    android: {
      ...baseConfig.android,
      package: identity.androidPackage
    },
    extra: {
      ...baseConfig.extra,
      ...clerkGoogleOAuthExtra(),
      enterprise: {
        ...baseConfig.extra?.enterprise,
        mobileIdentity: {
          androidPackage: identity.androidPackage,
          appScheme: identity.appScheme,
          iosBundleIdentifier: identity.iosBundleIdentifier,
          secureStoreKeychainService: identity.secureStoreKeychainService,
          variant: identity.variant
        }
      }
    },
    ios: {
      ...baseConfig.ios,
      bundleIdentifier: identity.iosBundleIdentifier
    }
  };
}

buildExpoConfig.resolveMobileAppIdentity = resolveMobileAppIdentity;
buildExpoConfig.mobileIdentities = mobileIdentities;

module.exports = buildExpoConfig;
