/** What each action applies to: install the missing ones, update or uninstall the installed ones. */
export function selectionActions(selected: string[], installed: string[]) {
  const have = new Set(installed);
  return {
    install: selected.filter((id) => !have.has(id)),
    update: selected.filter((id) => have.has(id)),
    uninstall: selected.filter((id) => have.has(id)),
  };
}
