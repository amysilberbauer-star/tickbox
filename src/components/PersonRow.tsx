import Link from "next/link";
import type { Profile } from "@/lib/types";
import { Avatar } from "./ui";

export function PersonRow({ person, subtitle, right }: { person: Profile; subtitle?: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-2.5">
      <Link href={`/u/${person.username}`} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar name={person.display_name} size={40} />
        <div className="min-w-0">
          <div className="truncate text-[15px] font-semibold">{person.display_name}</div>
          <div className="truncate text-xs text-muted">{subtitle || `@${person.username}`}</div>
        </div>
      </Link>
      {right}
    </div>
  );
}
