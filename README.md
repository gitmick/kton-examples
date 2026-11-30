# kton examples

Small, self-contained examples for the **kton** substrate (plankton + nekton). Each one both
**creates** records and **uses** them, and renders the resulting graph in a viewer so you see exactly
what came out. This repo also holds a curated set of example nekton **templates** (see the end).

Live viewer: **https://gitmick.github.io/kton-examples/**

**To use kton, start with the [kton cockpit](https://github.com/kton-protocol/kton-cockpit)**: one
`cockpit` command that records runs, signs what you say about them and answers questions over your
registries and the ones you trust. These examples show what is underneath it: they call the two kernels,
`plankton` and `nekton`, directly, so every record and every check is visible.

## The one thing to understand first: a registry

A plankton **registry is just a directory** where records are filed, the *store*. You name it two
interchangeable ways: the `PLANKTON_DIR=<dir>` environment variable (`NEKTON_DIR` for nekton), or the
`--registry <dir>` flag on commands that write to a store (`add`, and `author --add`). `--registry X`
is simply `PLANKTON_DIR=X` for that one command. A different directory is a different, independent
registry. Registries federate by being *read together*: a query pointed at several with `--source`
converges on one lineage by content hash, nothing copied, no server, no shared folder (`plankton mirror`
copies records into one store only as an optimization). Every example makes this explicit in its
`run.sh`.

(A registry is a store, not an *execution environment* like a container, an OS, or a tool call, which
is what actually runs your code. That is a separate thing plankton can record; do not confuse the
two.)

## Naming conventions used across the examples

- **Files** are ordinary files; plankton stores none of their bytes, only their `sha256:` content
  hash. `plankton hash <file>` prints that hash in the exact `sha256:<hex>` form the queries expect.
- **`<name>.foton.json`** - a signed foton envelope (a recorded computation).
- **`<who>.key` / `<who>.pub`** - one identity's private / public Ed25519 key.
- **Query by what you have:** `plankton producer <outputHash>` (who made it), `plankton uses
  <inputHash>` (who consumed it), `plankton lineage <hash>` (the whole ancestry).

## The examples

| # | example | teaches |
|---|---|---|
| 01 | `hello-foton` | the smallest create + use: record a foton, then show / verify / query it |
| 02 | `federation` | two registries read together as one lineage by hash (`--source`); mirror is an optimization |
| 03 | `reproduce` | re-derive an output and prove it matches (L0), tampered gives none |
| 04 | `claim` | nekton records a signed opinion about a foton; the two layers join by hash |
| 05 | `review-scope` | a chain of signed claims sealed by one head, tamper-evident as a whole |
| 06 | `nanopub-rdf` | both layers export to RDF that merges at shared hash IRIs |
| 07 | `identity` | a key is an identity: trace a model's claims, then bind a key to a name |
| 08 | `sigstore-github` | sign a record with your GitHub identity (Sigstore keyless: Fulcio + Rekor) |
| 09 | `environment` | the whole arc: local run -> pinned docker -> a spectrum (one foton per R test) -> verify the image qualifies |
| 10 | `tool-spectrum` | really run an R test suite twice, and see in the graph which tests reproduce identically (L0) vs only after a normalizer (L1) |
| 11 | `review-template` | author reviews from a template (approve/reject + file comment), federate the template, and test review completeness with SPARQL — strongest when the check is a foton (nekton in, verdict out) |
| 12 | `submission` | capstone: a regulated popPK submission across three orgs, verified by the agency with zero trust, gated by a SPARQL release query the agency records as a verdict-foton |
| 13 | `foreign-verify` | a kton record verified by a non-kton tool (standard DSSE + Ed25519, no kton code) - records are copyable between tools |
| 14 | `fetch` | resolve a content hash to its bytes via a signed `dcat:downloadURL`, re-hash on arrival, reject a forged mirror - the content-present verification tier |
| 15 | `attach-material` | bind external evidence (Sigstore/Rekor/RFC 3161/eIDAS) to a record: kton carries it and never evaluates it, and a foton id is not its payload hash |
| 16 | `reuse-cache` | the action key: has this been computed before? - and why a cache HIT is not an answer |
| 17 | `reproductions` | ↻N independent signers for one output, and how a relabelled keyid inflates it until you pass `--trust-keys` |
| 18 | `run-rerun-review` | an agent runs, a person reruns (same foton, two signatures), two people review in a scope of their own, and one SPARQL rule decides: four eyes, people only, nobody approving their own work |

## Run them yourself

The examples assume `plankton` and `nekton` are installed and on your PATH (the `kton` command only for
example 14). Some examples also use common tools; CI installs the same set:

- `jq` (02, 14, `lib/records.sh`) and `python3` (05, 07, 08, 10, 11, 12, 13, 15, 16, 17, and the graph snapshot
  every example writes);
- the Python packages `cryptography` (13, 15) and `rdflib` (11, 12);
- `Rscript` (10, 12), and `cosign` for the step of 08 you run by hand.

A missing one makes the example stop with a message rather than skip a check. Then just:

```
bash examples/01-hello-foton/run.sh
```

Each run writes its graph data under `docs/data/<name>/` and prints a `SEE IT:` line. To view
locally, serve `docs/` (`python3 -m http.server -d docs`) and open the printed URL; on GitHub Pages
the graphs are already live.

> `docs/data/<name>/{union,keys,names}.json` are **viewer-only** artifacts (built by
> `viewer/build_union.py` from the registries) - no kernel ever reads them. They are a rendering of the
> records, not the records themselves, so a truncated or edited `union.json` is a viewer concern, never a
> provenance one. (Relatedly, to find where a *shared input* was consumed use `plankton uses` - the
> downstream join - not `producer`/`lineage`, which walk toward the roots.)

<details><summary>Not installed yet?</summary>

The reference implementation is [kton-protocol/kton](https://github.com/kton-protocol/kton); the
examples run against **v0.4.0**. Its [releases](https://github.com/kton-protocol/kton/releases) carry one
archive per platform with a `.sha256` beside it - verify it, then put `plankton`, `nekton` and `kton` on
your PATH (or into this repo's `bin/`, which the run scripts also add to PATH). The repository README
has the exact commands. With Go 1.25 or newer, `go install` works too (kton.dev's import paths use the
`go-import` subdirectory field, which Go reads from 1.25 on; older Go builds the modules, but resolves
`kton.dev` only through the default module proxy):

```
go install kton.dev/plankton/cmd/plankton@v0.4.0   # needed by every example
go install kton.dev/nekton/cmd/nekton@v0.4.0       # needed from example 04 on
go install kton.dev/kton/cmd/kton@v0.4.0           # OPTIONAL: only example 14 (kton fetch)
```

Without installing anything you can still follow every example through its README and the
[live graphs](https://gitmick.github.io/kton-examples/).
</details>

## What is NOT here

Private keys never enter the repository: each example writes its (demo) keys to `~/.cache/kton-examples/keys/<example>/` (`KTON_EXAMPLE_KEYS` to move it; `lib/common.sh`), the rule a kton cockpit enforces. The kton binaries are git-ignored - this is a public repo.

`examples/*/.work/` is a split: the **data** an example reads and writes stays tracked, because every
foton's recorded input/output carries a raw permalink to it, so you can fetch the exact bytes behind
any node in the graph. Everything a run **derives** from that data - the registries, the public keys,
the signed envelopes, the RDF exports, the generated claim specs - is ignored: it is rewritten on
every run with a fresh keypair, so it can never diff cleanly, and nothing links to it.
`bin/check-permalinks.py` holds the two halves together, failing CI if a carried permalink ever names
a file this repo does not publish.

The committed graph snapshots under `docs/data/` are **reproducible**: each example derives its demo
keys from a fixed seed (`keygen --seed`, via `demoseed` in `lib/common.sh`) and stamps a fixed
`--when`, so re-running an example reproduces its snapshot byte-for-byte instead of only differing by
a fresh key. Those seeds are published strings — the keys are demo fixtures and worthless; real use
is plain `keygen` with no `--seed`. Two examples stay volatile deliberately: `10-tool-spectrum` and
`12-submission` print a banner with a pid, a wall clock and a random nonce, which is the very thing that makes their L0-vs-L1
distinction demonstrable.

## Curated nekton templates

`templates/` + `.kton/aliases.json` are **application/example content, not the protocol.** The kton kernel
is ontology-free: it stores signed subject-predicate-object claims and treats every predicate as an
opaque IRI it never interprets (spec Clause 7). Which predicates exist, and any templates for
authoring them, are *federated data*, deliberately kept out of the protocol repo.

- **`.kton/aliases.json`** (where the cockpit reads it, SPEC since v0.5.0) - CURIE/term sugar that resolves to canonical IRIs *before* a claim is built, so
  the signed wire form always carries the full IRI. Vocabulary policy: reuse a published ontology
  wherever one fits - **PROV** (lineage), **PAV** (`pav:createdBy` and the authoring terms), **DCAT**
  (`dcat:downloadURL` for location), **schema.org** (`AcceptAction`/`RejectAction` for a review verdict),
  the **W3C Security Vocabulary** (`sec:controller` for a key -> principal binding), **OWL/SKOS**
  (equivalence/hierarchy). The regulated **`qa:*`**
  terms are reserved for a quality process that actually keeps records; an ordinary review uses
  `nk:reviewed`, because no published ontology defines a `reviewed by` property (F-043).
- **`templates/`** - example authoring templates (`kton.dev/template/v0`) consumed by `nekton
  annotate`: `prov-derived-from.json` (a plain PROV lineage claim, the minimal mechanism demo);
  `review-decision.json` (a general review: approve/reject a foton with `nk:reviewed` +
  `schema:AcceptAction`/`RejectAction` and a file comment - see [example 11](examples/11-review-template/));
  `qa-review.json`, `qa-tool-validation.json`, `risk-accept.json` (quality-process examples);
  `election-vote-initialised.json`, `election-count-finished.json` (a liquid-democracy governance
  example); `pmx-model-role.json` (a pharmacometrics domain example).

```sh
NEKTON_TEMPLATES=./templates NEKTON_ALIASES=./.kton/aliases.json \
  nekton annotate <subject> --template prov/derived-from --set ... --sign key.key
```

These illustrate the template/alias *mechanism*. Curate additions deliberately: an example here is a
suggestion, not a standard, the normative vocabulary policy lives in the protocol's
`spec/vocabulary.md`.

## License

[Apache License 2.0](LICENSE), the same licence as the
[kton](https://github.com/kton-protocol/kton) reference implementation this repository demonstrates.
See [NOTICE](NOTICE) — in particular for the demo keys, whose seeds are published strings.
