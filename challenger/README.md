# Rust challenger (benchmark-only)

Phase 01 comparison artifact, not a shipped dependency. It mirrors the pure
admission rule in `../src/policy.ts` through a Node-API binding so the
performance gate can measure the full binding path in the same Node host.

Build (requires cargo):

```sh
cargo build --release
cp target/release/libtemporal_challenger.so temporal_challenger.node   # Linux
# macOS: libtemporal_challenger.dylib; Windows: temporal_challenger.dll
```

`test/challenger.test.ts` verifies parity with the TypeScript rule and skips
cleanly when the binding is absent.
