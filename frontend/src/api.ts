export async function api<T>(chemin: string, corps?: object): Promise<T> {
  const reponse = await fetch('/api' + chemin, {
    credentials: 'same-origin',
    ...(corps && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
    }),
  }).catch(() => { throw new Error('Impossible de joindre le serveur.') })

  const donnees = await reponse.json().catch(() => null)
  if (!reponse.ok || donnees === null) {
    throw new Error(donnees?.erreur ?? 'API indisponible (HTTP ' + reponse.status + ').')
  }
  return donnees
}
