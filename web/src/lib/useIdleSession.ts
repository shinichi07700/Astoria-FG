import { useEffect } from "react";
import { startIdleSession } from "./idleSession";

export function useIdleSession(onExpire: () => void) {
  useEffect(() => startIdleSession(onExpire), [onExpire]);
}
