// Le thème avant le premier affichage : « clair » ou « sombre » choisis à la main, sinon celui du système.
try {
	const t = localStorage.getItem('jc.theme');
	if (t === 'clair' || t === 'sombre') document.documentElement.dataset.theme = t;
} catch {
	// Pas de stockage (navigation privée) : le thème du système.
}
