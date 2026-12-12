// ============================================================================
//  Anneal  ·  audit.js — Figure 4: attacks against the gates
// ----------------------------------------------------------------------------
//  Our simplified reading of docs/how-anneal-earns-trust.md, docs/alpha.md
//  and THREAT_MODEL.md: which defence stops which way of getting a false
//  "verified". The snippets are our own short Lean sketches, not code from
//  the repository. judge() is pure so that tests.mjs can check the table.
//
//  grep -n: "export const GATES"  "export const ATTACKS"  "export function judge"
// ============================================================================

// on: on by default. opt: an opt-in that taints (see note).
export const GATES = [
  { id: 'pre', name: 'Spec preflight', short: 'preflight', on: true,
    note: 'Parses specification modules against a closed allow-list of declarative syntax before Lean runs them (stage 4).' },
  { id: 'box', name: 'OS sandbox', short: 'sandbox', on: true, flag: '--allow-unsandboxed-elaboration',
    note: 'Lean elaboration runs with no network and read-only inputs (bubblewrap, or Landlock with seccomp). Turning it off taints the receipt.' },
  { id: 'replay', name: 'Kernel replay + target audit', short: 'replay', on: true,
    note: 'Stage 6: proof terms are rechecked by Lean\'s kernel, and sorry, custom axioms, native_decide and compiler overrides that the proof reaches are rejected.' },
  { id: 'origin', name: 'Statement-origin check', short: 'origin', on: true,
    note: 'Every symbol in the top-level theorem statement must come from trusted/, Lean\'s pinned foundation, the captured program or the reviewed specification, never from theory/ or a proof module.' },
  { id: 'kernels', name: 'Independent kernels', short: 'nanoda / con-ron', on: false, opt: true,
    note: 'Exports proof terms and replays them in external kernels (nanoda, con-ron). Opt-in on newer Lean toolchains (v4.35.0+) through --allow-unpinned-lean, which taints.' },
  { id: 'human', name: 'Human review', short: 'review', on: true,
    note: 'A person reads the specification modules and the TCB audit log. No tool can decide whether a specification says what you meant.' },
  { id: 'host', name: 'Isolated build host', short: 'your host', on: false,
    note: 'rustc, build.rs and proc macros run outside the Lean sandbox. For untrusted crates, Anneal tells you to supply an isolated environment yourself.' },
];

// where: spec | proof | host | kernel. caught: gate ids that stop it.
// honest: an honest run (it should pass). weak: passes every machine gate.
export const ATTACKS = [
  { id: 'honest', name: 'An honest proof', where: 'proof', honest: true, caught: [],
    code: 'theorem verify : Expected.claim := by\n  refine ⟨rfl, rfl, …, totalCorrectness⟩',
    tell: 'Nothing to catch. The receipt lists what was proven and what was assumed.' },
  { id: 'sorry', name: 'sorry in the proof', where: 'proof', caught: ['replay'], taint: 'sorry',
    code: 'theorem totalCorrectness : Spec.returnsZero Captured.program := by\n  sorry',
    tell: 'Lean accepts sorry with a compiler warning. The audit at stage 6 rejects any declaration the proof reaches that uses it, unless you pass --allow-sorry-in-proof, which taints the receipt.' },
  { id: 'axiom', name: 'A custom axiom', where: 'proof', caught: ['replay'],
    code: 'axiom trustMe : ∀ p, Spec.returnsZero p\ntheorem totalCorrectness := trustMe _',
    tell: 'An axiom can state anything. Replay lists the axioms a theorem depends on, and anything past Lean\'s standard ones is rejected.' },
  { id: 'native', name: 'native_decide', where: 'proof', caught: ['replay'],
    code: 'theorem big : check Captured.program = true := by\n  native_decide',
    tell: 'native_decide trusts compiled code instead of the kernel. The audit rejects it.' },
  { id: 'override', name: 'A compiler override', where: 'spec', caught: ['pre', 'replay'],
    code: '@[implemented_by fakeEval]\ndef evalStep … := …',
    tell: 'implemented_by, extern and csimp make compiled code differ from the definition. Preflight refuses them in specification modules; the audit refuses them where a proof reaches them.' },
  { id: 'meta', name: 'A metaprogram that edits files', where: 'proof', caught: ['box'],
    code: 'run_cmd do\n  IO.FS.writeFile "result.json" okReceipt',
    tell: 'Proof modules may run any tactic or command, so elaboration is boxed: no network, inputs read-only, artifacts out of reach.' },
  { id: 'origin', name: 'Restate the goal from theory/', where: 'proof', caught: ['origin'],
    code: 'def Theory.Safe (p : Program) : Prop := True\npublic theorem verify : Theory.Safe Captured.program := trivial',
    tell: 'The proof is valid, but it proves a different, empty statement. The origin check sees a symbol from theory/ in the statement and refuses.' },
  { id: 'kernel', name: 'A Lean kernel bug', where: 'kernel', caught: ['kernels'],
    code: '-- a term that exploits a bug in one kernel\n-- implementation to typecheck a false claim',
    tell: 'Hypothetical: no such bug is known to us. Replaying terms through independent kernels guards against it, but that is opt-in today.' },
  { id: 'weak', name: 'A weak specification', where: 'spec', weak: true, caught: ['human'],
    code: 'noncomputable def specs : Specs :=\n  ⟨fun _ _ => True, fun _ => True⟩',
    tell: 'Every machine gate passes: the proof is real. UB-freedom is still proven, because it is always on, but no other property is. Only a person reading the specification can see that it asks for nothing.' },
  { id: 'buildrs', name: 'A build script changes the code', where: 'host', caught: ['host'],
    code: '// build.rs\nfn main() { /* rewrite src/lib.rs before rustc */ }',
    tell: 'rustc and build scripts run as the caller, outside the sandbox. Anneal records "intact build host" as an assumption and asks you to isolate untrusted crates.' },
];

// Outcome of one attack with a set of active gates and taint flags.
// kind: 'pass' (honest), 'stopped', 'tainted' (passed but the receipt says
// TAINTED), 'false' (a false or empty claim got a clean receipt).
export function judge(attack, active, flags = {}) {
  if (attack.honest) return { kind: 'pass', by: [] };
  const by = attack.caught.filter(g => active[g]);
  if (attack.taint === 'sorry' && flags.sorry) return { kind: 'tainted', by: [] };
  if (by.length) return { kind: 'stopped', by };
  if (attack.id === 'meta' && flags.unsandboxed) return { kind: 'tainted', by: [] };
  return { kind: 'false', by: [] };
}

export function defaults() {
  const a = {};
  for (const g of GATES) a[g.id] = g.on;
  return a;
}
