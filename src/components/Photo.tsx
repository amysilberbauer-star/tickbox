/* eslint-disable @next/next/no-img-element */
import { cx } from "./ui";

/** A portrait photo tile with an optional label in the corner. */
export function PhotoTile({
  url,
  label,
  className,
  children,
}: {
  url?: string;
  label?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={cx("relative aspect-[3/4] overflow-hidden rounded-2xl border border-line bg-card-2", className)}>
      {url && <img src={url} alt={label ?? "Series photo"} className="absolute inset-0 h-full w-full object-cover" />}
      {label && (
        <span
          className={cx(
            "absolute left-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white/90",
            url ? "top-2" : "bottom-2",
          )}
        >
          {label}
        </span>
      )}
      {children}
    </div>
  );
}
