import { isTauri as tauri } from "@tauri-apps/api/core";

/** True in the desktop app, false in a web browser. */
export const isDesktop = tauri();
