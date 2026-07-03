import { PropsWithChildren } from "react";
import { Platform } from "react-native";
import { ClerkProvider } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { CLERK_PUBLISHABLE_KEY } from "@/config/appConfig";

function shouldDisableClerkProviderForQa() {
  const globalFlags = globalThis as typeof globalThis & {
    __DIGENTRA_DISABLE_CLERK_PROVIDER?: boolean;
  };

  return (
    globalFlags.__DIGENTRA_DISABLE_CLERK_PROVIDER === true ||
    process.env.EXPO_PUBLIC_DISABLE_CLERK_PROVIDER === "true"
  );
}

export function EnterpriseClerkProvider({ children }: PropsWithChildren) {
  if (shouldDisableClerkProviderForQa() || !CLERK_PUBLISHABLE_KEY) {
    return <>{children}</>;
  }

  return (
    <ClerkProvider
      publishableKey={CLERK_PUBLISHABLE_KEY}
      tokenCache={Platform.OS === "web" ? undefined : tokenCache}
    >
      {children}
    </ClerkProvider>
  );
}
