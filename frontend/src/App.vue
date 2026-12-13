<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

interface ResumeSondage {
  id: number
  nom: string
  createur: string
  est_anonyme: boolean
  date_ouverture: string
  date_cloture: string | null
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
}

interface Resultats {
  total_reponses: number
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
const vue = ref<'liste' | 'creation' | 'vote' | 'resultats'>('liste')
const chargement = ref(true)
const envoi = ref(false)
const erreur = ref('')
const confirmation = ref('')
const nom = ref('')
const createur = ref('')
const anonyme = ref(true)
const questions = ref([nouvelleQuestion()])
const repondant = ref('')
const choix = ref<Record<number, number>>({})

const formatDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' })
const formatNombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })

function estOuvert(item: ResumeSondage) {
  const maintenant = Date.now()
  return Date.parse(item.date_ouverture) <= maintenant
    && (item.date_cloture === null || maintenant <= Date.parse(item.date_cloture))
}

const votePossible = computed(() => {
  const item = sondage.value
  return item !== null && estOuvert(item) && item.questions.length > 0
    && item.questions.every((question) => question.type === 'choix_unique' && question.propositions.length > 0)
})

async function api<T>(chemin: string, corps?: object): Promise<T> {
  const response = await fetch(`${apiUrl}${chemin}`, corps === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corps),
  })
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
    sondages.value = await api('/sondages')
  })
  chargement.value = false
}

function revenir() {
  vue.value = 'liste'
  erreur.value = ''
  confirmation.value = ''
}

function ouvrirCreation() {
  vue.value = 'creation'
  erreur.value = ''
  confirmation.value = ''
}

function afficherSondage(item: Sondage) {
  sondage.value = item
  choix.value = {}
  repondant.value = ''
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
      createur: createur.value,
      est_anonyme: anonyme.value,
      questions: questions.value,
    })
    sondages.value.unshift(item)
    afficherSondage(item)
    nom.value = ''
    createur.value = ''
    anonyme.value = true
    questions.value = [nouvelleQuestion()]
    confirmation.value = 'Le sondage a été créé.'
  })
}

async function chargerResultats() {
  const item = sondage.value
  if (item) {
    vue.value = 'resultats'
    resultats.value = await api(`/sondages/${item.id}/resultats`)
  }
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
    confirmation.value = 'Votre vote a été enregistré.'
    await chargerResultats()
  })
}

onMounted(chargerListe)
</script>

<template>
  <header class="site-header">
    <div class="shell header-inner">
      <button class="brand" type="button" :disabled="envoi" @click="revenir">
        <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>
        Sondages
      </button>
      <button class="button primary" type="button" :disabled="envoi" @click="ouvrirCreation">
        <span aria-hidden="true">+</span> Nouveau sondage
      </button>
    </div>
  </header>

  <main class="shell">
    <button v-if="vue !== 'liste'" class="back" type="button" :disabled="envoi" @click="revenir">
      <span aria-hidden="true">←</span> Tous les sondages
    </button>

    <header v-if="vue === 'liste'" class="page-heading">
      <h1>Tous les sondages</h1>
      <p>Choisissez un sondage pour voter ou consulter ses résultats.</p>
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

    <section v-if="vue === 'liste'" aria-label="Liste des sondages" :aria-busy="chargement">
      <p v-if="chargement" class="panel" role="status">Chargement des sondages…</p>
      <div v-else-if="erreur" class="panel">
        <button class="button secondary" type="button" :disabled="envoi" @click="chargerListe">Actualiser la liste</button>
      </div>
      <div v-else-if="sondages.length === 0" class="panel empty">
        <h2>Aucun sondage pour le moment</h2>
        <button class="button secondary" type="button" @click="ouvrirCreation">Créer le premier sondage</button>
      </div>
      <ul v-else class="poll-list">
        <li v-for="item in sondages" :key="item.id">
          <button class="poll-row" type="button" :disabled="envoi" @click="ouvrirSondage(item.id)">
            <span class="poll-copy">
              <strong>{{ item.nom }}</strong>
              <span>{{ item.createur }} · {{ formatDate.format(new Date(item.date_ouverture)) }}</span>
            </span>
            <span class="poll-status" :class="{ open: estOuvert(item) }">
              {{ estOuvert(item) ? 'Vote ouvert' : 'Vote indisponible' }}
            </span>
            <span class="arrow" aria-hidden="true">→</span>
          </button>
        </li>
      </ul>
    </section>

    <form v-else-if="vue === 'creation'" class="stack" @submit.prevent="creerSondage">
      <div class="panel fields">
        <label>Titre du sondage <input v-model.trim="nom" required maxlength="50" /></label>
        <label>Votre nom <input v-model.trim="createur" required maxlength="50" /></label>
        <label class="choice"><input v-model="anonyme" type="checkbox" /> Autoriser le vote anonyme</label>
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
        <button class="button primary" type="submit" :disabled="envoi">{{ envoi ? 'Création…' : 'Créer le sondage' }}</button>
      </div>
    </form>

    <template v-else-if="sondage">
      <nav class="tabs" aria-label="Ce sondage">
        <button type="button" :aria-current="vue === 'vote' ? 'page' : undefined" :disabled="envoi" @click="vue = 'vote'; erreur = ''">
          Voter
        </button>
        <button type="button" :aria-current="vue === 'resultats' ? 'page' : undefined" :disabled="envoi" @click="executer(chargerResultats)">
          Résultats
        </button>
      </nav>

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
          <button class="button primary align-start" type="submit" :disabled="envoi">{{ envoi ? 'Envoi…' : 'Envoyer mon vote' }}</button>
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
