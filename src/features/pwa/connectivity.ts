// A browser can report an active network even when the origin is unreachable.
// The worker adds this timing entry only to its offline HTML fallback.
export function startedOffline() {
  const [navigation] = performance.getEntriesByType(
    "navigation",
  ) as PerformanceNavigationTiming[];
  return (
    !navigator.onLine ||
    Boolean(
      navigation?.serverTiming?.some(
        (entry) => entry.name === "semigap-offline",
      ),
    )
  );
}
