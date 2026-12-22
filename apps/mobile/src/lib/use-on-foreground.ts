import { useEffect, useEffectEvent } from "react";
import { AppState } from "react-native";

export function useOnForeground(callback: () => void): void {
  const onForeground = useEffectEvent(callback);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") onForeground();
    });
    return () => subscription.remove();
  }, []);
}
