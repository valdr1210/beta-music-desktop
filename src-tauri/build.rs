fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&[
                "ytmr_get_config",
                "ytmr_save_config",
                "ytmr_window_action",
                "ytmr_update_track",
                "ytmr_set_system_option",
                "ytmr_open_external",
                "ytmr_tray_action",
                "ytmr_tray_get_state",
                "ytmr_api_update_state",
                "ytmr_read_local_index",
                "ytmr_install_update",
            ]),
        ),
    )
    .expect("failed to run tauri-build");
}
