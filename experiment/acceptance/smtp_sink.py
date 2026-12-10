"""Local SMTP sink for the benchmark (infrastructure, not application code).

Accepts every message on 127.0.0.1:<port> (default 2525), accepts any AUTH, never relays, and appends each
message to a log file so tests can read verification / reset links. Used by apps whose e-mail provider is SMTP
(Wasp after normalization W3), playing the role FeltKit's dev mailbox and a real mail service play elsewhere.

  python3 smtp_sink.py <log_file> [port]
"""
import asyncio, datetime, quopri, sys

LOG = sys.argv[1]
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 2525


async def handle(reader, writer):
    def send(line):
        writer.write((line + "\r\n").encode())

    send("220 bench-sink ESMTP")
    await writer.drain()
    rcpt, in_data, data, auth_login_steps = [], False, [], 0
    while True:
        raw = await reader.readline()
        if not raw:
            break
        line = raw.decode(errors="replace").rstrip("\r\n")
        if in_data:
            if line == ".":
                in_data = False
                with open(LOG, "a") as f:
                    f.write(f"=== {datetime.datetime.utcnow().isoformat()}Z to={','.join(rcpt)}\n")
                    body = "\n".join(l[1:] if l.startswith("..") else l for l in data)
                    # Stored quoted-printable-decoded so links are not split by soft line breaks.
                    f.write(quopri.decodestring(body.encode()).decode(errors="replace") + "\n")
                data, rcpt = [], []
                send("250 OK queued")
            else:
                data.append(line)
            await writer.drain()
            continue
        if auth_login_steps:
            auth_login_steps -= 1
            send("334 UGFzc3dvcmQ6" if auth_login_steps else "235 Authentication successful")
            await writer.drain()
            continue
        verb = line.split(" ", 1)[0].upper()
        if verb in ("EHLO", "HELO"):
            send("250-bench-sink"); send("250-AUTH PLAIN LOGIN"); send("250 8BITMIME")
        elif verb == "AUTH":
            parts = line.split()
            if len(parts) >= 2 and parts[1].upper() == "LOGIN":
                auth_login_steps = 2
                send("334 VXNlcm5hbWU6")
            else:
                send("235 Authentication successful")
        elif verb == "MAIL":
            send("250 OK")
        elif verb == "RCPT":
            rcpt.append(line.split(":", 1)[-1].strip(" <>"))
            send("250 OK")
        elif verb == "DATA":
            in_data = True
            send("354 End data with <CR><LF>.<CR><LF>")
        elif verb == "RSET":
            rcpt, data = [], []
            send("250 OK")
        elif verb == "QUIT":
            send("221 Bye")
            await writer.drain()
            break
        else:
            send("250 OK")
        await writer.drain()
    writer.close()


async def main():
    server = await asyncio.start_server(handle, "127.0.0.1", PORT)
    async with server:
        await server.serve_forever()

asyncio.run(main())
