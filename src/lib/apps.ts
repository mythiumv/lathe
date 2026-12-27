import i18n from "../i18n";
import { getState } from "./store";
/** What each action applies to: install the missing ones, update or uninstall the installed ones. */
export function selectionActions(selected: string[], installed: string[]) {
  const have = new Set(installed);
  return {
    install: selected.filter((id) => !have.has(id)),
    update: selected.filter((id) => have.has(id)),
    uninstall: selected.filter((id) => have.has(id)),
  };
}

/** The name of a tweak or a curated app; the ID itself when it is neither. */
export function itemName(id: string): string {
  return getState().apps.find((a) => a.id === id)?.name ?? (i18n.t(`tweak:${id}.name`, { defaultValue: id }) as string);
}
