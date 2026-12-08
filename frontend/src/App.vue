<script setup lang="ts">
import { computed, ref, onUnmounted } from 'vue'
import CreationSondage from './components/CreationSondage.vue'
import ParticipationSondage from './components/ParticipationSondage.vue'

import ResultatsSondage from './components/ResultatsSondage.vue'
import type { Brouillon, Sondage } from './types'

const page = ref<'sondages' | 'creation' | 'resultats'>('sondages')
const sondageResultat = ref<Sondage | null>(null)
const votes = ref<Record<number, number>>({})

function exemple(id: number, titre: string, description: string, labels: string[], chiffres: number[]): Sondage {
  return { id, titre, description, format: 'texte', visibilite: 'public', exemple: true, options: labels.map((texte, i) => ({ texte, media: null, votes: chiffres[i] ?? 0 })) }
}

const sondages = ref<Sondage[]>([
  exemple(1, 'Quel est votre format de cours préféré ?', 'Partagez votre préférence pour les cours à l’université.', ['En présentiel', 'À distance'], [72,48]),
  exemple(2, 'Quel sport préférez-vous ?', 'Choisissez votre activité favorite.', ['Musculation', 'Badminton', 'Randonnée', 'Football'], [24,18,31,27]),
  exemple(3, 'Quel langage de programmation utilisez-vous le plus ?', 'Votez pour votre langage préféré.', ['JavaScript', 'Python', 'Java', 'PHP'], [38,42,15,5]),
  exemple(4, 'Quelle destination aimeriez-vous découvrir ?', 'Choisissez votre prochain voyage idéal.', ['Japon', 'Italie', 'Canada'], [60,25,15]),
  exemple(5, 'Quel moment est idéal pour étudier ?', 'Quand êtes-vous le plus productif ?', ['Le matin', 'L’après-midi', 'Le soir'], [12,8,20]),
  exemple(6, 'Quel type de jeu préférez-vous ?', 'Faites votre choix parmi ces genres.', ['Aventure', 'Plateforme', 'Stratégie'], [45,30,25])
])

const publics = computed(() => sondages.value.filter(s => s.visibilite === 'public'))

let id = 6

function publier(brouillon: Brouillon) {
  sondages.value.unshift({ ...brouillon, id: ++id, exemple: false, options: brouillon.options.map(o => ({ texte: o.texte, media: o.fichier ? URL.createObjectURL(o.fichier) : null, votes: 0 })) })
  if (brouillon.visibilite === 'public') page.value = 'sondages'
}

function voirResultats(id: number) {
  sondageResultat.value = sondages.value.find(s => s.id === id) ?? null
  if (sondageResultat.value) { page.value = 'resultats'; window.scrollTo({ top: 0 }) }
}

function voter(id: number, option: number) {
  const sondage = sondages.value.find(s => s.id === id)
  if (!sondage || !sondage.options[option] || votes.value[id] !== undefined) return
  sondage.options[option].votes++
  votes.value[id] = option
  voirResultats(id)
}

onUnmounted(() => sondages.value.forEach(s => s.options.forEach(o => { if (o.media) URL.revokeObjectURL(o.media) })))

</script>
<template>
  <header class="navigation">
    <div class="marque"><span class="logo">S</span> sondo</div>
    <nav aria-label="Navigation principale">
      <button :class="{ 'nav-active': page !== 'creation' }" :aria-current="page !== 'creation' ? 'page' : undefined" @click="page = 'sondages'">Les sondages</button>
      <button :class="{ 'nav-active': page === 'creation' }" :aria-current="page === 'creation' ? 'page' : undefined" @click="page = 'creation'">Créer un sondage</button>
    </nav>
  </header>
  <ParticipationSondage v-show="page === 'sondages'" :sondages="publics" :votes="votes" @voter="voter" @resultats="voirResultats" @creer="page = 'creation'" />
  <ResultatsSondage v-if="page === 'resultats' && sondageResultat" :sondage="sondageResultat" @retour="page = 'sondages'" />
  <CreationSondage v-if="page === 'creation'" @publier="publier" />
</template>
<style scoped>

.navigation nav button {
  border: 0;
  border-radius: 0;
  border-bottom: 3px solid transparent;
  background: transparent;
  padding: 0 8px;
  color: var(--muted);
}

.navigation nav button.nav-active {
  border-bottom-color: var(--violet);
  color: var(--violet);
}

.profil {
  display: grid;
  place-items: center;
  margin-left: auto;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--clair);
  color: var(--violet);
  flex-shrink: 0;
}

@media (max-width: 480px) {
  .navigation nav {
    order: 3;
  }

  .profil {
    margin-left: auto;
  }
}
</style>
