#!/usr/bin/env python3
"""Credential-injecting HTTPS proxy for benchmark trials. Runs as root, outside the agent's reach.

    BENCH_API_KEY=... cred_proxy.py <listen_port> <upstream_proxy_host:port> <ca_dir> <log_file>

Why: in the Arm A pilot the runner gave the agent ANTHROPIC_API_KEY. The key was then visible in `ps`
(argv) and readable from /proc/<pid>/environ by the agent's own user. The agent process tree must never
hold the key.

How:
  - The trial's Claude Code gets HTTPS_PROXY=http://127.0.0.1:<listen_port> and a placeholder
    ANTHROPIC_API_KEY. Its API endpoint is NOT changed (no ANTHROPIC_BASE_URL), so client behavior is
    the same as in the pilot.
  - CONNECT api.anthropic.com:443 is TLS-terminated with a leaf certificate signed by a bench-only CA.
    Trial processes trust that CA, and its private key is root-only. Each request's x-api-key and
    Authorization headers are replaced with the real key, `Connection: close` is forced, and the request
    is sent DIRECTLY to api.anthropic.com over verified TLS (in the pilot this host was in NO_PROXY, so
    Claude Code connected to it directly; the network path is the same). The response bytes are relayed unchanged (SSE streaming
    included).
  - Every other CONNECT is a blind tunnel through the upstream proxy, as before.
  - Plain-HTTP proxy requests are relayed to the upstream proxy unchanged.
The key is read from the environment, which other users cannot read for a root process. It is never
logged or written to disk. The log has one line per connection: time, host and, for the API, method
and path.

Known limit: the agent can send its own requests to api.anthropic.com through this proxy, so it can spend
money (the same as before), but it can no longer read the key.
"""
import os, socket, ssl, sys, threading, time

API_HOST = "api.anthropic.com"
PORT = int(sys.argv[1]); UP_HOST, UP_PORT = sys.argv[2].rsplit(":", 1); UP_PORT = int(UP_PORT)
CA_DIR = sys.argv[3]; LOG = open(sys.argv[4], "a", buffering=1)
KEY = os.environ.pop("BENCH_API_KEY", "")
if len(KEY) < 20:
    sys.exit("BENCH_API_KEY missing")
UPSTREAM_CA = os.environ.get("UPSTREAM_CA", "/opt/bench/ca.crt")

server_ctx = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH)
server_ctx.load_cert_chain(f"{CA_DIR}/leaf.crt", f"{CA_DIR}/leaf.key")
client_ctx = ssl.create_default_context(cafile=UPSTREAM_CA)
lock = threading.Lock()
counts = {"api_requests": 0, "tunnels": 0, "errors": 0}


def log(msg):
    LOG.write(f"{time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())} {msg}\n")


def read_head(sock, buf=b""):
    while b"\r\n\r\n" not in buf:
        d = sock.recv(65536)
        if not d:
            return None, buf
        buf += d
    head, rest = buf.split(b"\r\n\r\n", 1)
    return head, rest


def upstream_connect(host, port):
    s = socket.create_connection((UP_HOST, UP_PORT), timeout=30)
    s.sendall(f"CONNECT {host}:{port} HTTP/1.1\r\nHost: {host}:{port}\r\n\r\n".encode())
    head, rest = read_head(s)
    if head is None or b" 200" not in head.split(b"\r\n", 1)[0]:
        raise OSError(f"upstream CONNECT failed: {head[:80] if head else head!r}")
    s.settimeout(None)
    return s, rest


def pipe(a, b):
    try:
        while True:
            d = a.recv(65536)
            if not d:
                break
            b.sendall(d)
    except OSError:
        pass
    finally:
        for s in (a, b):
            try: s.shutdown(socket.SHUT_RDWR)
            except OSError: pass


def relay_both(a, b, first_to_b=b""):
    if first_to_b:
        b.sendall(first_to_b)
    t = threading.Thread(target=pipe, args=(b, a), daemon=True); t.start()
    pipe(a, b); t.join(timeout=5)


def read_body(sock, headers, rest):
    """Return the complete request body. Content-Length or chunked bodies are forwarded as received."""
    te = headers.get(b"transfer-encoding", b"").lower()
    if b"chunked" in te:
        buf = rest
        while not buf.endswith(b"0\r\n\r\n"):
            d = sock.recv(65536)
            if not d:
                break
            buf += d
        return buf
    n = int(headers.get(b"content-length", b"0") or 0)
    buf = rest
    while len(buf) < n:
        d = sock.recv(65536)
        if not d:
            break
        buf += d
    return buf


def handle_api(client):
    tls = server_ctx.wrap_socket(client, server_side=True)
    head, rest = read_head(tls)
    if head is None:
        tls.close(); return
    lines = head.split(b"\r\n")
    reqline, hdrs = lines[0], []
    parsed = {}
    for l in lines[1:]:
        k, _, v = l.partition(b":")
        lk = k.strip().lower()
        if lk in (b"x-api-key", b"authorization", b"connection", b"proxy-connection", b"keep-alive"):
            continue
        hdrs.append(l); parsed[lk] = v.strip()
    body = read_body(tls, parsed, rest)
    hdrs += [b"x-api-key: " + KEY.encode(), b"Connection: close"]
    up = client_ctx.wrap_socket(socket.create_connection((API_HOST, 443), timeout=60), server_hostname=API_HOST)
    up.settimeout(None)
    up.sendall(reqline + b"\r\n" + b"\r\n".join(hdrs) + b"\r\n\r\n" + body)
    with lock: counts["api_requests"] += 1
    log(f"API {reqline.split(b' ')[0].decode()} {reqline.split(b' ')[1].decode()[:120]}")
    pipe(up, tls)   # response, unchanged, until upstream closes
    tls.close()


def handle(client):
    try:
        head, rest = read_head(client)
        if head is None:
            client.close(); return
        method, target = head.split(b"\r\n", 1)[0].split(b" ")[:2]
        if method == b"CONNECT":
            host, port = target.decode().rsplit(":", 1)
            if host == API_HOST and port == "443":
                client.sendall(b"HTTP/1.1 200 Connection Established\r\n\r\n")
                handle_api(client); return
            up, up_rest = upstream_connect(host, int(port))
            client.sendall(b"HTTP/1.1 200 Connection Established\r\n\r\n")
            with lock: counts["tunnels"] += 1
            log(f"TUNNEL {host}:{port}")
            if up_rest: client.sendall(up_rest)
            relay_both(client, up, rest)
        else:
            up = socket.create_connection((UP_HOST, UP_PORT))
            log(f"HTTP {method.decode()} {target.decode()[:120]}")
            relay_both(client, up, head + b"\r\n\r\n" + rest)
    except Exception as e:  # noqa: BLE001 - log and drop the connection
        with lock: counts["errors"] += 1
        log(f"ERROR {type(e).__name__}: {str(e)[:160]}")
        try: client.close()
        except OSError: pass


def main():
    srv = socket.socket(); srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(("127.0.0.1", PORT)); srv.listen(128)
    log(f"START port={PORT} upstream={UP_HOST}:{UP_PORT}")
    while True:
        c, _ = srv.accept()
        threading.Thread(target=handle, args=(c,), daemon=True).start()


if __name__ == "__main__":
    main()
