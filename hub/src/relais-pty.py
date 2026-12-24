"""Un pseudo-terminal entre le hub et une commande (`claude attach <id>`).

Node n'a pas de pty sans module natif ; Python l'a dans sa bibliothèque standard. Le hub
lance ce relais avec trois tuyaux : l'entrée (ce que tape le navigateur), la sortie (ce que
dessine la commande), et le descripteur 3, où il écrit une ligne JSON {"c": colonnes,
"r": lignes} à chaque redimensionnement.

Usage : python3 -I relais-pty.py <colonnes> <lignes> <commande> [arguments…]
Quand l'entrée se ferme (le navigateur est parti), la commande reçoit SIGHUP puis SIGTERM :
`claude attach` se détache, la session continue en arrière-plan.
"""

import fcntl
import json
import os
import pty
import select
import signal
import struct
import sys
import termios


def main() -> int:
    if len(sys.argv) < 4:
        print("usage : relais-pty.py <colonnes> <lignes> <commande> [arguments…]", file=sys.stderr)
        return 2
    colonnes, lignes = int(sys.argv[1]), int(sys.argv[2])
    commande = sys.argv[3:]

    pid, maitre = pty.fork()
    if pid == 0:
        os.environ["TERM"] = "xterm-256color"
        os.environ["COLORTERM"] = "truecolor"
        os.execvp(commande[0], commande)

    def taille(c: int, l: int) -> None:
        c, l = max(20, min(c, 500)), max(5, min(l, 200))
        fcntl.ioctl(maitre, termios.TIOCSWINSZ, struct.pack("HHHH", l, c, 0, 0))

    taille(colonnes, lignes)
    controle = 3
    entrees = [0, maitre]
    try:
        os.fstat(controle)
        entrees.append(controle)
    except OSError:
        pass
    reste = b""

    while True:
        try:
            pretes, _, _ = select.select(entrees, [], [])
        except InterruptedError:
            continue
        if maitre in pretes:
            try:
                donnees = os.read(maitre, 65536)
            except OSError:
                break
            if not donnees:
                break
            os.write(1, donnees)
        if 0 in pretes:
            donnees = os.read(0, 65536)
            if not donnees:
                break
            os.write(maitre, donnees)
        if controle in pretes:
            donnees = os.read(controle, 4096)
            if not donnees:
                entrees.remove(controle)
                continue
            reste += donnees
            while b"\n" in reste:
                ligne, reste = reste.split(b"\n", 1)
                try:
                    m = json.loads(ligne)
                    taille(int(m["c"]), int(m["r"]))
                except (ValueError, KeyError, TypeError):
                    pass

    for sig in (signal.SIGHUP, signal.SIGTERM):
        try:
            os.kill(pid, sig)
        except ProcessLookupError:
            break
    try:
        os.waitpid(pid, 0)
    except ChildProcessError:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
