<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { api } from '../api'
import type { Detail, Sondage, Vote } from '../types'

const props = defineProps<{ s: Sondage; attente: boolean }>()
const emit = defineEmits<{
  enregistrer: [sondage: Sondage, vote?: Vote]
  resultats: [sondage: Sondage]
}>()
const selections = ref<Record<number, number>>({})
const nom = ref('')
const detail = ref<Detail>()
const erreur = ref('')
const carte = ref<HTMLElement>()
let observateur: IntersectionObserver | undefined

async function charger() {
  erreur.value = ''
  try {
    const s = await api<Detail>('/sondages/' + props.s.id)
    detail.value = s
    nom.value = s.nom_repondant
    selections.value = Object.fromEntries(s.mes_reponses.map(r => [r.id_question, r.id_proposition]))
  } catch (e) {
    erreur.value = e instanceof Error ? e.message : 'Sondage indisponible.'
  }
}

onMounted(() => {
  if (!carte.value || !('IntersectionObserver' in window)) return void charger()
  observateur = new IntersectionObserver(entrees => {
    if (entrees.some(e => e.isIntersecting)) {
      observateur?.disconnect()
      charger()
    }
  }, { rootMargin: '350px' })
  observateur.observe(carte.value)
})
onUnmounted(() => observateur?.disconnect())

function envoyer(s: Detail) {
  emit('enregistrer', s, {
    nom_repondant: nom.value,
    reponses: Object.entries(selections.value).map(([id, id_proposition]) => ({
      id_question: Number(id), id_proposition,
    })),
  })
}

function confirmerCloture(s: Detail) {
  if (window.confirm('Clôturer définitivement ce sondage ?')) emit('enregistrer', s)
}

const peutVoter = computed(() => {
  const d = detail.value
  return d && d.questions.length > 0 && d.questions.every(q => q.type === 'choix_unique')
    && (d.statut === 'en_cours' || (d.quota_reponses !== null && d.mes_reponses.length > 0))
})
</script>
<template>
  <form ref="carte" class="panneau carte-vote" @submit.prevent="detail && peutVoter && envoyer(detail)">
    <div class="etiquettes">
      <span>Public</span><span>{{ (detail ?? s).statut === 'en_cours' ? 'En cours' : 'Terminé' }}</span>
      <span>{{ s.est_anonyme ? 'Anonyme' : 'Nom requis' }}</span>
    </div>
    <h2>{{ s.nom }}</h2>
    <p class="aide">Par {{ s.createur }}
      <template v-if="s.date_cloture"> · Clôture le {{ new Date(s.date_cloture).toLocaleString('fr-FR') }}</template>
      <template v-if="s.quota_reponses"> · Quota de {{ s.quota_reponses }} réponses</template>
    </p>
    <hr />
    <p v-if="!detail" class="aide">{{ erreur || 'Chargement des questions…' }}
      <button v-if="erreur" type="button" @click="charger">Réessayer</button>
    </p>
    <p v-else-if="detail.questions.some(q => q.type !== 'choix_unique') || !detail.questions.length">Format de questions non pris en charge.</p>
    <template v-else-if="peutVoter">
      <p v-if="detail.mes_reponses.length">Vous pouvez modifier votre réponse enregistrée.</p>
      <label v-if="!detail.est_anonyme">Votre nom<input v-model.trim="nom" required maxlength="50" /></label>
      <fieldset v-for="q in detail.questions" :key="q.id" :disabled="attente">
        <legend style="white-space: pre-line">{{ q.question }} {{ q.est_requis ? '*' : '(facultatif)' }}</legend>
        <label v-for="p in q.propositions" :key="p.id" class="reponse" :class="{ selection: selections[q.id] === p.id }">
          <input v-model="selections[q.id]" type="radio" :name="'q' + q.id" :value="p.id" :required="q.est_requis" />
          <span class="reponse-contenu">{{ p.texte }}</span>
        </label>
        <button v-if="!q.est_requis" type="button" @click="delete selections[q.id]">Effacer le choix</button>
      </fieldset>

    </template>
    <p v-else>Sondage terminé.</p>
    <div class="actions-vote">
      <span class="aide">Un seul choix par question</span>
      <div class="boutons-vote">
        <button type="button" :disabled="attente" @click="emit('resultats', s)">Voir les résultats</button>
        <button v-if="peutVoter" class="publier" :disabled="attente">{{ detail?.mes_reponses.length ? 'Modifier ma réponse' : 'Envoyer la réponse' }}</button>
        <button v-if="detail?.peut_cloturer && detail.statut === 'en_cours'" type="button" :disabled="attente"
          @click="confirmerCloture(detail)">Clôturer le sondage</button>
      </div>
    </div>
  </form>
</template>
<style scoped>
.etiquettes { flex-wrap: wrap; }
.carte-vote fieldset { margin: 24px 0; }
.carte-vote,
.carte-suivante {
  padding: 24px 27px 28px;
}

.etiquettes {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 22px;
}

.etiquettes span {
  background: var(--clair);
  color: var(--violet);
  padding: 6px 10px;
  border-radius: 5px;
  font-size: 11px;
}

.etiquettes small {
  color: var(--muted);
  font-size: 11px;
}


.carte-vote h2 {
  font-size: 25px;
  margin-bottom: 12px;
}

.description-label {
  font-weight: 600;
  margin-bottom: 7px;
}

.carte-vote legend {
  font-size: 16px;
  margin: 0 0 6px;
}

.reponse {
  display: flex;
  align-items: center;
  gap: 14px;
  border: 1px solid var(--bordure);
  border-radius: 10px;
  padding: 16px 15px;
  margin-top: 12px;
  cursor: pointer;
  font-weight: 500;
  min-height: 52px;
}

.reponse:first-of-type {
  margin-top: 20px;
}

.reponse input {
  flex-shrink: 0;
}

.reponse-contenu {
  min-width: 0;
  overflow-wrap: anywhere;
}


.reponse img,
.reponse video {
  display: block;
  max-width: 100%;
  max-height: 240px;
  margin-top: 8px;
  border-radius: 6px;
}

.actions-vote {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 15px;
  margin-top: 35px;
}

.actions-vote .aide {
  font-size: 12px;
}

.boutons-vote {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  justify-content: flex-end;
}

.boutons-vote .publier {
  min-width: 0;
}


@media (max-width: 800px) {
  .actions-vote { align-items: stretch; flex-direction: column; }
  .boutons-vote > button { flex: 1 1 auto; }
}
</style>
