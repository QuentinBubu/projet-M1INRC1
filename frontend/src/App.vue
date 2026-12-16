<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'

interface ResumeSondage {
  id: number
  nom: string
  createur: string
  est_anonyme: boolean
  date_ouverture: string
  date_cloture: string | null
  duree_minutes: number | null
  quota_reponses: number | null
  statut: 'en_cours' | 'termine'
}

interface Utilisateur {
  id: number
  nom_utilisateur: string
}

interface Proposition {
  id: number
  texte: string | null
}

interface Sondage extends ResumeSondage {
  questions: {
    id: number
    question: string
    est_requis: boolean
    type: string
    propositions: Proposition[]
  }[]
  peut_cloturer?: boolean
  mes_reponses?: { id_question: number; id_proposition: number }[]
  nom_repondant?: string
}

interface Resultats {
  id_sondage: number
  total_reponses: number
  date_ouverture: string
  date_cloture: string | null
  duree_minutes: number | null
  quota_reponses: number | null
  statut: 'en_cours' | 'termine'
  nombre_questions: number
  total_votes: number
  questions: {
    id: number
    question: string
    total_votes: number
    propositions: (Proposition & { votes: number; pourcentage: number })[]
  }[]
}

function nouvelleQuestion() {
  return { question: '', propositions: ['', ''] }
}

const apiUrl = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '')
const sondages = ref<ResumeSondage[]>([])
const sondage = ref<Sondage | null>(null)
const resultats = ref<Resultats | null>(null)
const vue = ref<'liste' | 'compte' | 'creation' | 'vote' | 'resultats'>('liste')
const chargement = ref(true)
const envoi = ref(false)
const erreur = ref('')
const confirmation = ref('')
const utilisateur = ref<Utilisateur | null>(null)
const modeCompte = ref<'connexion' | 'inscription'>('connexion')
const nomUtilisateur = ref('')
const motDePasse = ref('')
const apresConnexion = ref<'liste' | 'creation' | 'vote'>('liste')
const filtreListe = ref<'en_cours' | 'termine'>('en_cours')
const nom = ref('')
const anonyme = ref(true)
const cloturePreset = ref('1440')
const dureePersonnalisee = ref(1)
const uniteDuree = ref<'minutes' | 'heures' | 'jours'>('heures')
const quotaReponses = ref(100)
const questions = ref([nouvelleQuestion()])
const repondant = ref('')
const choix = ref<Record<number, number>>({})

const formatDateHeure = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })
const formatNombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const maintenant = ref(Date.now())
let horloge: ReturnType<typeof setInterval> | undefined

const dureeMinutes = computed(() => {
  if (cloturePreset.value === 'sans_limite' || cloturePreset.value === 'quota') return null
  if (cloturePreset.value !== 'libre') return Number(cloturePreset.value)
  const multiplicateur = uniteDuree.value === 'jours' ? 1440 : uniteDuree.value === 'heures' ? 60 : 1
  return Math.floor(Number(dureePersonnalisee.value) * multiplicateur)
})
const clotureValide = computed(() => {
  if (cloturePreset.value === 'sans_limite') return true
  if (cloturePreset.value === 'quota') {
    return Number.isInteger(quotaReponses.value) && quotaReponses.value >= 1 && quotaReponses.value <= 2147483647
  }
  return Number.isInteger(dureeMinutes.value)
    && dureeMinutes.value !== null && dureeMinutes.value >= 1 && dureeMinutes.value <= 525600
})

function estOuvert(item: ResumeSondage) {
  return Date.parse(item.date_ouverture) <= maintenant.value
    && (item.date_cloture === null || maintenant.value < Date.parse(item.date_cloture))
}

function dureeLisible(minutes: number | null) {
  if (minutes === null) return 'Sans limite de durée'
  if (minutes % 1440 === 0) return `${minutes / 1440} j`
  if (minutes % 60 === 0) return `${minutes / 60} h`
  return `${minutes} min`
}

function tempsRestant(item: ResumeSondage) {
  if (item.quota_reponses !== null) return `Quota : ${item.quota_reponses} réponses`
  if (item.date_cloture === null) return 'Ouvert sans limite de durée'
  const minutes = Math.ceil((Date.parse(item.date_cloture) - maintenant.value) / 60000)
  if (minutes <= 0) return 'Terminé'
  const jours = Math.floor(minutes / 1440)
  const heures = Math.floor((minutes % 1440) / 60)
  const restantes = minutes % 60
  if (jours > 0) return `${jours} j ${heures} h restantes`
  if (heures > 0) return `${heures} h ${restantes} min restantes`
  return `${restantes} min restantes`
}

const votePossible = computed(() => {
  const item = sondage.value
  return item !== null && estOuvert(item) && item.questions.length > 0
    && item.questions.every((question) => question.type === 'choix_unique' && question.propositions.length > 0)
})
const sondagesEnCours = computed(() => sondages.value.filter(estOuvert))
const sondagesTermines = computed(() => sondages.value.filter((item) => !estOuvert(item)))
const sondagesAffiches = computed(() => filtreListe.value === 'en_cours' ? sondagesEnCours.value : sondagesTermines.value)

async function api<T>(chemin: string, corps?: object): Promise<T> {
  const options: RequestInit = { credentials: 'include' }
  if (corps !== undefined) {
    options.method = 'POST'
    options.headers = { 'Content-Type': 'application/json' }
    options.body = JSON.stringify(corps)
  }
  const response = await fetch(`${apiUrl}${chemin}`, options)
  if (!response.ok) {
    const data = await response.json().catch(() => null) as { erreur?: string } | null
    throw new Error(data?.erreur ?? `Le serveur a répondu avec le code ${response.status}.`)
  }
  return response.json() as Promise<T>
}

async function executer(action: () => Promise<void>) {
  if (envoi.value) return
  envoi.value = true
  erreur.value = ''
  try {
    await action()
  } catch (error) {
    erreur.value = error instanceof Error ? error.message : 'Une erreur est survenue.'
  } finally {
    envoi.value = false
  }
}

async function chargerListe() {
  chargement.value = true
  await executer(async () => {
    const [liste, session] = await Promise.all([
      api<ResumeSondage[]>('/sondages'),
      api<{ utilisateur: Utilisateur | null }>('/auth/me'),
    ])
    sondages.value = liste
    utilisateur.value = session.utilisateur
  })
  chargement.value = false
}

function revenir() {
  vue.value = 'liste'
  erreur.value = ''
  confirmation.value = ''
}

function ouvrirCreation() {
  erreur.value = ''
  confirmation.value = ''
  if (!utilisateur.value) {
    apresConnexion.value = 'creation'
    modeCompte.value = 'connexion'
    vue.value = 'compte'
    return
  }
  vue.value = 'creation'
}

function ouvrirCompte(destination: 'liste' | 'creation' | 'vote' = 'liste') {
  erreur.value = ''
  confirmation.value = ''
  apresConnexion.value = destination
  modeCompte.value = 'connexion'
  vue.value = 'compte'
}

async function validerCompte() {
  await executer(async () => {
    const endpoint = modeCompte.value === 'inscription' ? '/auth/register' : '/auth/login'
    const result = await api<{ utilisateur: Utilisateur }>(endpoint, {
      nom_utilisateur: nomUtilisateur.value,
      mot_de_passe: motDePasse.value,
    })
    utilisateur.value = result.utilisateur
    nomUtilisateur.value = ''
    motDePasse.value = ''
    vue.value = apresConnexion.value
    confirmation.value = apresConnexion.value === 'creation' ? '' : 'Vous êtes connecté.'
  })
}

async function deconnecter() {
  await executer(async () => {
    await api('/auth/logout', {})
    utilisateur.value = null
    if (sondage.value) sondage.value = { ...sondage.value, peut_cloturer: false }
    if (vue.value === 'creation' || vue.value === 'compte') vue.value = 'liste'
    confirmation.value = 'Vous êtes déconnecté.'
  })
}

function afficherSondage(item: Sondage) {
  sondage.value = item
  choix.value = Object.fromEntries(
    (item.mes_reponses ?? []).map((vote) => [vote.id_question, vote.id_proposition]),
  )
  repondant.value = item.nom_repondant ?? ''
  resultats.value = null
  vue.value = 'vote'
}

async function ouvrirSondage(id: number) {
  confirmation.value = ''
  await executer(async () => afficherSondage(await api(`/sondages/${id}`)))
}

async function creerSondage() {
  await executer(async () => {
    const item = await api<Sondage>('/sondages', {
      nom: nom.value,
      est_anonyme: anonyme.value,
      duree_minutes: dureeMinutes.value,
      quota_reponses: cloturePreset.value === 'quota' ? quotaReponses.value : null,
      questions: questions.value,
    })
    sondages.value.unshift(item)
    afficherSondage(item)
    nom.value = ''
    anonyme.value = true
    cloturePreset.value = '1440'
    dureePersonnalisee.value = 1
    uniteDuree.value = 'heures'
    quotaReponses.value = 100
    questions.value = [nouvelleQuestion()]
    confirmation.value = 'Le sondage a été créé.'
  })
}

async function chargerResultats() {
  const item = sondage.value
  if (item) {
    vue.value = 'resultats'
    const donnees = await api<Resultats>(`/sondages/${item.id}/resultats`)
    resultats.value = donnees
    const actualise: Sondage = {
      ...item,
      date_cloture: donnees.date_cloture,
      duree_minutes: donnees.duree_minutes,
      quota_reponses: donnees.quota_reponses,
      statut: donnees.statut,
    }
    sondage.value = actualise
    sondages.value = sondages.value.map((sondageListe) => sondageListe.id === item.id ? actualise : sondageListe)
  }
}

async function cloturerSondage() {
  const item = sondage.value
  if (!item || !item.peut_cloturer || !window.confirm('Clôturer définitivement ce sondage ?')) return
  await executer(async () => {
    const actualise = await api<ResumeSondage>(`/sondages/${item.id}/cloture`, {})
    sondage.value = { ...item, ...actualise, peut_cloturer: true }
    sondages.value = sondages.value.map((ligne) => ligne.id === item.id ? { ...ligne, ...actualise } : ligne)
    confirmation.value = 'Le sondage a été clôturé.'
    await chargerResultats()
  })
}

async function voter() {
  const item = sondage.value
  if (item === null) return

  await executer(async () => {
    await api(`/sondages/${item.id}/reponses`, {
      nom_repondant: repondant.value,
      reponses: Object.entries(choix.value).map(([id, proposition]) => ({
        id_question: Number(id),
        id_proposition: proposition,
      })),
    })
    choix.value = {}
    repondant.value = ''
    confirmation.value = utilisateur.value
      ? 'Votre vote a été enregistré ou mis à jour.'
      : 'Votre vote a été enregistré.'
    await chargerResultats()
  })
}

onMounted(() => {
  chargerListe()
  horloge = setInterval(() => { maintenant.value = Date.now() }, 1000)
})

onUnmounted(() => {
  if (horloge) clearInterval(horloge)
})
</script>

<template>
  <header class="site-header">
    <div class="shell header-inner">
      <button class="brand" type="button" :disabled="envoi" @click="revenir">
        <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>
        Sondages
      </button>
      <div class="header-actions">
        <button v-if="utilisateur" class="button secondary" type="button" :disabled="envoi" @click="deconnecter">
          Déconnexion · {{ utilisateur.nom_utilisateur }}
        </button>
        <button v-else class="button secondary" type="button" :disabled="envoi" @click="ouvrirCompte()">
          Connexion
        </button>
        <button class="button primary" type="button" :disabled="envoi" @click="ouvrirCreation">
          <span aria-hidden="true">+</span> Nouveau sondage
        </button>
      </div>
    </div>
  </header>

  <main class="shell">
    <button v-if="vue !== 'liste'" class="back" type="button" :disabled="envoi" @click="revenir">
      <span aria-hidden="true">←</span> Tous les sondages
    </button>

    <header v-if="vue === 'liste'" class="page-heading">
      <h1>{{ filtreListe === 'en_cours' ? 'Sondages en cours' : 'Sondages terminés' }}</h1>
      <p>Choisissez un sondage pour voter ou consulter ses résultats. Le vote est ouvert à tous.</p>
    </header>
    <header v-else-if="vue === 'compte'" class="page-heading">
      <h1>{{ modeCompte === 'inscription' ? 'Créer un compte' : 'Connexion' }}</h1>
      <p>Connectez-vous pour créer des sondages et gérer leur clôture. Les votes restent publics.</p>
    </header>
    <header v-else-if="vue === 'creation'" class="page-heading">
      <h1>Créer un sondage</h1>
      <p>Ajoutez vos questions et les propositions parmi lesquelles les participants pourront choisir.</p>
    </header>
    <header v-else-if="sondage" class="page-heading">
      <h1>{{ sondage.nom }}</h1>
      <p>Créé par {{ sondage.createur }} · {{ sondage.est_anonyme ? 'Vote anonyme' : 'Vote nominatif' }}</p>
    </header>

    <p v-if="erreur" class="message error" role="alert">{{ erreur }}</p>
    <p v-if="confirmation" class="message success" role="status">{{ confirmation }}</p>

    <nav v-if="vue === 'liste'" class="tabs" aria-label="Catégorie de sondages">
      <button
        type="button"
        :aria-current="filtreListe === 'en_cours' ? 'page' : undefined"
        :disabled="envoi"
        @click="filtreListe = 'en_cours'"
      >En cours ({{ sondagesEnCours.length }})</button>
      <button
        type="button"
        :aria-current="filtreListe === 'termine' ? 'page' : undefined"
        :disabled="envoi"
        @click="filtreListe = 'termine'"
      >Terminés ({{ sondagesTermines.length }})</button>
    </nav>

    <section v-if="vue === 'liste'" aria-label="Liste des sondages" :aria-busy="chargement">
      <p v-if="chargement" class="panel" role="status">Chargement des sondages…</p>
      <div v-else-if="erreur" class="panel">
        <button class="button secondary" type="button" :disabled="envoi" @click="chargerListe">Actualiser la liste</button>
      </div>
      <div v-else-if="sondages.length === 0" class="panel empty">
        <h2>Aucun sondage pour le moment</h2>
        <button class="button secondary" type="button" @click="ouvrirCreation">Créer le premier sondage</button>
      </div>
      <div v-else-if="sondagesAffiches.length === 0" class="panel empty">
        <h2>{{ filtreListe === 'en_cours' ? 'Aucun sondage en cours' : 'Aucun sondage terminé' }}</h2>
        <button v-if="filtreListe === 'en_cours'" class="button secondary" type="button" @click="ouvrirCreation">
          Créer un sondage
        </button>
      </div>
      <ul v-else class="poll-list">
        <li v-for="item in sondagesAffiches" :key="item.id">
          <button class="poll-row" type="button" :disabled="envoi" @click="ouvrirSondage(item.id)">
            <span class="poll-copy">
              <strong>{{ item.nom }}</strong>
              <span>{{ item.createur }} · Ouvert le {{ formatDateHeure.format(new Date(item.date_ouverture)) }}</span>
              <span v-if="estOuvert(item)">
                {{ item.quota_reponses !== null ? tempsRestant(item) : item.date_cloture ? `Clôture : ${formatDateHeure.format(new Date(item.date_cloture))} · ${tempsRestant(item)}` : tempsRestant(item) }}
              </span>
              <span v-else>
                Clôturé le {{ item.date_cloture ? formatDateHeure.format(new Date(item.date_cloture)) : '—' }}
                · {{ item.quota_reponses !== null ? `Quota : ${item.quota_reponses} réponses` : `Durée : ${dureeLisible(item.duree_minutes)}` }}
              </span>
            </span>
            <span class="poll-status" :class="{ open: estOuvert(item) }">
              {{ estOuvert(item) ? 'Vote ouvert' : 'Terminé' }}
            </span>
            <span class="arrow" aria-hidden="true">→</span>
          </button>
        </li>
      </ul>
    </section>

    <form v-else-if="vue === 'creation'" class="stack" @submit.prevent="creerSondage">
      <div class="panel fields">
        <label>Titre du sondage <input v-model.trim="nom" required maxlength="50" /></label>
        <p class="muted">Créateur : {{ utilisateur?.nom_utilisateur }}</p>
        <label class="choice"><input v-model="anonyme" type="checkbox" /> Autoriser le vote anonyme</label>
        <label>Clôture du sondage
          <select v-model="cloturePreset">
            <option value="60">1 heure</option>
            <option value="240">4 heures</option>
            <option value="1440">24 heures</option>
            <option value="2880">2 jours</option>
            <option value="10080">7 jours</option>
            <option value="libre">Durée personnalisée</option>
            <option value="sans_limite">Sans date de fin</option>
            <option value="quota">À un quota de réponses</option>
          </select>
        </label>
        <div v-if="cloturePreset === 'libre'" class="duration-editor">
          <label>Durée
            <input v-model.number="dureePersonnalisee" type="number" min="1" step="1" required />
          </label>
          <label>Unité
            <select v-model="uniteDuree">
              <option value="minutes">Minutes</option>
              <option value="heures">Heures</option>
              <option value="jours">Jours</option>
            </select>
          </label>
          <p class="muted duration-hint">Maximum : 365 jours.</p>
        </div>
        <label v-if="cloturePreset === 'quota'">Nombre de réponses maximum
          <input v-model.number="quotaReponses" type="number" min="1" max="2147483647" step="1" required />
        </label>
        <p v-if="cloturePreset === 'sans_limite'" class="muted">Le sondage reste ouvert sans limite de durée.</p>
        <p v-if="cloturePreset === 'quota'" class="muted">Le vote sera fermé dès que ce nombre de réponses sera atteint.</p>
      </div>
      <fieldset v-for="(item, index) in questions" :key="index" class="panel fields">
        <legend>Question {{ index + 1 }}</legend>
        <label>Intitulé <input v-model.trim="item.question" required maxlength="300" /></label>
        <div v-for="(_, option) in item.propositions" :key="option" class="option-editor">
          <label>
            Proposition {{ option + 1 }}
            <input v-model.trim="item.propositions[option]" required maxlength="160" />
          </label>
          <button
            v-if="item.propositions.length > 2"
            class="button secondary"
            type="button"
            :aria-label="`Retirer la proposition ${option + 1} de la question ${index + 1}`"
            @click="item.propositions.splice(option, 1)"
          >Retirer</button>
        </div>
        <div class="actions">
          <button v-if="item.propositions.length < 10" class="button secondary" type="button" @click="item.propositions.push('')">
            Ajouter une proposition
          </button>
          <button v-if="questions.length > 1" class="button secondary" type="button" @click="questions.splice(index, 1)">
            Retirer cette question
          </button>
        </div>
      </fieldset>
      <div class="actions">
        <button v-if="questions.length < 20" class="button secondary" type="button" @click="questions.push(nouvelleQuestion())">
          Ajouter une question
        </button>
        <button class="button primary" type="submit" :disabled="envoi || !clotureValide">{{ envoi ? 'Création…' : 'Créer le sondage' }}</button>
      </div>
    </form>

    <form v-else-if="vue === 'compte'" class="panel fields" @submit.prevent="validerCompte">
      <label>Nom d’utilisateur
        <input
          v-model.trim="nomUtilisateur"
          autocomplete="username"
          minlength="3"
          maxlength="32"
          pattern="[A-Za-z0-9_]+"
          required
        />
      </label>
      <label>Mot de passe
        <input
          v-model="motDePasse"
          type="password"
          :autocomplete="modeCompte === 'inscription' ? 'new-password' : 'current-password'"
          :minlength="modeCompte === 'inscription' ? 12 : undefined"
          maxlength="128"
          required
        />
      </label>
      <p v-if="modeCompte === 'inscription'" class="muted">Utilisez au moins 12 caractères.</p>
      <div class="actions">
        <button class="button primary" type="submit" :disabled="envoi">
          {{ envoi ? 'Veuillez patienter…' : modeCompte === 'inscription' ? 'Créer mon compte' : 'Se connecter' }}
        </button>
        <button
          class="button secondary"
          type="button"
          :disabled="envoi"
          @click="modeCompte = modeCompte === 'inscription' ? 'connexion' : 'inscription'; erreur = ''"
        >
          {{ modeCompte === 'inscription' ? 'J’ai déjà un compte' : 'Créer un compte' }}
        </button>
      </div>
    </form>

    <template v-else-if="sondage">
      <nav class="tabs" aria-label="Ce sondage">
        <button type="button" :aria-current="vue === 'vote' ? 'page' : undefined" :disabled="envoi" @click="vue = 'vote'; erreur = ''">
          Voter
        </button>
        <button type="button" :aria-current="vue === 'resultats' ? 'page' : undefined" :disabled="envoi" @click="executer(chargerResultats)">
          Détails & statistiques
        </button>
      </nav>
      <div v-if="sondage.peut_cloturer && estOuvert(sondage)" class="actions poll-actions">
        <button class="button secondary" type="button" :disabled="envoi" @click="cloturerSondage">
          Clôturer ce sondage
        </button>
      </div>

      <template v-if="vue === 'vote'">
        <form v-if="votePossible" class="stack" @submit.prevent="voter">
          <div v-if="!sondage.est_anonyme" class="panel fields">
            <label>Votre nom <input v-model.trim="repondant" required maxlength="50" /></label>
          </div>
          <fieldset v-for="item in sondage.questions" :key="item.id" class="panel fields">
            <legend>{{ item.question }}</legend>
            <span v-if="!item.est_requis" class="muted">Facultatif</span>
            <label v-for="option in item.propositions" :key="option.id" class="choice">
              <input v-model="choix[item.id]" type="radio" :name="`question-${item.id}`" :value="option.id" :required="item.est_requis" />
              {{ option.texte ?? `Proposition ${option.id}` }}
            </label>
            <button v-if="!item.est_requis && choix[item.id]" class="button secondary align-start" type="button" @click="delete choix[item.id]">
              Effacer mon choix
            </button>
          </fieldset>
          <button class="button primary align-start" type="submit" :disabled="envoi">
            {{ envoi ? 'Envoi…' : sondage.mes_reponses?.length ? 'Modifier mon vote' : 'Envoyer mon vote' }}
          </button>
        </form>
        <p v-else class="panel">Ce sondage est indisponible pour le vote. Vous pouvez consulter ses résultats.</p>
      </template>

      <section v-else class="stack" aria-label="Résultats du sondage" :aria-busy="envoi">
        <div class="results-heading">
          <p v-if="resultats">
            <strong>{{ resultats.total_reponses }}</strong>
            {{ resultats.total_reponses === 1 ? 'réponse enregistrée' : 'réponses enregistrées' }}
          </p>
          <p v-else-if="envoi" role="status">Chargement des résultats…</p>
          <button class="button secondary" type="button" :disabled="envoi" @click="executer(chargerResultats)">
            Actualiser les résultats
          </button>
        </div>
        <div v-if="resultats" class="panel fields temporal-summary">
          <h2>Temps et statistiques</h2>
          <dl class="survey-facts">
            <div><dt>Statut</dt><dd>{{ resultats.statut === 'en_cours' ? 'En cours' : 'Terminé' }}</dd></div>
            <div><dt>Durée prévue</dt><dd>{{ resultats.quota_reponses !== null ? 'Selon le quota' : dureeLisible(resultats.duree_minutes) }}</dd></div>
            <div v-if="resultats.quota_reponses !== null"><dt>Quota de réponses</dt><dd>{{ resultats.quota_reponses }}</dd></div>
            <div><dt>Ouverture</dt><dd>{{ formatDateHeure.format(new Date(resultats.date_ouverture)) }}</dd></div>
            <div><dt>Clôture</dt><dd>{{ resultats.date_cloture ? formatDateHeure.format(new Date(resultats.date_cloture)) : 'Non définie' }}</dd></div>
            <div><dt>Réponses</dt><dd>{{ resultats.total_reponses }}</dd></div>
            <div><dt>Questions</dt><dd>{{ resultats.nombre_questions }}</dd></div>
            <div><dt>Votes exprimés</dt><dd>{{ resultats.total_votes }}</dd></div>
          </dl>
        </div>
        <article v-for="item in resultats?.questions" :key="item.id" class="panel result">
          <h2>{{ item.question }}</h2>
          <p class="muted">{{ item.total_votes }} {{ item.total_votes === 1 ? 'vote' : 'votes' }}</p>
          <ul class="bars">
            <li v-for="option in item.propositions" :key="option.id">
              <div class="bar-label">
                <span>{{ option.texte ?? `Proposition ${option.id}` }}</span>
                <span>{{ option.votes }} · {{ formatNombre.format(option.pourcentage) }} %</span>
              </div>
              <progress :value="option.pourcentage" max="100" :aria-label="option.texte ?? `Proposition ${option.id}`" />
            </li>
          </ul>
        </article>
      </section>
    </template>
  </main>
</template>
