fn main() {
    #[cfg(target_os = "macos")]
    {
        use std::env;
        use std::path::PathBuf;
        use std::process::Command;

        println!("cargo:rerun-if-changed=src/macos_ocr.m");

        let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR not set"));
        let obj_path = out_dir.join("macos_ocr.o");
        let lib_path = out_dir.join("libmacos_ocr.a");

        let status = Command::new("clang")
            .args([
                "-fobjc-arc",
                "-O2",
                "-c",
                "src/macos_ocr.m",
                "-o",
            ])
            .arg(&obj_path)
            .status()
            .expect("Failed to invoke clang for macos_ocr.m");
        assert!(status.success(), "clang failed to compile src/macos_ocr.m");

        let ar_status = Command::new("ar")
            .args(["crus"])
            .arg(&lib_path)
            .arg(&obj_path)
            .status()
            .expect("Failed to invoke ar for libmacos_ocr.a");
        assert!(ar_status.success(), "ar failed to archive libmacos_ocr.a");

        println!("cargo:rustc-link-search=native={}", out_dir.display());
        println!("cargo:rustc-link-lib=static=macos_ocr");
        println!("cargo:rustc-link-lib=framework=Vision");
        println!("cargo:rustc-link-lib=framework=CoreGraphics");
        println!("cargo:rustc-link-lib=framework=Foundation");
    }

    tauri_build::build()
}
