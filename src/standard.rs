//! Embedded `walz:` modules: ordinary static aliases and library modules.
//! Resolution never performs filesystem or host I/O and adds no runtime.
use crate::{
    Error,
    sexpr::{Kind, Sexp},
};
use std::collections::{BTreeMap, BTreeSet};

#[cfg(test)]
use crate::standard_sources::LIBRARIES;
use crate::standard_sources::TYPES;

fn imports<'a>(node: &'a Sexp, out: &mut Vec<&'a Sexp>) {
    if node.head() == Some("@use") {
        out.push(node);
    } else if matches!(
        node.head(),
        Some("module" | "@lib" | "@namespace" | "@file.namespace" | "@legacy.namespace")
    ) {
        for child in node.list().unwrap().iter().skip(1) {
            imports(child, out);
        }
    }
}
mod index {
    include!(concat!(env!("OUT_DIR"), "/standard-index.rs"));
}

#[cfg(not(target_family = "wasm"))]
pub(crate) fn completion_exports() -> Vec<(&'static str, u32)> {
    index::MEMBERS
        .iter()
        .map(|(kind, name, _)| (*name, if *kind == "func" { 3 } else { 22 }))
        .chain(index::CORE_ALIASES.iter().map(|(name, _, _)| (*name, 22)))
        .collect()
}

#[cfg(not(target_family = "wasm"))]
pub(crate) fn module_completion_exports(specifier: &str) -> Vec<(String, u32)> {
    if specifier == "walz:core" {
        return completion_exports()
            .into_iter()
            .map(|(name, kind)| (name.into(), kind))
            .collect();
    }
    let Some(library) = crate::bundled::file(specifier).and_then(|file| parsed_library(file).ok())
    else {
        return vec![];
    };
    library
        .exports
        .iter()
        .map(|(kind, name)| (name.clone(), if kind == "func" { 3 } else { 22 }))
        .collect()
}

struct ParsedLibrary {
    syntax: Sexp,
    body: std::ops::Range<usize>,
    source: &'static str,
    exports: BTreeSet<(String, String)>,
}
impl ParsedLibrary {
    fn new(source: &'static str) -> Result<Self, Error> {
        let syntax = crate::sexpr::parse(source)?;
        if syntax.head() == Some("@lib") {
            crate::composition::validate_library(source, &syntax)?;
        }
        let parts = syntax
            .list()
            .filter(|_| matches!(syntax.head(), Some("module" | "@lib")))
            .ok_or_else(|| Error::message("invalid embedded standard module".into()))?;
        let body = parts[0].span.end..syntax.span.end - 1;
        let mut exports = BTreeSet::new();
        crate::standard_catalogue::exports(&syntax, "", &mut exports);
        Ok(Self {
            syntax,
            body,
            source,
            exports,
        })
    }

    fn validate_selection(&self, source: &str, node: &Sexp, specifier: &str) -> Result<(), Error> {
        for selection in &node.list().unwrap()[2..] {
            let fields = selection.list().unwrap_or(&[]);
            if !(2..=3).contains(&fields.len())
                || !matches!(
                    selection.head(),
                    Some("func" | "type" | "tag" | "memory" | "macro" | "cell" | "region")
                )
                || fields[1..]
                    .iter()
                    .any(|field| !field.atom().is_some_and(crate::sexpr::identifier))
            {
                return Err(Error::at(
                    source,
                    selection.span,
                    "expected (func/type/tag/memory/macro/cell/region $member [$alias])",
                )
                .with_code("E_CORE_MEMBER"));
            }
            let kind = selection.head().unwrap();
            let member = fields[1].atom().unwrap();
            if !self.exports.contains(&(kind.to_owned(), member.to_owned())) {
                return Err(Error::at(
                    source,
                    selection.span,
                    format!("{specifier} does not export {kind} {member}"),
                )
                .with_code("E_CORE_MEMBER"));
            }
        }
        Ok(())
    }
}

fn parsed_library(file: &str) -> Result<&'static ParsedLibrary, Error> {
    use std::sync::OnceLock;
    const COUNT: usize = crate::bundled::FILES.len();
    static PARSED: [OnceLock<Result<ParsedLibrary, Error>>; COUNT] =
        [const { OnceLock::new() }; COUNT];
    let (index, (_, _, source)) = crate::bundled::FILES
        .iter()
        .enumerate()
        .find(|(_, (_, name, _))| *name == file)
        .ok_or_else(|| Error::message(format!("unknown embedded standard module {file}")))?;
    PARSED[index]
        .get_or_init(|| {
            ParsedLibrary::new(source).map_err(|e| {
                e.with_path(std::path::Path::new(&format!(
                    "walz:{}",
                    file.trim_end_matches(".walz")
                )))
            })
        })
        .as_ref()
        .map_err(Clone::clone)
}

struct Libraries<'a> {
    prefix: &'a str,
    names: BTreeMap<String, String>,
    active: BTreeSet<String>,
    units: Vec<LibraryUnit>,
    core_types: BTreeSet<String>,
    selected: BTreeMap<(String, String), String>,
}

struct LibraryUnit {
    text: String,
    origin: LibraryOrigin,
}

struct LibraryOrigin {
    range: std::ops::Range<usize>,
    source: &'static str,
    body_start: usize,
    path: std::path::PathBuf,
    edits: Vec<(crate::ir::Span, usize)>,
}

impl LibraryOrigin {
    fn original_offset(&self, offset: usize) -> usize {
        let mut original = self.body_start;
        let mut expanded = self.range.start;
        for (span, length) in &self.edits {
            let unchanged = span.start - original;
            if offset < expanded + unchanged {
                return original + offset - expanded;
            }
            expanded += unchanged;
            if offset < expanded + length {
                return span.start;
            }
            expanded += length;
            original = span.end;
        }
        (original + offset - expanded).min(self.source.len())
    }
}
impl Libraries<'_> {
    fn select_core(&mut self, source: &str, node: &Sexp) -> Result<(), Error> {
        let parts = node.list().unwrap();
        if parts.len() < 3 {
            return Err(
                Error::at(source, node.span, "walz:core requires explicit imports")
                    .with_code("E_CORE_MEMBER"),
            );
        }
        for item in &parts[2..] {
            let fields = item.list().unwrap_or(&[]);
            if !(2..=3).contains(&fields.len())
                || !matches!(item.head(), Some("func" | "type" | "tag"))
                || fields[1..].iter().any(|field| field.atom().is_none())
            {
                return Err(
                    Error::at(source, item.span, "expected (type/func $member [$alias])")
                        .with_code("E_CORE_MEMBER"),
                );
            }
            let member = (
                item.head().unwrap().to_owned(),
                fields[1].atom().unwrap().to_owned(),
            );
            if member.0 == "type"
                && index::CORE_ALIASES
                    .iter()
                    .any(|(name, _, _)| *name == member.1)
            {
                self.core_types.insert(member.1);
                continue;
            }
            let file = index::MEMBERS
                .binary_search_by(|&(kind, name, _)| {
                    (kind, name).cmp(&(member.0.as_str(), member.1.as_str()))
                })
                .ok()
                .map(|position| index::MEMBERS[position].2)
                .ok_or_else(|| {
                    Error::at(
                        source,
                        item.span,
                        format!("walz:core does not export {} {}", member.0, member.1),
                    )
                    .with_code("E_CORE_MEMBER")
                })?;
            let unit = self.load(&format!("core/{file}"))?;
            self.selected.insert(member, unit);
        }
        Ok(())
    }

    fn load(&mut self, file: &str) -> Result<String, Error> {
        if self.active.contains(file) {
            return Err(Error::message("embedded standard module cycle".into()));
        }
        if let Some(name) = self.names.get(file) {
            return Ok(name.clone());
        }
        let parsed = parsed_library(file)?;
        // Alias identifiers use a smaller alphabet than WAT identifiers.
        // Escape path separators and underscores without conflating modules.
        let suffix = if let Some(core) = file.strip_prefix("core/") {
            core.trim_end_matches(".walz").replace('_', "_5f")
        } else {
            format!(
                "_module_{}",
                file.trim_end_matches(".walz")
                    .replace('_', "_5f")
                    .replace('/', "_2f")
            )
        };
        let name = format!("{}-{suffix}", self.prefix);
        self.active.insert(file.into());
        let mut nodes = vec![];
        imports(&parsed.syntax, &mut nodes);
        let mut edits = vec![];
        for node in nodes {
            let path = &node.list().unwrap()[1];
            let target = if path.text() == Some("walz:core") {
                self.select_core(parsed.source, node)?;
                self.prefix.to_owned()
            } else {
                let dependency = path
                    .text()
                    .and_then(|path| crate::bundled::dependency(file, path))
                    .ok_or_else(|| {
                        Error::at(parsed.source, path.span, "unknown bundled dependency")
                            .with_code("E_CORE_MODULE")
                            .with_path(std::path::Path::new(&format!(
                                "walz:{}",
                                file.trim_end_matches(".walz")
                            )))
                    })?;
                self.load(dependency)?
            };
            edits.push((path.span, target));
            edits.push((node.list().unwrap()[0].span, "@file.use".into()));
        }
        let mut text = parsed.source[parsed.body.clone()].to_owned();
        edits.sort_by_key(|(span, _)| std::cmp::Reverse(span.start));
        for (span, name) in &edits {
            text.replace_range(
                span.start - parsed.body.start..span.end - parsed.body.start,
                name,
            );
        }
        let wrapper = format!("\n(@file.namespace {name} ");
        let range = wrapper.len()..wrapper.len() + text.len();
        edits.reverse();
        let origin = LibraryOrigin {
            range,
            source: parsed.source,
            body_start: parsed.body.start,
            path: format!("walz:{}", file.trim_end_matches(".walz")).into(),
            edits: edits
                .into_iter()
                .map(|(span, text)| (span, text.len()))
                .collect(),
        };
        self.units.push(LibraryUnit {
            text: format!("{wrapper}{text})\n"),
            origin,
        });
        self.active.remove(file);
        self.names.insert(file.into(), name.clone());
        Ok(name)
    }
}

pub(crate) struct Prepared {
    text: Option<String>,
    namespaces: BTreeMap<String, String>,
    insert: usize,
    line_offset: usize,
    origins: Vec<LibraryOrigin>,
}
impl Prepared {
    pub fn syntax(&self, original: Sexp) -> Result<Sexp, Error> {
        if let Some(source) = &self.text {
            drop(original);
            crate::sexpr::parse(source)
        } else {
            Ok(original)
        }
    }
    pub fn source<'a>(&'a self, original: &'a str) -> &'a str {
        self.text.as_deref().unwrap_or(original)
    }
    pub fn rewrite(&self, node: &mut Sexp) {
        if !matches!(node.head(), Some("module" | "namespace" | "file.namespace")) {
            return;
        }
        let Kind::List(parts) = &mut node.kind else {
            return;
        };
        // Textual includes can repeat the same explicit standard binding. Its
        // identity is shared; conflicting bindings still reach normal checking.
        let mut seen = BTreeSet::new();
        parts.retain_mut(|child| {
            if child.head() == Some("use")
                && child
                    .list()
                    .unwrap()
                    .get(1)
                    .and_then(Sexp::text)
                    .is_some_and(|s| self.namespaces.contains_key(s))
                && child.list().unwrap().get(2).and_then(Sexp::text).is_none()
            {
                let Kind::List(fields) = &mut child.kind else {
                    unreachable!()
                };
                let namespace = self.namespaces[fields[1].text().unwrap()].clone();
                fields[1].kind = Kind::Atom(namespace.clone());
                let bindings = fields.split_off(2);
                fields.extend(bindings.into_iter().filter(|binding| {
                    let fields = binding.list().unwrap();
                    seen.insert((
                        namespace.clone(),
                        binding.head().unwrap().to_owned(),
                        fields[1].atom().unwrap().to_owned(),
                        fields.last().unwrap().atom().unwrap().to_owned(),
                    ))
                }));
                fields.len() > 2
            } else {
                self.rewrite(child);
                true
            }
        });
    }
    pub fn annotate(&self, mut error: Error) -> Error {
        if self.text.is_some() {
            for label in error
                .diagnostic
                .primary
                .iter_mut()
                .chain(&mut error.diagnostic.related)
            {
                if label.location.path.is_none()
                    && let Some(origin) = self
                        .origins
                        .iter()
                        .find(|origin| origin.range.contains(&label.span.start))
                {
                    let start = origin.original_offset(label.span.start);
                    let end = origin
                        .original_offset(label.span.end.min(origin.range.end))
                        .max(start);
                    *label = crate::diagnostic::Label::new(
                        origin.source,
                        crate::ir::Span { start, end },
                        &label.message,
                    );
                    label.location.path = Some(origin.path.clone());
                } else if label.location.path.is_none() && label.span.start >= self.insert {
                    label.location.path = Some("walz:core".into());
                    label.location.line = label.location.line.saturating_sub(self.line_offset);
                }
            }
        }
        error
    }
}

pub(crate) fn prepare(source: &str, root: &Sexp) -> Result<Prepared, Error> {
    let mut nodes = vec![];
    imports(root, &mut nodes);
    let nodes = nodes
        .into_iter()
        .filter(|n| {
            n.list()
                .unwrap()
                .get(1)
                .and_then(Sexp::text)
                .is_some_and(|s| s.starts_with("walz:"))
        })
        .collect::<Vec<_>>();
    let mut result = Prepared {
        text: None,
        namespaces: BTreeMap::new(),
        insert: root.span.end.saturating_sub(1),
        line_offset: 0,
        origins: vec![],
    };
    if nodes.is_empty() {
        return Ok(result);
    }
    let mut names = BTreeSet::new();
    let mut pending = vec![root];
    while let Some(node) = pending.pop() {
        if let Some(atom) = node.atom() {
            names.insert(atom);
        }
        if let Some(parts) = node.list() {
            pending.extend(parts);
        }
    }
    let mut next = 0;
    let prefix = loop {
        let prefix = format!("$walz-core-{next}");
        next += 1;
        if !names.iter().any(|n| n.starts_with(prefix.as_str())) {
            break prefix;
        }
    };
    let mut libraries = Libraries {
        prefix: &prefix,
        names: BTreeMap::new(),
        active: BTreeSet::new(),
        units: vec![],
        core_types: BTreeSet::new(),
        selected: BTreeMap::new(),
    };
    for node in nodes {
        let parts = node.list().unwrap();
        let specifier = parts[1].text().unwrap();
        let target = if specifier == "walz:core" {
            libraries.select_core(source, node)?;
            prefix.clone()
        } else {
            let file = crate::bundled::file(specifier).ok_or_else(|| {
                Error::at(source, parts[1].span,
                    format!("unknown bundled module {specifier}; use walz:core or an exact bundled module name"))
                    .with_code("E_CORE_MODULE")
            })?;
            if parts.len() < 3 {
                return Err(Error::at(
                    source,
                    node.span,
                    "bundled modules require explicit imports",
                )
                .with_code("E_CORE_MEMBER"));
            }
            parsed_library(file)?.validate_selection(source, node, specifier)?;
            libraries.load(file)?
        };
        result.namespaces.insert(specifier.to_owned(), target);
    }
    let mut facade = String::from("(@export");
    for name in &libraries.core_types {
        facade.push_str(&format!(" (type {name})"));
    }
    facade.push(')');
    for (name, start, end) in index::CORE_ALIASES {
        if libraries.core_types.contains(*name) {
            facade.push_str(&TYPES[*start..*end]);
        }
    }
    for ((kind, name), unit) in &libraries.selected {
        facade.push_str(&format!(
            "\n(@file.use {unit} ({kind} {name}))\n(@export ({kind} {name}))\n"
        ));
    }
    let mut extra = format!("\n(@file.namespace {prefix} {facade})\n");
    for LibraryUnit { text, mut origin } in libraries.units {
        origin.range.start += result.insert + extra.len();
        origin.range.end += result.insert + extra.len();
        result.origins.push(origin);
        extra.push_str(&text);
    }
    let mut text = source.to_owned();
    text.insert_str(result.insert, &extra);
    result.line_offset = source[..result.insert]
        .bytes()
        .filter(|b| *b == b'\n')
        .count();
    result.text = Some(text);
    Ok(result)
}

#[cfg(test)]
mod performance_contracts {
    #[test]
    fn bundled_import_completions_show_only_public_members() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("main.walz");
        let source = "(module\n  (@use \"walz:simd/bitmap\" (func $bitmap.full)))";
        std::fs::write(&path, source).unwrap();
        let path = path.canonicalize().unwrap();
        let snapshot =
            crate::inspect::Snapshot::new(crate::source::load(&path).unwrap(), &Default::default())
                .unwrap();
        let column = source.lines().nth(1).unwrap().find('$').unwrap() + 2;
        let items = snapshot.completions(&path, 2, column);
        assert!(
            items
                .iter()
                .any(|(name, detail, _)| name == "$bitmap.full"
                    && detail.contains("walz:simd/bitmap")),
            "{items:?}"
        );
        assert!(!items.iter().any(|(name, _, _)| name == "$popcount"));
    }

    #[test]
    fn bundled_diagnostics_restore_original_library_spans_after_import_rewrites() {
        let source = "(module (@use \"walz:simd/bitmap\" (func $bitmap.full)))";
        let prepared = super::prepare(source, &crate::sexpr::parse(source).unwrap()).unwrap();
        let expanded = prepared.source(source);
        let marker = "(func $bitmap.full (param";
        let start = expanded.find(marker).unwrap();
        let error = crate::Error::at(
            expanded,
            crate::ir::Span {
                start,
                end: start + marker.len(),
            },
            "test diagnostic",
        );
        let mapped = prepared.annotate(error);
        let label = mapped.diagnostic().primary.as_ref().unwrap();
        assert_eq!(
            label.location.path.as_deref(),
            Some(std::path::Path::new("walz:simd/bitmap"))
        );
        assert_eq!(
            label.span.start,
            crate::bundled::source("walz:simd/bitmap")
                .unwrap()
                .find(marker)
                .unwrap()
        );
    }

    #[test]
    fn generated_index_matches_source_exports_and_alias_ranges() {
        use super::*;
        let mut expected = BTreeMap::new();
        for (file, source) in LIBRARIES {
            let mut members = BTreeSet::new();
            crate::standard_catalogue::exports(
                &crate::sexpr::parse(source).unwrap(),
                "",
                &mut members,
            );
            for (kind, name) in members {
                expected.insert((kind, name), *file);
            }
        }
        let actual = index::MEMBERS
            .iter()
            .map(|&(kind, name, file)| ((kind.to_owned(), name.to_owned()), file))
            .collect::<BTreeMap<_, _>>();
        assert_eq!(actual, expected);
        assert!(
            index::MEMBERS
                .windows(2)
                .all(|pair| (pair[0].0, pair[0].1) < (pair[1].0, pair[1].1))
        );
        let root = crate::sexpr::parse(TYPES).unwrap();
        let mut exported_types = BTreeSet::new();
        crate::standard_catalogue::exports(&root, "", &mut exported_types);
        let expected = root
            .list()
            .unwrap()
            .iter()
            .filter(|n| n.head() == Some("@type.alias"))
            .filter(|n| {
                exported_types.contains(&(
                    "type".to_owned(),
                    n.list().unwrap()[1].atom().unwrap().to_owned(),
                ))
            })
            .map(|n| {
                (
                    n.list().unwrap()[1].atom().unwrap(),
                    n.span.start,
                    n.span.end,
                )
            })
            .collect::<Vec<_>>();
        assert_eq!(index::CORE_ALIASES, expected);
    }

    #[test]
    fn type_only_imports_do_not_parse_library_implementations() {
        crate::sexpr::take_parse_log();
        crate::check(
            r#"(module (@use "walz:core" (type $result))
          (func $main (result (@inst $result i64 i32)) (@result.ok 42)))"#,
        )
        .unwrap();
        let calls = crate::sexpr::take_parse_log();
        for (name, text) in crate::standard_sources::LIBRARIES {
            assert!(
                !calls.contains(&crate::sexpr::parse_key(text)),
                "parsed unused library {name}"
            );
        }
    }

    #[test]
    fn parsing_cached_templates_does_not_share_import_aliases_or_hygiene() {
        let workers = (0..8)
            .map(|index| {
                std::thread::spawn(move || {
                    let source = format!(
                        r#"(module
              (@use "walz:core" (type $string) (func $string.concat $join{index}))
              (func $walz-core-{index} (result i32) (i32.const 0))
              (func $main (export "main") (param $value $string) (result $string)
                (call $join{index} $value $value)))"#
                    );
                    for _ in 0..4 {
                        let module = crate::check(&source).unwrap();
                        assert!(
                            module
                                .functions
                                .iter()
                                .any(|f| f.name == format!("$walz-core-{index}"))
                        );
                        let error = crate::check(
                            &source.replace(&format!("(call $join{index}"), "(call $missing"),
                        )
                        .unwrap_err();
                        assert_eq!(error.diagnostic().code, "E_CHECK");
                        assert!(
                            error.to_string().contains("unknown func `$missing`"),
                            "{error}"
                        );
                    }
                })
            })
            .collect::<Vec<_>>();
        for worker in workers {
            worker.join().unwrap();
        }
    }
}
