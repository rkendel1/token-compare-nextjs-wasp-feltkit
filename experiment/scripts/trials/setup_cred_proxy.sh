#!/usr/bin/env bash
# One-time setup for cred_proxy.py: a bench-only CA (private key root-only) and a leaf certificate for
# api.anthropic.com, plus the CA bundle trial processes trust (/opt/bench/ca-trial.crt = the existing
# bundle + the bench CA). Idempotent; never touches the system trust store.
set -euo pipefail
D=/opt/bench/credproxy
mkdir -p "$D"; chmod 700 "$D"
if [ ! -f "$D/ca.key" ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=bench-credential-proxy CA" \
    -keyout "$D/ca.key" -out "$D/ca.crt" -addext "basicConstraints=critical,CA:TRUE" \
    -addext "keyUsage=critical,keyCertSign,cRLSign" 2>/dev/null
  openssl req -newkey rsa:2048 -nodes -subj "/CN=api.anthropic.com" -keyout "$D/leaf.key" -out "$D/leaf.csr" 2>/dev/null
  printf 'subjectAltName=DNS:api.anthropic.com\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n' > "$D/leaf.ext"
  openssl x509 -req -in "$D/leaf.csr" -CA "$D/ca.crt" -CAkey "$D/ca.key" -CAcreateserial -days 825 \
    -extfile "$D/leaf.ext" -out "$D/leaf.crt" 2>/dev/null
fi
chmod 600 "$D"/*.key
cat /opt/bench/ca.crt "$D/ca.crt" > /opt/bench/ca-trial.crt; chmod 644 /opt/bench/ca-trial.crt
openssl verify -CAfile "$D/ca.crt" "$D/leaf.crt"
