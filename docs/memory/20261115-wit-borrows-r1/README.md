# Initial WIT borrow retention capture

This capture precedes the explicit ABI-allocation assertions in the
[final v2 suite](../20261115-wit-borrows-r2/README.md). Its
[report](report.json), passing logs and historical Red reproducers are retained.
Recorder/fixture copies are in `target/wit-borrow-final-capture`.

Red logs identify successive development failures: closed objects retained in
capture tables, saved Result.err stacks retaining arguments, aliased tables,
and the missing delayed-acknowledgement fixture case. Later source additions
mean these are not paired timing benchmarks. Source hashes identify the final
v1 inputs; v2 records the extended checks separately.
