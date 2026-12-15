import { useEffect, useState } from "react";
import { subscribeToBenchmarkCases } from "@/lib/db/lab";
import type { StoredBenchmarkCase } from "@/lib/types";

export function useLabBenchmarks() {
  const [cases, setCases] = useState<StoredBenchmarkCase[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    return subscribeToBenchmarkCases(
      (rows) => {
        setCases(rows);
        setIsLoading(false);
      },
      () => {
        setIsLoading(false);
      }
    );
  }, []);

  return { cases, isLoading };
}
