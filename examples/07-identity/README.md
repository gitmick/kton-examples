# 07 - identity

Every record so far was signed, and we kept saying "signed by a key" and "the keyid is what is real".
This example is about that: **a key is an identity**. It answers two different questions:

1. *Which model (or person) made this claim?* - trace it by keyid. Give a model its own key and every
   claim it makes is attributable to it.
2. *Who is that key, really?* - a separate, signed statement binds a key to a named principal. You
   believe it only if you trust whoever signed that binding.

Assumes `nekton` is on your PATH. (Claims are introduced in [example 04](../04-claim/).) Both parts
below are runnable now; what is and is not yet shipped for the *strongest* form of identity is set
out where that form is defined, in [How identity works in kton](#how-identity-works-in-kton).

## Part 1 - a key is an identity (self-asserted)

**1. Give each model its own key, and capture its keyid.** The **keyid** is the fingerprint of the
public key: it *is* the cryptographic identity.

```
nekton keygen model-a ; nekton keygen model-b
MODEL_A=$(nekton keyid model-a.pub)          # the id claims carry, asked for rather than parsed out
MODEL_B=$(nekton keyid model-b.pub)
echo "$MODEL_A $MODEL_B"          # e.g. <model-a keyid> <model-b keyid>
```

**2. Each model signs a claim with its key.** A claim spec is a small JSON file. (`nk:` is kton's
native namespace, `https://kton.dev/v/`; the kernel stores the predicate as an opaque term and never
interprets it.) `--add` files each claim as it signs it.

```
cat > model-a.spec.json <<'JSON'
{ "subject":[{"uri":"urn:result:auc"}], "predicate":"nk:assessed",
  "object":{"value":"AUC is within the expected range"},
  "by":"model-a-1.0", "when":"2026-07-16T00:00:00Z" }
JSON
cat > model-b.spec.json <<'JSON'
{ "subject":[{"uri":"urn:result:auc"}], "predicate":"nk:assessed",
  "object":{"value":"AUC looks plausible"},
  "by":"model-b-2.0", "when":"2026-07-16T00:00:00Z" }
JSON
nekton claim model-a.spec.json   model-a.key   --add
nekton claim model-b.spec.json model-b.key --add
```

**3. Trace which claims came from which model, by keyid.**

```
nekton by signer "$MODEL_A"
# sha256:...  predicate=nk:assessed  by=model-a-1.0  declared-keyid=<model-a keyid> (unverified)
nekton by signer "$MODEL_B"
# sha256:...  predicate=nk:assessed  by=model-b-2.0  declared-keyid=<model-b keyid> (unverified)
```

That is the whole mechanism: **give a model a key, and every claim it makes is attributable to that
key.** `by=model-a-1.0` is a self-asserted *label*, anyone could type it; the keyid is the
cryptographic fact.

## Part 2 - binding a key to a named model (attested)

Part 1 shows *that* a key made a claim, not *who* the key is. Who says keyid `$MODEL_A` really belongs to
`model-a-1.0`? An **authority** signs an identity claim ABOUT the key. That claim is a lightweight
**Verifiable Credential**: *this key `sec:controller` this principal*. Two decisions make it merge with
the rest of the graph:

- the **key** is named by its content-addressed IRI `https://kton.dev/o/<full key hash>` (the same
  `pk:` namespace file/foton hashes use), typed `sec:Multikey`. The `keyid` is just that hash's first
  16 hex - a display fingerprint, not a separate identifier.
- the **predicate** is `sec:controller` from the **W3C Security Vocabulary** (the same vocabulary DIDs
  and Verifiable Credentials use), and the **principal** is a real IRI (`model:...`, or `did:web:...`
  for a person), not a bare string - so it joins the RDF export in [example 06](../06-nanopub-rdf/).

```
nekton keygen deployer
# the key's IRI is its full content hash; keyid = its first 16 hex
KEYIRI="https://kton.dev/o/$(python3 -c "import hashlib;print(hashlib.sha256(bytes.fromhex(open('model-a.pub').read().strip())).hexdigest())")"
printf '{"subject":[{"uri":"%s"}],"predicate":"https://w3id.org/security#controller","object":{"id":"model:example-lab/model-a-1.0"},"by":"CN=Deployment","when":"2026-07-16T00:00:00Z"}' \
  "$KEYIRI" > identity.spec.json
nekton claim identity.spec.json deployer.key --add
nekton about "$KEYIRI"
# sha256:...  predicate=https://w3id.org/security#controller  by=CN=Deployment  declared-keyid=<deployer keyid> (unverified)
```

The predicate is written as a full IRI because the bare `nekton claim` path stores it verbatim; the
`sec:controller` / `actsAs` aliases in `.kton/aliases.json` resolve to exactly this IRI when you author via
`nekton annotate` instead. A consumer resolves key -> principal via the claim, and **believes it only
if they trust the deployer's key**. It is still one claim, one signer; no new machinery.

## How identity works in kton

- **The kernel binds a record to a key, nothing more.** It knows keyids, never who a key belongs to.
  A pubkey is itself content-addressed (`keyid = fingerprint`), so it can be a subject of claims,
  pinned, and federated like anything else.
- **Identity is a separate, single-signed claim:** *key K acts as principal P, vouched by authority
  A.* One claim, one signer. Two parties vouching for the same key is just two matching claims, not a
  multi-signature, so nothing about the kernel changes.
- **Three assurance tiers**, weakest to strongest:
  - **self-asserted** - the `by` label (Part 1). Zero proof.
  - **attested** - a signed `sec:controller` claim (a Verifiable Credential) by someone you trust (Part 2).
  - **authority-backed** *(partially shipped)* - a certificate or an allow-list from a trusted issuer.
    For a **person** this is now real in [example 08](../08-sigstore-github/): **Sigstore** keyless — you
    prove who you are to GitHub over **OIDC** (OpenID Connect, the standard way to prove an identity
    through a provider you already have: [openid.net](https://openid.net/developers/how-connect-works/)),
    **Fulcio** issues a short-lived certificate binding that identity to a throwaway key, and the
    signature is published in **Rekor**, a public append-only transparency log. Still pending:
    **SSH signatures** (a GitHub / `allowed_signers` principal) and a **model-CA** for a model. These
    schemes need network and OS tooling, so they live in the cockpit (`kton`), not the kernels.
- **Trust policy** - which authorities and identities you accept - is a consumer decision, never the
  kernel's.

> **Vocabulary (settled).** A key is named by its content-addressed IRI (`pk:<full hash>`, type
> `sec:Multikey`); the binding predicate is `sec:controller` from the W3C Security Vocabulary, with
> `actsAs` kept only as an alias for it; the principal is an IRI. This is deliberately the DID /
> Verifiable-Credential vocabulary, so the authority-backed tier (a Fulcio certificate in
> [example 08](../08-sigstore-github/) is exactly a `sec:controller` statement) needs no re-do.

## Run

```
bash run.sh
```

## See it

The viewer colours records by their signer. Crucially, a signer's **label is the principal from its
signed `sec:controller` claim where one exists** - so the model-a key shows as `model-a-1.0` (what the
deployer *signed*), not a site-operator keyfile name. A key with no such binding falls back to its
keyfile label, which is a site label, not attested - the difference the whole example is about. One
caveat the viewer cannot show in a single label: it renders the *claimed* principal from the signed
binding, not a trust decision. As Part 2 insists, you believe that binding only if you trust the key
that signed it - and which authority vouched, and whether you trust it, is exactly what the viewer does
not display. The label is "who this key claims to be, per a signature," never "verified identity."

[Open the graph](https://gitmick.github.io/kton-examples/viewer.html?union=data/07-identity/union.json&keys=data/07-identity/keys.json&names=data/07-identity/names.json)

*(a pre-generated snapshot of the canonical `run.sh`, checked into the repo — not your own local registry)*
