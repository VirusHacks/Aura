/** Which website the 3D tab shows: the one the current API server names, else the production site. */
import Constants from "expo-constants";
import { useEffect, useState } from "react";
import { webBase } from "@/lib/web3d";
import { api, useSettings } from "./app";

export const PRODUCTION_WEB = (Constants.expoConfig?.extra?.webUrl as string | undefined) ?? "https://bmad7lp4cp7i3yxud5igrpmmlm0oosbf.lambda-url.ap-south-1.on.aws";

/** The website base URL, or null while it is being looked up. */
export function useWebBase(): string | null {
  const apiUrl = useSettings((s) => s.apiUrl);
  const [found, setFound] = useState<{ apiUrl: string; base: string } | null>(null);
  useEffect(() => {
    let live = true;
    api
      .clientConfig()
      .then((cfg) => live && setFound({ apiUrl, base: webBase(cfg.webUrl, PRODUCTION_WEB) }))
      .catch(() => live && setFound({ apiUrl, base: PRODUCTION_WEB }));
    return () => {
      live = false;
    };
  }, [apiUrl]);
  return found?.apiUrl === apiUrl ? found.base : null;
}
