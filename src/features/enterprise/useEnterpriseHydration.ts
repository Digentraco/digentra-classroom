import { useEffect } from "react";
import { useEnterpriseStore } from "./enterpriseStore";

export function useEnterpriseHydration() {
  const hasHydrated = useEnterpriseStore((state) => state.hasHydrated);
  const hydrate = useEnterpriseStore((state) => state.hydrate);

  useEffect(() => {
    if (!hasHydrated) {
      void hydrate();
    }
  }, [hasHydrated, hydrate]);
}
