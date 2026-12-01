#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod catalog;
mod commands;
mod config;
mod hostcheck;
mod save;

use tauri::{WebviewUrl, WebviewWindowBuilder};

fn main() {
    config::log("start");
    config::log(&format!("data dir: {}", config::config_dir().display()));

    match config::webview2_version() {
        Some(version) => config::log(&format!("webview2 runtime {version}")),
        None => {
            config::log("webview2 runtime not found");
            show_error(
                "Не найден Microsoft Edge WebView2 Runtime",
                "Приложению нужен Microsoft Edge WebView2 Runtime.\n\
                 Установите его по ссылке и запустите приложение снова:\n\
                 https://go.microsoft.com/fwlink/p/?LinkId=2124703",
            );
            std::process::exit(1);
        }
    }

    let result = tauri::Builder::default()
        .setup(|app| {
            config::log("tauri setup");
            let data_dir = config::config_dir();
            let webview_dir = config::webview_dir();
            if let Err(error) = std::fs::create_dir_all(&webview_dir) {
                config::log(&format!("webview dir failed: {error}"));
                show_error(
                    "Не удалось создать каталог данных",
                    &format!("{}\n\n{error}", webview_dir.display()),
                );
                std::process::exit(1);
            }

            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("ops-agent — каталог")
                .inner_size(1280.0, 860.0)
                .min_inner_size(960.0, 640.0)
                .center()
                .data_directory(webview_dir)
                .build();

            if let Err(error) = window {
                config::log(&format!("window failed: {error}"));
                show_error(
                    "Не удалось открыть окно",
                    &format!("{error}\n\nКаталог данных: {}", data_dir.display()),
                );
                std::process::exit(1);
            }
            config::log("window created");
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::init_config,
            commands::get_config,
            commands::set_config,
            commands::pick_catalog,
            commands::scan_catalog,
            commands::read_catalog_file,
            commands::write_catalog_file,
            commands::list_catalog_backups,
            commands::read_catalog_backup,
            commands::read_legacy_inventory,
            commands::check_host,
            commands::get_diagnostics,
        ])
        .run(tauri::generate_context!());

    if let Err(error) = result {
        config::log(&format!("run failed: {error}"));
        show_error(
            "Не удалось запустить приложение",
            &format!("{error}\n\nПодробности: в startup.log каталога данных"),
        );
    }
}

fn show_error(title: &str, description: &str) {
    let _ = rfd::MessageDialog::new()
        .set_level(rfd::MessageLevel::Error)
        .set_title(title)
        .set_description(description)
        .show();
}
