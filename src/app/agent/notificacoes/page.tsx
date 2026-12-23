import NotificationCenter from "@/components/NotificationCenter";
import { getLang } from "@/lib/i18n";
export const dynamic = "force-dynamic";
export default function Page() { return <NotificationCenter zh={getLang() === "zh"} />; }
