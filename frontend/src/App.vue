<script setup lang="ts">
import { ref } from 'vue'
import CreationSondage from './components/CreationSondage.vue'
import ParticipationSondage from './components/ParticipationSondage.vue'
import ResultatsSondage from './components/ResultatsSondage.vue'
import { api } from './api'
import type { Brouillon, Resultats, Sondage, Utilisateur, Vote } from './types'

const page = ref<'liste' | 'creation' | 'compte' | 'resultats'>('liste')
const compte = ref<Utilisateur | null>(null)
const identifiants = ref({ nom_utilisateur: '', mot_de_passe: '' })
const inscription = ref(false)
const connexionRequise = ref(false)
const sondages = ref<Sondage[]>([])

const bilan = ref<{ sondage: Sondage; donnees: Resultats }>()
const attente = ref(false)
const erreur = ref('')
const message = ref('')

async function executer(action: () => Promise<void>) {
  if (attente.value) return
  attente.value = true
  erreur.value = ''
  message.value = ''
  try {
    await action()
    window.scrollTo(0, 0)
  } catch (e) {
    erreur.value = e instanceof Error ? e.message : 'Une erreur est survenue.'
    window.scrollTo(0, 0)
  } finally {
    attente.value = false
  }
}

async function accueil() {
  page.value = 'liste'
  sondages.value = []
  bilan.value = undefined
  identifiants.value.mot_de_passe = ''
  const [session, liste] = await Promise.all([
    api<{ utilisateur: Utilisateur | null }>('/auth/me'),
    api<Sondage[]>('/sondages'),
  ])
  compte.value = session.utilisateur
  sondages.value = liste
}

function ouvrir(destination: 'creation' | 'compte') {
  erreur.value = message.value = ''
  if (page.value === 'creation' && !compte.value) {
    connexionRequise.value = destination === 'compte'
    return
  }
  connexionRequise.value = false
  page.value = destination
}

async function connecter() {
  const session = await api<{ utilisateur: Utilisateur }>(
    inscription.value ? '/auth/register' : '/auth/login', identifiants.value)
  compte.value = session.utilisateur
  identifiants.value.mot_de_passe = ''
  connexionRequise.value = false
  if (page.value === 'compte') await accueil()
}

async function deconnecter() {
  await api('/auth/logout', {})
  compte.value = null
  await accueil()
}

async function resultats(s: Sondage) {
  const donnees = await api<Resultats>('/sondages/' + s.id + '/resultats')
  bilan.value = { sondage: s, donnees }
  page.value = 'resultats'
}

function publier(brouillon: Brouillon) {
  if (!compte.value) {
    connexionRequise.value = true
    window.scrollTo(0, 0)
    return
  }
  executer(async () => {
    const cree = await api<Sondage>('/sondages', brouillon)
    message.value = 'Sondage publié.'
    sondages.value.unshift(cree)
    page.value = 'liste'
  })
}

function enregistrer(s: Sondage, vote?: Vote) {
  executer(async () => {
    await api('/sondages/' + s.id + (vote ? '/reponses' : '/cloture'), vote ?? {})
    message.value = vote ? 'Réponse enregistrée.' : 'Sondage clôturé.'
    if (!vote) s.statut = 'termine'
    page.value = 'liste'
    await resultats(s)
  })
}

executer(accueil)
</script>
<template>
  <header class="navigation">
    <div class="marque"><span class="logo">S</span> sondo</div>
    <nav aria-label="Navigation principale">
      <button :disabled="attente" :class="{ 'nav-active': page === 'liste' || page === 'resultats' }" @click="executer(accueil)">Les sondages</button>
      <button :disabled="attente" :class="{ 'nav-active': page === 'creation' }" @click="ouvrir('creation')">Créer un sondage</button>
      <button v-if="compte" :disabled="attente" @click="executer(deconnecter)">{{ compte.nom_utilisateur }} · Déconnexion</button>
      <button v-else :disabled="attente" @click="ouvrir('compte')">Connexion</button>
    </nav>
  </header>
  <div v-if="attente || erreur || message" class="page" aria-live="polite">
    <p>{{ message }}</p>
    <p v-if="attente">Chargement…</p>
    <p v-if="erreur" role="alert">{{ erreur }}</p>
  </div>
  <main v-if="page === 'compte' || (page === 'creation' && connexionRequise)" class="page">
    <form class="panneau compte" @submit.prevent="executer(connecter)">
      <h1>{{ inscription ? 'Créer un compte' : 'Connexion' }}</h1>
      <p v-if="page === 'creation'">Connectez-vous pour publier un sondage.</p>
      <label>Nom d’utilisateur
        <input v-model.trim="identifiants.nom_utilisateur" required autocomplete="username" pattern="[a-zA-Z0-9_]{3,32}" />
      </label>
      <small>3 à 32 lettres sans accent, chiffres ou caractères _</small>
      <label>Mot de passe
        <input v-model="identifiants.mot_de_passe" type="password" required :autocomplete="inscription ? 'new-password' : 'current-password'" />
      </label>
      <small v-if="inscription">12 à 128 caractères</small>
      <button class="publier" :disabled="attente">{{ inscription ? 'Créer mon compte' : 'Me connecter' }}</button>
      <button type="button" :disabled="attente" @click="inscription = !inscription; erreur = ''">
        {{ inscription ? 'J’ai déjà un compte' : 'Créer un compte' }}
      </button>
      <button v-if="page === 'creation'" type="button" :disabled="attente" @click="ouvrir('creation')">Retour au brouillon</button>
    </form>
  </main>
  <CreationSondage v-if="page === 'creation'" v-show="!connexionRequise" :connecte="!!compte" :attente="attente" @publier="publier" />
  <ResultatsSondage v-else-if="page === 'resultats' && bilan" v-bind="bilan" :attente="attente" @retour="executer(accueil)" />
  <ParticipationSondage v-else-if="page === 'liste'" :sondages="sondages"
    :attente="attente" :erreur="erreur" @creer="ouvrir('creation')"
    @resultats="s => executer(() => resultats(s))" @enregistrer="enregistrer" />
</template>
<style scoped>
.navigation nav { flex-wrap: wrap; gap: 12px; }
.navigation nav button { border: 0; border-radius: 0; border-bottom: 3px solid transparent; padding: 0 8px; color: var(--muted); background: transparent; overflow-wrap: anywhere; }
.navigation nav button.nav-active { color: var(--violet); border-bottom: 3px solid; }
.compte { display: grid; gap: 14px; max-width: 460px; margin: auto; }
.page { overflow-wrap: anywhere; }
[role=alert] { color: #a32135; }
</style>
