//! Native MIDI backend for the Web MIDI bridge (`src/platform/webMidiBridge.ts`).
//!
//! System webviews built on WebKit (macOS, Linux) have no `navigator.requestMIDIAccess`, so the
//! frontend installs a shim that talks to these commands instead. Ports are addressed by the
//! stable id midir reports; incoming messages are pushed to the frontend as `midi://message`.

use std::collections::HashMap;
use std::sync::Mutex;

use midir::{Ignore, MidiInput, MidiInputConnection, MidiOutput, MidiOutputConnection};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

const CLIENT_NAME: &str = "Strudel Interface";

#[derive(Default)]
pub struct MidiState {
    inputs: Mutex<HashMap<String, MidiInputConnection<()>>>,
    outputs: Mutex<HashMap<String, MidiOutputConnection>>,
}

#[derive(Serialize, Clone)]
pub struct PortInfo {
    id: String,
    name: String,
}

#[derive(Serialize)]
pub struct PortList {
    inputs: Vec<PortInfo>,
    outputs: Vec<PortInfo>,
}

#[derive(Serialize, Clone)]
struct MidiMessage {
    id: String,
    data: Vec<u8>,
    /// midir's own timestamp in microseconds (monotonic, arbitrary origin).
    timestamp_us: u64,
}

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

/// Lists the MIDI ports currently present. Cheap enough to poll for hot-plug detection.
#[tauri::command]
pub fn midi_list_ports() -> Result<PortList, String> {
    let input = MidiInput::new(CLIENT_NAME).map_err(err)?;
    let output = MidiOutput::new(CLIENT_NAME).map_err(err)?;
    let inputs = input
        .ports()
        .iter()
        .map(|p| PortInfo {
            id: p.id(),
            name: input.port_name(p).unwrap_or_else(|_| p.id()),
        })
        .collect();
    let outputs = output
        .ports()
        .iter()
        .map(|p| PortInfo {
            id: p.id(),
            name: output.port_name(p).unwrap_or_else(|_| p.id()),
        })
        .collect();
    Ok(PortList { inputs, outputs })
}

/// Starts forwarding an input port's messages as `midi://message` events. Idempotent.
#[tauri::command]
pub fn midi_open_input(app: AppHandle, state: State<'_, MidiState>, id: String) -> Result<(), String> {
    let mut open = state.inputs.lock().map_err(err)?;
    if open.contains_key(&id) {
        return Ok(());
    }
    let mut input = MidiInput::new(CLIENT_NAME).map_err(err)?;
    // Active-sensing pings every 300 ms would only wake the webview for nothing
    input.ignore(Ignore::ActiveSense);
    let port = input
        .find_port_by_id(id.clone())
        .ok_or_else(|| format!("MIDI input {id} is not available"))?;
    let port_id = id.clone();
    let conn = input
        .connect(
            &port,
            "strudel-interface-in",
            move |timestamp_us, bytes, _| {
                let _ = app.emit(
                    "midi://message",
                    MidiMessage {
                        id: port_id.clone(),
                        data: bytes.to_vec(),
                        timestamp_us,
                    },
                );
            },
            (),
        )
        .map_err(err)?;
    open.insert(id, conn);
    Ok(())
}

#[tauri::command]
pub fn midi_close_input(state: State<'_, MidiState>, id: String) -> Result<(), String> {
    // Dropping the connection closes the port
    state.inputs.lock().map_err(err)?.remove(&id);
    Ok(())
}

/// Opens an output port for `midi_send`. Idempotent.
#[tauri::command]
pub fn midi_open_output(state: State<'_, MidiState>, id: String) -> Result<(), String> {
    let mut open = state.outputs.lock().map_err(err)?;
    if open.contains_key(&id) {
        return Ok(());
    }
    let output = MidiOutput::new(CLIENT_NAME).map_err(err)?;
    let port = output
        .find_port_by_id(id.clone())
        .ok_or_else(|| format!("MIDI output {id} is not available"))?;
    let conn = output.connect(&port, "strudel-interface-out").map_err(err)?;
    open.insert(id, conn);
    Ok(())
}

#[tauri::command]
pub fn midi_close_output(state: State<'_, MidiState>, id: String) -> Result<(), String> {
    state.outputs.lock().map_err(err)?.remove(&id);
    Ok(())
}

#[tauri::command]
pub fn midi_send(state: State<'_, MidiState>, id: String, data: Vec<u8>) -> Result<(), String> {
    let mut open = state.outputs.lock().map_err(err)?;
    let conn = open
        .get_mut(&id)
        .ok_or_else(|| format!("MIDI output {id} is not open"))?;
    conn.send(&data).map_err(err)
}
