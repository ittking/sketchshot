fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        use std::env;
        use std::path::PathBuf;
        use std::process::Command;

        let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR not set"));
        let clang_arch = match env::var("CARGO_CFG_TARGET_ARCH").as_deref() {
            Ok("x86_64") => "x86_64",
            _ => "arm64",
        };
        for name in ["macos_ocr", "macos_recording"] {
            let source = format!("src/{name}.m");
            println!("cargo:rerun-if-changed={source}");
            let object = out_dir.join(format!("{name}.o"));
            let library = out_dir.join(format!("lib{name}.a"));
            let compiled = Command::new("clang")
                .args([
                    "-arch",
                    clang_arch,
                    "-mmacosx-version-min=11.0",
                    "-fobjc-arc",
                    "-O2",
                    "-c",
                ])
                .arg(&source)
                .arg("-o")
                .arg(&object)
                .status()
                .expect("Failed to invoke clang");
            assert!(compiled.success(), "clang failed to compile {source}");
            let archived = Command::new("ar")
                .arg("crs")
                .arg(library)
                .arg(object)
                .status()
                .expect("Failed to invoke ar");
            assert!(archived.success(), "ar failed to archive {name}");
            println!("cargo:rustc-link-lib=static={name}");
        }
        println!("cargo:rustc-link-search=native={}", out_dir.display());
        // Rust links without Clang's default libraries. Objective-C @available
        // checks need the platform version helpers from compiler-rt.
        let resource_dir = Command::new("clang")
            .arg("--print-resource-dir")
            .output()
            .expect("Failed to locate Clang runtime");
        assert!(resource_dir.status.success(), "clang resource lookup failed");
        let resource_dir = String::from_utf8(resource_dir.stdout).unwrap();
        println!("cargo:rustc-link-arg={}/lib/darwin/libclang_rt.osx.a", resource_dir.trim());
        // Preserve app startup on macOS versions before ScreenCaptureKit.
        println!("cargo:rustc-link-arg=-Wl,-weak_framework,ScreenCaptureKit");
        println!("cargo:rustc-link-lib=framework=AVFoundation");
        println!("cargo:rustc-link-lib=framework=CoreMedia");
        println!("cargo:rustc-link-lib=framework=Vision");
        println!("cargo:rustc-link-lib=framework=CoreGraphics");
        println!("cargo:rustc-link-lib=framework=Foundation");
    }

    tauri_build::build()
}
