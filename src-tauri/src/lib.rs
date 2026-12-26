mod midi;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        // Opens target="_blank" links in the system browser; the webview drops them.
        .plugin(tauri_plugin_opener::init())
        .manage(midi::MidiState::default())
        .invoke_handler(tauri::generate_handler![
            midi::midi_list_ports,
            midi::midi_open_input,
            midi::midi_close_input,
            midi::midi_open_output,
            midi::midi_close_output,
            midi::midi_send,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Strudel Interface");
}
