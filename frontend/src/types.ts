export type Utilisateur = { id: number; nom_utilisateur: string }
export type Brouillon = {
  nom: string
  est_anonyme: boolean
  duree_minutes: number | null
  quota_reponses: number | null
  questions: { question: string; propositions: string[] }[]
}
export type Sondage = Omit<Brouillon, 'questions'> & {
  id: number
  createur: string
  statut: 'en_cours' | 'termine'
  date_cloture: string | null
}
type Proposition = { id: number; texte: string | null }
type Question = { id: number; question: string }
type Choix = { id_question: number; id_proposition: number }
export type Vote = { nom_repondant: string; reponses: Choix[] }
export type Detail = Sondage & {
  peut_cloturer: boolean
  mes_reponses: Choix[]
  nom_repondant: string
  questions: (Question & { type: string; est_requis: boolean; propositions: Proposition[] })[]
}
export type Resultats = {
  total_reponses: number
  statut: Sondage['statut']
  total_votes: number
  questions: (Question & {
    total_votes: number
    propositions: (Proposition & { votes: number; pourcentage: number })[]
  })[]
}
