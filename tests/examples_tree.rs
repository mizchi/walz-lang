//! Every maintained example is checked, including libraries and nested inputs.
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    sync::Arc,
};

fn discover(directory: &Path) -> Result<Vec<PathBuf>, Box<dyn std::error::Error>> {
    let mut paths = Vec::new();
    for entry in std::fs::read_dir(directory)? {
        let entry = entry?;
        let kind = entry.file_type()?;
        if kind.is_symlink() {
            return Err(format!(
                "example symlinks are not supported: {}",
                entry.path().display()
            )
            .into());
        }
        if kind.is_dir() {
            paths.extend(discover(&entry.path())?);
        } else if entry
            .path()
            .extension()
            .is_some_and(|e| e == "walz" || e == "watz")
        {
            paths.push(entry.path());
        }
    }
    paths.sort();
    Ok(paths)
}

fn validate(path: &Path) -> Result<(), String> {
    let source = walz::source::load(path).map_err(|e| e.to_string())?;
    walz::validate(source.text()).map_err(|e| source.diagnostic(e).to_string())
}

struct Preparation {
    wasi: BTreeMap<PathBuf, Arc<str>>,
    wasi_policy: walz::bindings::BindingPolicy,
    shared: BTreeMap<PathBuf, Arc<str>>,
}

impl Preparation {
    fn new(root: &Path) -> Self {
        let directory = root.join("examples/wasi-files");
        let generated = walz::wit_bindgen::generate(
            &directory.join("filesystem.wit"),
            None,
            &std::fs::read_to_string(directory.join("policy.json")).unwrap(),
        )
        .unwrap();
        let wasi_policy = walz::bindings::BindingPolicy::parse(&generated.policy).unwrap();
        let wasi = [
            ("bindings.walz", generated.linked_source),
            ("types.walz", generated.types_source),
            ("exports.walz", generated.export_source),
        ]
        .into_iter()
        .map(|(name, source)| (directory.join("generated").join(name), Arc::from(source)))
        .collect();
        // The parallel builder uses this fixed shared import, while the serial
        // API uses the private memory in memory.walz. See runtime/succinct/build.mjs.
        let shared = BTreeMap::from([(
            root.join("examples/succinct/memory.walz"),
            Arc::from(
                "(module (import \"env\" \"memory\" (memory $memory 256 256 shared)) (@export (memory $memory)))",
            ),
        )]);
        Self {
            wasi,
            wasi_policy,
            shared,
        }
    }

    fn load(&self, path: &Path, relative: &str) -> Result<walz::source::Source, walz::Error> {
        if relative.starts_with("examples/wasi-files/") {
            walz::source::load_with_overlays(path, &self.wasi)
        } else if relative == "examples/succinct/reader.walz" {
            walz::source::load_with_overlays(path, &self.shared)
        } else {
            walz::source::load(path)
        }
    }

    fn policy(&self, root: &Path, relative: &str) -> walz::bindings::BindingPolicy {
        if relative.starts_with("examples/wasi-files/") {
            return self.wasi_policy.clone();
        }
        let policy = match relative {
            "examples/resources/main.walz" => "examples/resources/policy.json",
            "examples/channels/main.walz" => "examples/channels/policy.json",
            "examples/wit/main.walz" | "examples/wit/generated/bindings.walz" => {
                "examples/wit/generated/bindings.json"
            }
            _ => return walz::bindings::BindingPolicy::default(),
        };
        walz::bindings::BindingPolicy::parse(&std::fs::read_to_string(root.join(policy)).unwrap())
            .unwrap()
    }
}

fn expect_rejection(result: Result<(), String>, diagnostic: &str) -> Result<(), String> {
    match result {
        Ok(()) => Err(format!(
            "expected rejection containing {diagnostic:?}, but validation succeeded"
        )),
        Err(error) if error.contains(diagnostic) => Ok(()),
        Err(error) => Err(format!("expected {diagnostic:?}, got: {error}")),
    }
}

#[test]
fn discovery_checks_new_nested_sources_in_both_notations() {
    let directory = tempfile::tempdir().unwrap();
    let nested = directory.path().join("new/deep");
    std::fs::create_dir_all(&nested).unwrap();
    let good = nested.join("good.walz");
    let review = nested.join("good.watz");
    let bad = nested.join("bad.walz");
    std::fs::write(&good, "(module (func $good (result i32) (i32.const 42)))").unwrap();
    std::fs::write(&review, "func $answer(): i32 { return 42; }").unwrap();
    std::fs::write(&bad, "(module (func $bad (result i32) (f64.const 42)))").unwrap();
    std::fs::write(nested.join("ignored.json"), "{}").unwrap();
    let paths = discover(directory.path()).unwrap();
    assert_eq!(paths.len(), 3);
    assert!(paths.contains(&bad));
    assert!(validate(&good).is_ok());
    assert!(validate(&review).is_ok());
    let error = validate(&bad).unwrap_err();
    assert!(error.contains("type mismatch"), "{error}");
}

#[test]
fn negative_expectations_reject_unexpected_success_and_unrelated_errors() {
    assert!(expect_rejection(Ok(()), "type mismatch").is_err());
    assert!(expect_rejection(Err("missing input".into()), "type mismatch").is_err());
    assert!(expect_rejection(Err("type mismatch: expected i32".into()), "type mismatch").is_ok());
}

#[test]
fn generated_bindings_are_immutable_overlays_and_authority_stays_explicit() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let path = root.join("examples/wasi-files/generated/bindings.walz");
    let before = std::fs::read(&path).ok();
    let preparation = Preparation::new(root);
    let relative = "examples/wasi-files/main.walz";
    let source = preparation.load(&root.join(relative), relative).unwrap();
    assert!(source.paths().any(|p| p == path));
    assert!(
        walz::validate(source.text()).is_err(),
        "WIT must not grant host authority"
    );
    walz::validate_with_policy(source.text(), &preparation.wasi_policy).unwrap();
    assert_eq!(before, std::fs::read(path).ok());
}

#[test]
fn every_nested_example_is_validated() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let paths = discover(&root.join("examples")).unwrap();
    assert!(!paths.is_empty());
    let preparation = Preparation::new(root);
    let catalog: serde_json::Value =
        serde_json::from_str(include_str!("../examples/catalog.json")).unwrap();
    let probes: BTreeMap<_, _> = catalog["probes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|probe| {
            (
                probe["path"].as_str().unwrap(),
                probe["diagnostic"].as_str().unwrap(),
            )
        })
        .collect();
    let archived = [
        (
            "examples/benchmarks/stdlib-v1.walz",
            "examples/benchmarks/stdlib_v2_bench.walz",
        ),
        (
            "examples/benchmarks/std-tune-v1.walz",
            "examples/benchmarks/std_tune_v2_bench.walz",
        ),
    ];
    let constructor = "examples/components/generic-echo.walz";
    let consumer = "examples/components/generics.walz";
    let mut consumer_checked = false;
    let mut checked = 0;
    let mut rejected = 0;
    let mut failures = Vec::new();
    for path in &paths {
        let relative = path.strip_prefix(root).unwrap().to_str().unwrap();
        if let Some((_, replacement)) = archived.iter().find(|(old, _)| *old == relative) {
            assert!(
                paths.contains(&root.join(replacement)),
                "missing maintained replacement: {replacement}"
            );
            assert!(
                std::fs::read_to_string(path)
                    .unwrap()
                    .contains("(@import \"walz:std\"")
            );
            println!(
                "archived {relative}: frozen v1 measurement input; check {replacement} instead"
            );
            continue;
        }
        let result = (|| {
            let source = preparation
                .load(path, relative)
                .map_err(|e| e.to_string())?;
            if relative == consumer && !source.paths().any(|p| p == root.join(constructor)) {
                return Err(format!("{consumer} no longer loads {constructor}"));
            }
            let result =
                walz::validate_with_policy(source.text(), &preparation.policy(root, relative))
                    .map_err(|e| {
                        let code = e.diagnostic().code;
                        format!("{code}: {}", source.diagnostic(e))
                    });
            if relative == constructor {
                expect_rejection(result, "E_COMPONENT_GENERIC")?;
                println!("constructor {relative}: checked through {consumer}");
            } else if let Some(diagnostic) = probes.get(relative) {
                expect_rejection(result, diagnostic)?;
                rejected += 1;
                println!("rejected {relative}: {diagnostic}");
            } else {
                result?;
                checked += 1;
                consumer_checked |= relative == consumer;
                println!("checked {relative}");
            }
            Ok::<_, String>(())
        })();
        if let Err(error) = result {
            failures.push(format!("{relative}: {error}"));
        }
    }
    for expected in probes
        .keys()
        .copied()
        .chain(archived.iter().map(|(path, _)| *path))
        .chain([constructor, consumer])
    {
        assert!(
            paths.contains(&root.join(expected)),
            "missing classified example: {expected}"
        );
    }
    assert!(failures.is_empty(), "{}", failures.join("\n"));
    assert!(
        consumer_checked,
        "generic Component constructor was not checked through its consumer"
    );
    assert_eq!(rejected, probes.len());
    assert_eq!(paths.len(), checked + rejected + archived.len() + 1);
    println!(
        "{} example sources: {checked} checked, 1 instantiated constructor, {rejected} expected rejections, {} archived benchmark inputs",
        paths.len(),
        archived.len()
    );
}
