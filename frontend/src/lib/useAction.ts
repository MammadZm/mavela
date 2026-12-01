import { useCallback, useState } from "react";
import { errMsg } from "./api";

/** اجرای یک عملیات async با وضعیت busy / error / ok */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const run = useCallback(
    async (fn: () => Promise<unknown>, successMsg?: string): Promise<boolean> => {
      setBusy(true);
      setError(null);
      setOk(null);
      try {
        await fn();
        if (successMsg) setOk(successMsg);
        return true;
      } catch (e) {
        setError(errMsg(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    []
  );

  return { busy, error, ok, run, setError, setOk };
}
