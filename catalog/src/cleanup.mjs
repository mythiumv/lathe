import { t, dword } from "../lib.mjs";

export const category = "cleanup";
const SS = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\StorageSense\\Parameters\\StoragePolicy";
const DO = "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization";

export default [
  t("cleanup.storage_sense", "Turn on Storage Sense", "Lets Windows free up space automatically by removing temporary files and emptying old items from the Recycle Bin when space is low.",
    { goals: ["balanced", "work"] }, [dword(SS, "01", 1, 0)]),
  t("cleanup.do_cache_size", "Limit Delivery Optimization cache to 5% of disk", "Caps the disk space used to cache update files.", { goals: ["balanced"] }, [dword(DO, "DOMaxCacheSize", 5)]),
  t("cleanup.wer_queue", "Don't keep queued error reports", "Windows Error Reporting stops storing report files in the queue on disk.", { risk: "moderate" },
    [dword("HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\Windows Error Reporting", "DisableArchive", 1)]),
  t("cleanup.thumbnail_cache_autoclean", "Keep the thumbnail cache between cleanups", "Stops automatic maintenance from deleting the thumbnail cache, so folders with images do not have to regenerate thumbnails.",
    { risk: "moderate", recommended: false },
    [dword("HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VolumeCaches\\Thumbnail Cache", "Autorun", 0, 1)]),
];
