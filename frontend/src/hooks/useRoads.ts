import { useCallback, useEffect, useMemo, useState } from "react";
import type { ApiErrorInfo, RoadCollection } from "../api/types";
import { apiClient, errorInfo, isAbortError, type ApiClient } from "../api/client";
import { buildRoadIndex } from "../lib/roads";

export function useRoads(
  graphId: string | null | undefined,
  api: ApiClient = apiClient,
) {
  const [collection, setCollection] = useState<RoadCollection | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiErrorInfo | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setLoading(true);
    api
      .getRoads(controller.signal)
      .then((roads) => {
        if (!cancelled) {
          setCollection(roads);
          setError(null);
          setLoading(false);
        }
      })
      .catch((cause) => {
        if (!cancelled && !isAbortError(cause)) {
          setError(errorInfo(cause));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [api, graphId, attempt]);

  const retry = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  const index = useMemo(() => buildRoadIndex(collection), [collection]);

  return { collection, index, loading, error, retry };
}
