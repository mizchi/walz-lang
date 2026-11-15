//! Compiler-bundled source modules. Names are exact, extensionless `walz:`
//! specifiers. This catalogue defines no third-party package resolution.
include!(concat!(env!("OUT_DIR"), "/bundled-sources.rs"));

/// Concrete bundled modules and their immutable source. `walz:core` is a
/// separate facade and is resolved by the compiler's ordinary core preparation.
pub fn sources() -> impl Iterator<Item = (&'static str, &'static str)> {
    FILES.iter().map(|&(name, _, text)| (name, text))
}

/// Look up a concrete bundled source without filesystem or network access.
pub fn source(specifier: &str) -> Option<&'static str> {
    FILES
        .iter()
        .find(|&&(name, _, _)| name == specifier)
        .map(|&(_, _, text)| text)
}

pub(crate) fn file(specifier: &str) -> Option<&'static str> {
    FILES
        .iter()
        .find(|&&(name, _, _)| name == specifier)
        .map(|&(_, file, _)| file)
}

pub(crate) fn dependency(from: &str, relative: &str) -> Option<&'static str> {
    if relative.starts_with("walz:") {
        return file(relative);
    }
    if !relative.starts_with("./") && !relative.starts_with("../") {
        return None;
    }
    let mut parts = from.split('/').collect::<Vec<_>>();
    parts.pop();
    for part in relative.split('/') {
        match part {
            "." | "" => {}
            ".." => {
                parts.pop()?;
            }
            part => parts.push(part),
        }
    }
    let target = parts.join("/");
    FILES
        .iter()
        .find(|&&(_, file, _)| file == target)
        .map(|&(_, file, _)| file)
}
