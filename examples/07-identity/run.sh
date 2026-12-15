#!/usr/bin/env bash
# 07 - identity: a key IS an identity. Give a model its own signing key and you can trace exactly
# which claims came from which model. Then: who says a key belongs to a named model? A separate,
# single-signed claim - so a model attribution is verifiable, not just asserted.
set -euo pipefail
cd "$(dirname "$0")"
source ../../lib/common.sh
export NEKTON_DIR="$PWD/.work/nekton"
rm -rf "$PWD/.work"; mkdir -p "$NEKTON_DIR"

echo "########## Part 1 - a key is an identity (self-asserted) ##########"
# Give two models their own signing keys. The keyid is the fingerprint of the public key: it IS the
# cryptographic identity. The human 'by' label, by contrast, is just text anyone could type.
nekton keygen "$KEYS/model-a" --seed "$(demoseed model-a)" >/dev/null
nekton keygen "$KEYS/model-b" --seed "$(demoseed model-b)" >/dev/null
# `keyid` maps a key file to the id claims carry, so we ask for it instead of parsing keygen's prose.
MODEL_A=$(nekton keyid "$KEYS/model-a.pub")
MODEL_B=$(nekton keyid "$KEYS/model-b.pub")
echo "  model-a keyid = $MODEL_A"
echo "  model-b keyid = $MODEL_B"

# each model signs a claim about a result; --add files it directly.
mkclaim(){ # $1 keyfile  $2 by-label  $3 statement
  printf '{"subject":[{"uri":"urn:result:auc"}],"predicate":"nk:assessed","object":{"value":"%s"},"by":"%s","when":"2026-07-16T00:00:00Z"}' "$3" "$2" > .work/c.spec.json
  nekton claim .work/c.spec.json "$1" --add >/dev/null
}
mkclaim "$KEYS/model-a.key" "model-a-1.0" "AUC is within the expected range"
mkclaim "$KEYS/model-b.key" "model-b-2.0" "AUC looks plausible"

echo "-- which claims came from the model-a key? --"
nekton by signer "$MODEL_A"
echo "-- which from the model-b key? --"
nekton by signer "$MODEL_B"
echo "  ^ every claim is traceable by keyid. 'by=model-a-1.0' is a self-asserted LABEL; the"
echo "    keyid is the cryptographic fact. That is the whole mechanism: give a model a key,"
echo "    trace which claims it made."

echo ""
echo "########## Part 2 - binding a key to a named model (attested) ##########"
# Who says keyid $MODEL_A really belongs to 'model-a-1.0'? An AUTHORITY signs an identity claim
# ABOUT the key. A consumer believes the attribution only if they trust that authority. Note this is
# just another single-signed claim (decision: one claim, one signer) - no new machinery.
nekton keygen "$KEYS/deployer" --seed "$(demoseed deployer)" >/dev/null
# The key's IRI is its full content hash (the keyid is that hash's first 16 hex). The binding is a
# lightweight Verifiable Credential: <key> sec:controller <principal>, sec: = W3C Security Vocabulary.
# Written as a full IRI because the bare `nekton claim` path does not resolve aliases (annotate does).
MODEL_A_IRI="https://kton.dev/o/$(python3 -c "import hashlib;print(hashlib.sha256(bytes.fromhex(open('$KEYS/model-a.pub').read().strip())).hexdigest())")"
printf '{"subject":[{"uri":"%s"}],"predicate":"https://w3id.org/security#controller","object":{"id":"model:example-lab/model-a-1.0"},"by":"CN=Deployment","when":"2026-07-16T00:00:00Z"}' "$MODEL_A_IRI" > .work/id.spec.json
nekton claim .work/id.spec.json "$KEYS/deployer.key" --add >/dev/null
echo "-- what is asserted about the model-a key (by its content-addressed IRI)? --"
nekton about "$MODEL_A_IRI"
echo "  ^ a signed Verifiable Credential: this key (a sec:Multikey, IRI = pk:<full key hash>)"
echo "    sec:controller the principal model:example-lab/model-a-1.0, vouched by the deployer's key."
echo "    keyid $MODEL_A is that hash's first 16 hex; the object is an IRI, so it merges in the RDF (ex 06)."

echo ""
# the viewer colours records by their signer, so each model's claims show in its own colour. The
# attested label (model-a -> model-a-1.0) is shown ONLY because we name the DEPLOYER as a trusted
# authority here: the viewer marks a sec:controller binding attested only if its signer is trusted, so
# a self- or ring-signed binding would NOT relabel a key. Trust who vouched, not that someone did.
DEPLOYER_KID=$(python3 -c "import hashlib;print(hashlib.sha256(bytes.fromhex(open('$KEYS/deployer.pub').read().strip())).hexdigest()[:16])")
snapshot 07-identity "$KEYS" --reg "$NEKTON_DIR" --authority "$DEPLOYER_KID"
