import { save } from "@tauri-apps/plugin-dialog";
import { api, inTauri } from "./api";

/** Ask where to save a text file. False when the user cancels. In a plain browser the text goes to the clipboard. */
export async function saveText(name: string, extension: string, text: string): Promise<boolean> {
  if (!inTauri) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const path = await save({ defaultPath: name, filters: [{ name: "Lathe", extensions: [extension] }] });
  if (!path) return false;
  await api.writeTextFile(path, text);
  return true;
}
