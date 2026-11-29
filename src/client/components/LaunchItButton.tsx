import { services } from "../services";
import { useStore, type Result } from "../store";

/** Hand a finished app or website to Launch Studio on floor 2. */
export function LaunchItButton({ what, context }: { r?: Result; what: string; context: string }) {
  const running = useStore((s) => s.running);
  const quota = useStore((s) => s.quota);
  const left = quota?.owner ? 1 : quota ? Math.max(0, (quota.limits.launch ?? 1) - (quota.used.launch ?? 0)) : 1;
  return (
    <div className="result-actions">
      <button
        type="button"
        className="btn small"
        disabled={running || left <= 0}
        title={left > 0 ? "Launch Studio on floor 2 writes the launch plan, brand, SEO, a month of posts, ads, emails, a press release and the metrics" : "Today's launch kit is used"}
        onClick={() => void services.docs?.launch(`Launch ${what}`.slice(0, 1500), context)}
      >
        🚀 Launch it
      </button>
    </div>
  );
}
