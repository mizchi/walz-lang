/- An executable finite-trace contract for explicit resource loan events.
   It does not prove source extraction, Canonical ABI lowering or liveness. -/
import Lean
namespace Walz.ResourceLoans
structure Event where
  op : Nat
  a : Nat := 0
  b : Nat := 0
  c : Nat := 0
  start : Nat := 0
  stop : Nat := 1
  deriving Repr
structure Loan where
  id : Nat
  owner : Nat
  ty : Nat
  task : Nat
  parent : Option Nat
  phase : Nat := 1
  deriving Repr
structure State where
  owners : List (Nat × Nat) := []
  used : List Nat := []
  tasks : List (Nat × Nat) := []
  loans : List Loan := []
  deriving Repr

def shape (e : Event) : Bool :=
  e.start ≤ e.stop && e.stop ≤ 1048576 &&
  match e.op with
  | 0 | 2 => e.a < 4096 && e.b < 4096 && e.c == 0
  | 1 => e.a < 4096 && e.b < 4096 && e.c < 4096
  | 4 | 5 | 13 => e.a < 4096 && e.b < 4096 && e.c < 1024
  | 6 => e.a < 4096 && e.b < 1024 && e.c == 0
  | 3 | 7 | 8 | 9 | 10 | 11 | 14 => e.a < 1024 && e.b == 0 && e.c == 0
  | 12 => e.a == 0 && e.b == 0 && e.c == 0
  | _ => false

def lookup (xs : List (Nat × Nat)) (id : Nat) : Option Nat :=
  (xs.find? (fun x => x.1 == id)).map (·.2)
def phase (s : State) (task : Nat) : Nat := (lookup s.tasks task).getD 0
def running (s : State) (task : Nat) : Bool := phase s task == 1 || phase s task == 2
def setTask (s : State) (task value : Nat) : State :=
  {s with tasks := (task,value) :: s.tasks.filter (fun x => x.1 != task)}
def loan (s : State) (id : Nat) : Option Loan := s.loans.find? (fun l => l.id == id)
def unLent (s : State) (owner : Nat) : Bool :=
  s.loans.all (fun l => l.owner != owner || l.phase == 3)
def noChild (s : State) (id : Nat) : Bool :=
  s.loans.all (fun l => l.parent != some id || l.phase == 3)
def noBorrow (s : State) (task : Nat) : Bool :=
  s.loans.all (fun l => l.task != task || l.phase != 1)
abbrev Outputs := List (Nat × Nat)
def validOutputs (outputs : Outputs) : Bool :=
  outputs.length ≤ 256 && (outputs.map (·.1)).eraseDups.length == outputs.length &&
    outputs.all (fun p => p.1 < 4096 && p.2 < 4096)
def finish (outputs : Outputs) (s : State) : Bool :=
  s.owners.length == outputs.length && outputs.all (fun p => lookup s.owners p.1 == some p.2) && s.tasks.all (fun t => t.2 == 5) && s.loans.all (fun l => l.phase == 3)

def lend (s : State) (id owner ty task : Nat) (parent : Option Nat) : Option State := do
  if (loan s id).isSome || !running s task then none else
    some {s with loans := {id,owner,ty,task,parent} :: s.loans}

def step (outputs : Outputs) (s : State) (e : Event) : Option State := do
  if !shape e then none else
  match e.op with
  | 0 =>
    if e.a ∈ s.used then none else
      some {s with owners := (e.a,e.b) :: s.owners, used := e.a :: s.used}
  | 1 | 2 =>
    let ty ← lookup s.owners e.a
    if ty != (if e.op == 1 then e.c else e.b) || !unLent s e.a then none else
    if e.op == 1 then
      if e.b ∈ s.used then none else
        some {s with owners := (e.b,ty) :: s.owners.filter (fun x => x.1 != e.a), used := e.b :: s.used}
    else some {s with owners := s.owners.filter (fun x => x.1 != e.a)}
  | 3 => if phase s e.a != 0 then none else some (setTask s e.a 1)
  | 4 =>
    let ty ← lookup s.owners e.b
    lend s e.a e.b ty e.c none
  | 13 =>
    let p ← loan s e.b
    if p.phase != 1 then none else lend s e.a p.owner p.ty e.c (some e.b)
  | 5 | 6 =>
    let p ← loan s e.a
    let task := if e.op == 5 then e.c else e.b
    if p.phase != 1 || p.task != task || !running s task then none else
    if e.op == 5 then if p.ty == e.b then some s else none
    else if noChild s e.a then
      some {s with loans := s.loans.map (fun l => if l.id == e.a then {l with phase := 2} else l)}
    else none
  | 7 => if running s e.a then some s else none
  | 8 => if running s e.a then some (setTask s e.a 2) else none
  | 9 | 10 | 14 =>
    if !running s e.a || !noBorrow s e.a || (e.op == 10 && phase s e.a != 2) then none else
      some (setTask s e.a (if e.op == 14 then 6 else if e.op == 9 then 3 else 4))
  | 11 =>
    if phase s e.a != 3 && phase s e.a != 4 && phase s e.a != 6 then none else
      some {(setTask s e.a 5) with loans := s.loans.map (fun l => if l.task == e.a then {l with phase := 3} else l)}
  | 12 => if finish outputs s then some s else none
  | _ => none

def checkOutputs (events : List Event) (outputs : Outputs) : Bool :=
  validOutputs outputs &&
  !events.isEmpty && events.length ≤ 32768 &&
  (events.getLast?).any (·.op == 12) &&
  (events.dropLast.all (·.op != 12)) &&
  ((events.foldlM (step outputs) ({} : State)) : Option State).isSome

def check (events : List Event) : Bool := checkOutputs events []

#guard check [{op := 12}]
#guard check [{op := 0, b := 7}, {op := 2, b := 7}, {op := 12}]
#guard !check [{op := 0, b := 7}, {op := 12}]
#guard !check [{op := 0, b := 7}, {op := 3}, {op := 4}, {op := 9}, {op := 12}]

#guard checkOutputs [{op := 0, b := 7}, {op := 12}] [(0,7)]
#guard !checkOutputs [{op := 0, b := 7}, {op := 12}] [(0,8)]
#guard !checkOutputs [{op := 0, b := 7}, {op := 12}] [(0,7),(0,7)]
#guard check [{op := 0, b := 7}, {op := 3}, {op := 4}, {op := 6}, {op := 14}, {op := 11}, {op := 2, b := 7}, {op := 12}]
#guard !check [{op := 0, b := 7}, {op := 3}, {op := 4}, {op := 14}, {op := 11}, {op := 2, b := 7}, {op := 12}]

open Lean in
def parseEvent (j : Json) : Except String Event := do
  let op ← j.getObjValAs? Nat "op"
  let a ← j.getObjValAs? Nat "a"
  let b ← j.getObjValAs? Nat "b"
  let c ← j.getObjValAs? Nat "c"
  let start ← j.getObjValAs? Nat "start"
  let stop ← j.getObjValAs? Nat "end"
  return {op, a, b, c, start, stop}
open Lean in
def parseOutput (j : Json) : Except String (Nat × Nat) := do
  return (← j.getObjValAs? Nat "owner", ← j.getObjValAs? Nat "identity")
open Lean in
def contract (j : Json) : Except String Bool := do
  match j.getArr? with
  | .ok events => return check (← events.toList.mapM parseEvent)
  | .error _ =>
    let version ← j.getObjValAs? Nat "version"
    if version != 2 then throw "unsupported resource contract version"
    let events ← (← (← j.getObjVal? "events").getArr?).toList.mapM parseEvent
    let outputs ← (← (← j.getObjVal? "outputs").getArr?).toList.mapM parseOutput
    return checkOutputs events outputs
open Lean in
def verifyJson (j : Json) : Bool := (contract j).toOption.getD false
end Walz.ResourceLoans

def main (args : List String) : IO UInt32 := do
  let [path] := args | return 2
  let source ← IO.FS.readFile path
  match Lean.Json.parse source >>= Lean.Json.getArr? with
  | .error message => IO.eprintln message; return 1
  | .ok traces =>
    for trace in traces do
      IO.println (if Walz.ResourceLoans.verifyJson trace then "true" else "false")
    return 0
