#!/usr/bin/env python3
"""Un faux `claude` à démon, pour essayer l'isolement sans toucher au vrai.

`--bg` réveille un démon (le même processus de fond, détaché), d'où naît une session qui s'annonce dans
`$FAUX_DOSSIER/sessions/<pid>.json`. Quand le fichier `$FAUX_DOSSIER/mange` apparaît, la session lance un
test qui remplit la mémoire (200 Mo), et note comment il a fini.
"""
import json, os, subprocess, sys, time

dossier = os.environ["FAUX_DOSSIER"]
JOB = "abc12345"


def session():
    os.makedirs(f"{dossier}/sessions", exist_ok=True)
    pid = os.getpid()
    with open(f"{dossier}/sessions/{pid}.json", "w") as f:
        json.dump({"pid": pid, "sessionId": "s", "cwd": "/x", "kind": "bg", "jobId": JOB}, f)
    fin = time.time() + 30
    while time.time() < fin and not os.path.exists(f"{dossier}/mange"):
        time.sleep(0.05)
    glouton = [sys.executable, "-I", "-c", "b = bytearray(200 << 20); print(len(b))"]
    code = subprocess.run(glouton, stdout=subprocess.DEVNULL).returncode
    with open(f"{dossier}/fini.tmp", "w") as f:
        f.write(str(code))
    os.rename(f"{dossier}/fini.tmp", f"{dossier}/fini")
    time.sleep(max(0, fin - time.time()))


if sys.argv[1] == "--bg":
    if os.fork() == 0:
        os.setsid()
        nul = os.open(os.devnull, os.O_RDWR)
        for fd in (0, 1, 2):
            os.dup2(nul, fd)
        with open(f"{dossier}/demon.pid", "w") as f:
            f.write(str(os.getpid()))
        if os.fork() == 0:
            session()
            os._exit(0)
        os.wait()
        os._exit(0)
    print(f"backgrounded · {JOB} · {sys.argv[3]}")
