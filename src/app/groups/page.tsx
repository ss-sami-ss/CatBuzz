import Link from "next/link";
import { GroupDirectory } from "./group-directory";

export default function GroupsPage() {
  return <><nav aria-label="پیام‌رسان"><Link href="/messages">پیام‌های خصوصی</Link></nav><GroupDirectory /></>;
}
