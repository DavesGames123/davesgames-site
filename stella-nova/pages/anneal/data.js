// ============================================================================
//  Anneal  ·  data.js — facts from the google/anneal repository
// ----------------------------------------------------------------------------
//  Every number that the article quotes is here. Source: the repository at
//  commit e99b752 (12 December 2026), its README, PRINCIPLES.md,
//  docs/alpha.md, docs/how-anneal-earns-trust.md and docs/architecture.md.
//  The project is BSD-2-Clause OR Apache-2.0 OR MIT, Copyright 2026 The
//  Fuchsia Authors. The text of the page is our own; the short code
//  excerpts in index.html carry that notice.
//
//  grep -n: "REPO"  "LINKS"  "STAGES"  "TCB"  "ZONES"  "PROFILES"  "TAINT"
// ============================================================================

export const REPO = {
  name: 'Anneal',
  owner: 'Google (copyright: The Fuchsia Authors)',
  tagline: 'Formal verification for Rust programs in Lean 4',
  version: '0.2.0-alpha',
  stage: 'Stage 0',
  commit: 'e99b752',
  commitDate: '12 December 2026',
  created: '24 November 2026',
  licence: 'BSD-2-Clause OR Apache-2.0 OR MIT',
  target: 'x86_64-unknown-linux-gnu',
  lean: 'Lean 4',
};

export const LINKS = {
  repo: 'https://github.com/google/anneal',
  site: 'https://anneal.rs',
  readme: 'https://github.com/google/anneal/blob/main/README.md',
  principles: 'https://github.com/google/anneal/blob/main/PRINCIPLES.md',
  trust: 'https://github.com/google/anneal/blob/main/docs/how-anneal-earns-trust.md',
  alpha: 'https://github.com/google/anneal/blob/main/docs/alpha.md',
  threat: 'https://github.com/google/anneal/blob/main/THREAT_MODEL.md',
  arch: 'https://github.com/google/anneal/blob/main/docs/architecture.md',
  example: 'https://github.com/google/anneal/tree/main/trusted/cargo-anneal/assets/scalar',
  leanMiri: 'https://github.com/proofs-rs/lean-miri',
  miniRust: 'https://github.com/minirust/minirust',
  miri: 'https://github.com/rust-lang/miri',
  lean: 'https://lean-lang.org',
  zerocopy: 'https://github.com/google/zerocopy',
};

// The six stages that `cargo anneal verify` prints, in order (verify.rs).
// zone: trusted | untrusted | human | host
export const STAGES = [
  { n: 1, name: 'Staging inputs and resolving request', zone: 'trusted',
    what: 'Reads request.json: the crate root and source files, the scope (one selected function, its concrete instances, or the whole crate), and which Lean modules are the specification and which are the proof. Every input is a clean relative path inside its source root; anything else is refused before work starts.',
    out: 'a staged copy of the inputs and their SHA-256 digests' },
  { n: 2, name: 'Capturing Rust MIR', zone: 'trusted',
    what: 'A pinned rustc compiles the crate with -Zmir-opt-level=0 and -Zmir-preserve-ub, so the compiler may not optimise away the code that would show undefined behaviour. A thin rustc_driver hook copies the MIR (after type checking, borrow checking and MIR cleanup) into Lean data, one to one, with no rewriting. It also records the target layout, feature gates, the panic strategy and the overflow-check setting. A construct outside the supported profile is refused here.',
    out: 'Captured.lean: the program as a Lean value' },
  { n: 3, name: 'Admitting Lean toolchain and locks', zone: 'trusted',
    what: 'Checks the Lean toolchain and the foundation libraries against pinned digests. An unpinned Lean is allowed only with --allow-unpinned-lean, which taints the receipt.',
    out: 'a toolchain that matches its lock' },
  { n: 4, name: 'Checking specification preflight', zone: 'human',
    what: 'Parses each specification module against a closed allow-list of declarative syntax before Lean ever runs it: no metaprograms, no compiler overrides, no custom axioms. The specification is the part a person must read, so it must stay plain.',
    out: 'specification modules that are data, not programs' },
  { n: 5, name: 'Elaborating Lean modules', zone: 'untrusted',
    what: 'Lean elaborates the specification, the captured program and the proof. Proof modules may use any tactic or metaprogram, so on Linux this runs in an OS sandbox (bubblewrap, or Landlock with seccomp): no network, read-only inputs. Turning the sandbox off taints the receipt.',
    out: 'compiled .olean files and proof terms' },
  { n: 6, name: 'Auditing kernel replay and input bindings', zone: 'trusted',
    what: 'Replays the proof terms through Lean\'s small kernel, rejects sorry, custom axioms, native_decide and compiler overrides that the proof reaches, checks that every symbol in the top-level theorem statement comes from a trusted place, and binds the input digests into the receipt.',
    out: 'the receipt, Schema v3 JSON, and a human card' },
];

// The four trusted components (README and how-anneal-earns-trust.md).
export const TCB = [
  ['Compiler-to-MIR capture', 'Copies rustc\'s MIR into Lean data without changing its meaning, and records flags, target layout and scope.'],
  ['Boundary and specification auditing', 'Stops untrusted Lean from slipping past the kernel through macros, elaborators, namespaces or compiler overrides.'],
  ['Orchestration and receipt integrity', 'Binds the sources, the compiler setup, the specifications and the result into one auditable receipt.'],
  ['Mechanized Rust MIR semantics', 'The Lean definition of what each MIR statement does. A mismatch with real Rust is a direct soundness risk.'],
];

// Lines in all .lean or .rs files under each folder at commit e99b752,
// tests included (find | xargs cat | wc -l).
export const ZONES = [
  { key: 'trusted-lean', label: 'trusted/ Lean (semantics, theorems)', lines: 61258, zone: 'trusted' },
  { key: 'trusted-rs', label: 'trusted/ Rust (capture, audit, cargo-anneal)', lines: 195943, zone: 'trusted' },
  { key: 'correspondence', label: 'correspondence/ Lean (links to lean-miri, MiniRust)', lines: 98027, zone: 'ground' },
  { key: 'theory', label: 'theory/ Lean (proof library, tactics)', lines: 494659, zone: 'untrusted' },
  { key: 'tools', label: 'tools/ Rust (spec lowering, scaffolding)', lines: 132265, zone: 'untrusted' },
];

// Profile v1 (default) and v2 (experimental), summarised from docs/alpha.md.
export const PROFILES = [
  { id: 'v1', name: 'Profile v1 (default)',
    yes: ['bool, char, i8 to i128, u8 to u128, isize, usize', '(), !, Ordering, fieldless crate-local enums', 'wrapping, unchecked and overflow-pair arithmetic, comparisons, int-to-int casts', 'Goto, SwitchInt, Return, Assert, direct calls to crate-local functions'],
    no: ['references and raw pointers', 'slices, arrays, structs, payload enums', 'floats, closures, trait objects', 'Drop, unwinding, inline assembly'] },
  { id: 'v2', name: 'Profile v2 (experimental)',
    yes: ['borrowed slices and one-level references', 'raw pointers (but not mixed with references in one body)', 'structs, arrays, payload enums, Option, Result', 'Vec and Box with the global allocator'],
    no: ['a pointer aliasing model (Stacked or Tree Borrows)', 'bodies that mix references and raw pointers', 'calls to unsafe fn (callee contracts not yet checked)', 'a universal proof against lean-miri (canaries only)'] },
];

// Relaxation flags: each one taints the receipt (Receipt Schema v3).
export const TAINT = [
  ['--allow-sorry-in-proof', 'sorry_in_proof'],
  ['--allow-unsandboxed-elaboration', 'unsandboxed_elaboration'],
  ['--allow-unpinned-lean', 'unpinned_lean'],
  ['--allow-unstable-feature', 'unmodeled_unstable_features'],
  ['--allow-stdlib-crate', 'unauthenticated_stdlib_crate'],
];

// The capture limits quoted in the text (docs/alpha.md).
export const LIMITS = { instances: 512, chain: 32, childTimeout: 600, leanMemFloorMiB: 4096 };
