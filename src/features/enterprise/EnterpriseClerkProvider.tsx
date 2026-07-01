import { PropsWithChildren } from "react";
import { Platform } from "react-native";
import { ClerkProvider } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { CLERK_PUBLISHABLE_KEY } from "@/config/appConfig";

export function EnterpriseClerkProvider({ children }: PropsWithChildren) {
  if (!CLERK_PUBLISHABLE_KEY) {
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
