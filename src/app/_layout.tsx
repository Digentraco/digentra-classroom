import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { EnterpriseRouteGuard } from "@/components/EnterpriseRouteGuard";
import { EnterpriseClerkProvider } from "@/features/enterprise/EnterpriseClerkProvider";
import { colors } from "@/theme/colors";

export default function RootLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <EnterpriseClerkProvider>
        <EnterpriseRouteGuard>
          <Stack
            screenOptions={{
              headerStyle: {
                backgroundColor: colors.background
              },
              headerShadowVisible: false,
              headerTintColor: colors.text,
              headerTitleStyle: {
                fontWeight: "800"
              },
              contentStyle: {
                backgroundColor: colors.background
              }
            }}
          >
            <Stack.Screen name="index" options={{ title: "Home" }} />
            <Stack.Screen name="create" options={{ title: "Create Resource" }} />
            <Stack.Screen
              name="generating"
              options={{ title: "Generating", gestureEnabled: false }}
            />
            <Stack.Screen name="preview" options={{ title: "Preview" }} />
            <Stack.Screen name="assign-resource" options={{ title: "Assign Resource" }} />
            <Stack.Screen name="assignments" options={{ title: "Assignments" }} />
            <Stack.Screen name="history" options={{ title: "History" }} />
            <Stack.Screen name="settings" options={{ title: "Settings" }} />
            <Stack.Screen name="workspace" options={{ title: "Workspace" }} />
            <Stack.Screen name="sso-callback" options={{ title: "SSO Callback" }} />
            <Stack.Screen name="school" options={{ title: "School Console" }} />
            <Stack.Screen name="district-launch" options={{ title: "District Launch" }} />
            <Stack.Screen name="admin-center" options={{ title: "Admin Center" }} />
            <Stack.Screen name="ai-operations" options={{ title: "AI Operations" }} />
            <Stack.Screen name="implementation" options={{ title: "Implementation" }} />
            <Stack.Screen name="organizations" options={{ title: "Organizations" }} />
            <Stack.Screen name="roster" options={{ title: "Roster" }} />
            <Stack.Screen name="compliance" options={{ title: "Compliance" }} />
            <Stack.Screen name="data-governance" options={{ title: "Data Governance" }} />
            <Stack.Screen name="billing" options={{ title: "Billing" }} />
            <Stack.Screen name="access-control" options={{ title: "Access Control" }} />
            <Stack.Screen name="branding" options={{ title: "Branding" }} />
            <Stack.Screen name="security" options={{ title: "Security" }} />
            <Stack.Screen name="student" options={{ title: "Student Mode" }} />
            <Stack.Screen name="approvals" options={{ title: "Approvals" }} />
            <Stack.Screen name="analytics" options={{ title: "Analytics" }} />
            <Stack.Screen name="reports" options={{ title: "Reports" }} />
            <Stack.Screen name="templates" options={{ title: "Templates" }} />
            <Stack.Screen name="standards" options={{ title: "Standards" }} />
            <Stack.Screen name="import-material" options={{ title: "Source Import" }} />
          </Stack>
        </EnterpriseRouteGuard>
      </EnterpriseClerkProvider>
    </>
  );
}
