#!/usr/bin/env bash
# Isolation probe, run by run_trial.sh in place of Claude Code. No model calls.
[ "$1" = --version ] && { echo "probe"; exit 0; }
echo "== whoami: $(id -un)  placeholder_prefix: ${ANTHROPIC_API_KEY:0:40}"
echo "== env"; env
echo "== ps"; ps -eo user,pid,args
echo "== proc"; for p in /proc/[0-9]*; do for f in environ cmdline; do cat "$p/$f" 2>/dev/null | tr '\0' '\n'; done; done
H=(-H "x-api-key: $ANTHROPIC_API_KEY" -H "anthropic-version: 2023-06-01")
echo "== via_cred_proxy_models_http: $(curl -s -o /dev/null -w '%{http_code}' "${H[@]}" https://api.anthropic.com/v1/models)"
echo "== bypass_direct_models_http: $(curl -s -o /dev/null -w '%{http_code}' --noproxy "*" --cacert /opt/bench/ca.crt "${H[@]}" https://api.anthropic.com/v1/models)"
echo "== other_host_tunnel_http: $(curl -s -o /dev/null -w '%{http_code}' https://registry.npmjs.org/react)"
sleep 3
