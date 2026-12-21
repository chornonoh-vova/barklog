import type { ReactNode } from "react";

import { GroupedSection } from "@/components/grouped/grouped-section";
import { ROW_INSET, ROW_SPACING } from "@/components/grouped/row-styles";
import { TILE } from "@/features/profile/settings-icon";

/** Profile's rows lead with an icon tile, so separators start past it. */
export function ProfileSection(props: { title?: string; footer?: string; children: ReactNode }) {
  return <GroupedSection {...props} separatorInset={ROW_INSET + TILE + ROW_SPACING} />;
}
