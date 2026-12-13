import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { trackMatomoPageView } from "../../utils/matomo";

/** Sends SPA route page views to Matomo without rendering DOM elements. */
export function MatomoTracker() {
  const location = useLocation();

  useEffect(() => {
    trackMatomoPageView(location.pathname);
  }, [location.pathname]);

  return null;
}
