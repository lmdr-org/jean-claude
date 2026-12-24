#!/bin/sh
# Un faux `claude` pour les tests : il note ses arguments et son dossier, et répond comme le vrai.
[ -n "$FAUX_CLAUDE_JOURNAL" ] && { printf '%s\n' "$PWD" "$@" > "$FAUX_CLAUDE_JOURNAL"; }
case "$1" in
	agents) echo '[{"id":"abc12345","cwd":"/x","kind":"background","sessionId":"s-bg","name":"alpha · essai","status":"idle","state":"blocked"}]' ;;
	stop) echo "stopped $2" ;;
	attach) echo "attaché à $2"; exec cat ;;
	--bg)
		case "$PWD" in *pas-confiance*) echo "Workspace not trusted. Run \`claude\` in $PWD once and accept the trust prompt, then retry."; exit 0 ;; esac
		echo "backgrounded · abc12345 · $3"
		;;
	*) echo "commande inconnue : $*" >&2; exit 1 ;;
esac
