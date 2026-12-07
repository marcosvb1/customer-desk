import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "./format";

/** Run a change, then reload the page's data; a failure is a toast. */
export function useAction() {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  async function run<T>(
    name: string,
    work: () => Promise<T>,
    { success }: { success?: string } = {},
  ): Promise<boolean> {
    setPending(name);
    try {
      await work();
      await router.invalidate();
      if (success) toast.success(success);
      return true;
    } catch (error) {
      toast.error(errorMessage(error));
      return false;
    } finally {
      setPending(null);
    }
  }
  return { run, pending };
}

/** Reload the page's data every `ms` while the tab is visible. */
export function usePolling(ms: number) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void router.invalidate();
    }, ms);
    return () => clearInterval(timer);
  }, [router, ms]);
}
