use std::{path::Path, process::Command};

const BITMAP: &str = r#"(module
  (@use "walz:simd/bitmap" (type $bitmap) (func $bitmap.full) (func $bitmap.count))
  (func $main (export "main") (result i32)
    (call $bitmap.count (call $bitmap.full 42))))"#;

#[test]
fn bundled_modules_compile_without_a_source_tree_or_filesystem_loader() {
    let built = walz::compile(BITMAP).unwrap();
    wasmparser::Validator::new()
        .validate_all(&built.wasm)
        .unwrap();
    assert!(!built.wat.contains("dictionary-column"));
    assert!(!built.wat.contains("$bitmap.and"));
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("program.wasm");
    std::fs::write(&path, built.wasm).unwrap();
    let output = Command::new("wasmtime")
        .current_dir(directory.path())
        .args([
            "run",
            "-W",
            "gc=y,function-references=y",
            "--invoke",
            "main",
        ])
        .arg(path)
        .output()
        .unwrap();
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    assert_eq!(String::from_utf8_lossy(&output.stdout).trim(), "42");
}

#[test]
fn cli_resolves_bundled_modules_from_an_unrelated_directory() {
    let directory = tempfile::tempdir().unwrap();
    std::fs::write(directory.path().join("main.walz"), BITMAP).unwrap();
    let output = Command::new(env!("CARGO_BIN_EXE_walz"))
        .current_dir(directory.path())
        .args(["run", "main.walz"])
        .output()
        .unwrap();
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    assert_eq!(String::from_utf8_lossy(&output.stdout).trim(), "42");
}

#[test]
fn direct_and_transitive_imports_share_nominal_type_identity() {
    let source = r#"(module
      (@use "walz:core" (type $list))
      (@use "walz:simd/bitmap" (type $bitmap) (func $bitmap.full $full))
      (@use "walz:simd/bitmap" (func $bitmap.count $count))
      (@use "walz:simd/i32-column" (func $i32-column.from-list $column) (func $i32-column.sum-where $sum))
      (func $main (export "main") (result i64)
        (call $sum (call $column (@list.new i32 20 22)) (call $full 2))))"#;
    walz::compile(source).unwrap();
}

#[test]
fn module_names_are_exact_and_do_not_define_third_party_resolution() {
    for name in [
        "walz:missing",
        "walz:simd/../simd/bitmap",
        "walz:simd/bitmap.walz",
        "walz:/simd/bitmap",
        "walz:simd//bitmap",
        "vendor:simd/bitmap",
    ] {
        let source = BITMAP.replace("walz:simd/bitmap", name);
        assert!(
            walz::check(&source).is_err(),
            "unexpected module alias: {name}"
        );
    }
    let missing = BITMAP.replace("(func $bitmap.full)", "(func $missing)");
    assert!(walz::check(&missing).is_err());
    let unselected = BITMAP.replace(" (func $bitmap.count)", "");
    assert!(walz::check(&unselected).is_err());
}

#[test]
fn library_paths_are_not_host_imports_and_local_files_keep_relative_resolution() {
    let source = r#"(module (import "walz:simd/bitmap" "host" (func $host)))"#;
    assert_eq!(walz::compile(source).unwrap().wat, source);
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    walz::validate(
        walz::source::load(root.join("examples/modules.walz"))
            .unwrap()
            .text(),
    )
    .unwrap();
}

#[test]
fn malformed_bundled_selections_are_diagnostics_instead_of_panics() {
    for selection in [
        "()",
        "\"bad\"",
        "$bitmap.full",
        "(func)",
        "(func 1)",
        "(func (ref $bitmap))",
        "(func $bitmap.full \"alias\")",
        "(func $bitmap.full $alias $extra)",
        "(func $bitmap.full alias)",
        "(unknown $bitmap.full)",
    ] {
        let source = format!("(module (@use \"walz:simd/bitmap\" {selection}))");
        for error in [walz::check(&source).err(), walz::compile(&source).err()] {
            let error = error.unwrap_or_else(|| panic!("unexpected acceptance: {selection}"));
            assert_eq!(
                error.diagnostic().code,
                "E_CORE_MEMBER",
                "{selection}: {error}"
            );
            let span = error.diagnostic().primary.as_ref().unwrap().span;
            assert_eq!(&source[span.start..span.end], selection);
        }
    }
}

#[test]
fn unavailable_bundled_members_name_the_public_module_and_selection() {
    for selection in ["(func $missing)", "(func $popcount)", "(type $bitmap.full)"] {
        let source = format!("(module (@use \"walz:simd/bitmap\" {selection}))");
        let error = walz::check(&source).unwrap_err();
        assert_eq!(error.diagnostic().code, "E_CORE_MEMBER", "{error}");
        assert!(error.to_string().contains("walz:simd/bitmap"), "{error}");
        assert!(!error.to_string().contains("$walz-core-"), "{error}");
        let span = error.diagnostic().primary.as_ref().unwrap().span;
        assert_eq!(&source[span.start..span.end], selection);
    }
}
