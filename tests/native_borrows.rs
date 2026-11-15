const SOURCE: &str = include_str!("component-fixtures/native-borrows.walz");

fn policy() -> walz::bindings::BindingPolicy {
    walz::bindings::BindingPolicy::parse(include_str!("component-fixtures/native-borrows.json"))
        .unwrap()
}

#[test]
fn asynchronous_borrows_can_be_reused_without_becoming_owners() {
    let wit = std::path::Path::new("tests/component-fixtures/native-borrows.wit");
    let built = walz::component::compile_with_world(SOURCE, &policy(), wit, None).unwrap();
    assert!(built.wat.contains("canon resource.drop"));
    assert!(built.wat.contains("(borrow "));
    let declarations = walz::check_with_policy(SOURCE, &policy()).unwrap();
    walz::ownership::validate(SOURCE, &declarations).unwrap();
}

#[test]
fn borrowed_parameters_cannot_escape_through_results_fields_or_captures() {
    let module = SOURCE.trim_end().strip_suffix(')').unwrap();
    for extra in [
        "(func $escape (param $f $borrow<$File>) (result $borrow<$File>) $f)",
        "(type $Stored (struct (field $f $borrow<$File>)))",
        "(@closure $Captured (@capture $f $borrow<$File>) (result i32) (i32.const 0))",
    ] {
        let source = format!("{module}\n{extra})");
        let error = walz::check_with_policy(&source, &policy()).unwrap_err();
        assert!(error.to_string().contains("borrow"), "{error}");
    }
}

#[test]
fn native_world_checks_ownership_mode_and_async_status_independently() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("world.wit");
    let wit = include_str!("component-fixtures/native-borrows.wit");
    for text in [
        wit.replace("borrow<file>", "file"),
        wit.replace("read: async func", "read: func"),
    ] {
        std::fs::write(&path, text).unwrap();
        assert!(walz::component::compile_with_world(SOURCE, &policy(), &path, None).is_err());
    }
}
