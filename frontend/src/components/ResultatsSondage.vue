<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Resultats, Sondage } from '../types'

const props = defineProps<{ sondage: Sondage; donnees: Resultats; attente: boolean }>()
const emit = defineEmits<{ retour: [] }>()
const index = ref(0)
const question = computed(() => props.donnees.questions[index.value])
const total = computed(() => question.value?.total_votes ?? 0)
const lignes = computed(() => (question.value?.propositions ?? []).map((o, i) => ({
  ...o, index: o.id, nom: o.texte || 'Option ' + (i + 1),
})))
const classement = computed(() => [...lignes.value].sort((a,b) => b.votes - a.votes))
const premier = computed(() => classement.value[0])
const second = computed(() => classement.value[1])
const egalite = computed(() => !!premier.value && !!second.value && premier.value.votes === second.value.votes)
const formatPourcentage = (n: number) => new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 1}).format(n) + ' %'

</script>
<template>
  <main class="page resultats">
    <div class="fil">LES SONDAGES / RÉSULTATS</div>
    <div class="intro"><div><h1>Les résultats du sondage</h1><p>Découvrez comment les avis se répartissent.</p></div><span class="badge-resultat">{{ donnees.statut === 'termine' ? 'Terminé' : 'En cours' }}</span></div>
    <label v-if="donnees.questions.length > 1" class="selecteur">Question à analyser
      <select v-model="index">
        <option v-for="(q, i) in donnees.questions" :key="q.id" :value="i">{{ i + 1 }} · {{ q.question }}</option>
      </select>
    </label>
    <div class="indicateurs">
      <section class="panneau indicateur"><p>Réponses recueillies</p><strong>{{ donnees.total_reponses }}</strong><small>Pour l’ensemble du sondage</small></section>
      <section class="panneau indicateur"><p>Options proposées</p><strong>{{ lignes.length }}</strong><small>Question à choix unique</small></section>
      <section class="panneau indicateur"><p>{{ egalite && total ? 'Pour les options en tête' : 'Pour l’option en tête' }}</p><strong class="violet">{{ formatPourcentage(premier?.pourcentage ?? 0) }}</strong><small>{{ total && premier ? premier.votes + ' votes par option en tête' : 'Aucun vote pour le moment' }}</small></section>
    </div>
    <div class="colonnes">
      <section class="panneau repartition">
        <h2>{{ question?.question }}</h2><p class="aide">{{ total }} réponses · choix unique</p><hr />
        <div v-for="ligne in lignes" :key="ligne.index" class="ligne-resultat">
          <div class="ligne-titre"><strong>{{ ligne.nom }}</strong><span v-if="total && ligne.votes === premier?.votes" class="badge-resultat">En tête</span><strong class="pourcentage" :class="{ violet: total && ligne.votes === premier?.votes }">{{ formatPourcentage(ligne.pourcentage) }}</strong></div>
          <div class="barre" role="meter" :aria-label="ligne.nom" :aria-valuenow="ligne.pourcentage" aria-valuemin="0" aria-valuemax="100"><div class="remplissage" :class="{ leader: total && ligne.votes === premier?.votes }" :style="{ width: ligne.pourcentage + '%' }"></div></div>
          <p class="aide">{{ ligne.votes }} {{ ligne.votes === 1 ? 'vote' : 'votes' }}</p>
        </div>
        <hr /><div class="total"><strong>Total des votes</strong><strong>{{ total }} · {{ total ? '100 %' : '0 %' }}</strong></div>
        <p class="aide note">Les pourcentages sont calculés sur les votes de cette question.</p>
      </section>
      <aside class="panneau resume">
        <h2>Le sondage en bref</h2><div class="badges"><span class="badge-resultat">{{ sondage.est_anonyme ? 'Anonyme' : 'Avec un nom' }}</span><span class="badge-resultat">{{ donnees.questions.length }} question(s)</span></div>
        <h2 class="titre-question">{{ sondage.nom }}</h2><p class="aide">Par {{ sondage.createur }}</p>
        <hr /><h3>Ce qui se dégage</h3>
        <div class="analyse">
          <template v-if="!total"><strong>Aucune réponse pour l’instant</strong><p>Les résultats apparaîtront après le premier vote.</p></template>
          <template v-else-if="egalite"><strong>Égalité en tête</strong><p>Plusieurs options ont obtenu le même nombre de votes.</p></template>
          <template v-else-if="premier"><strong>{{ premier.nom }} arrive en tête</strong><p v-if="second">{{ premier.votes - second.votes }} votes d’écart avec {{ second.nom }}, soit {{ formatPourcentage(premier.pourcentage - second.pourcentage).replace(' %', '') }} points de pourcentage.</p></template>
        </div>
        <p class="aide note">{{ donnees.total_votes }} votes sur l’ensemble des questions.</p>
        <button class="retour" @click="emit('retour')">Retour aux sondages</button>
      </aside>
    </div>
    <footer class="pied-resultat"><strong>sondo</strong><span>Des questions simples. Des avis qui comptent.</span></footer>
  </main>
</template>

<style scoped>
.selecteur { display: grid; gap: 8px; margin-bottom: 20px; }
select { width: 100%; min-width: 0; padding: 14px; border: 1px solid var(--bordure); border-radius: 9px; font: inherit; background: white; }
.repartition h2 { white-space: pre-line; }
.resultats {
  max-width: 1136px;
}

.resultats .intro {
  margin-bottom: 34px;
}

.badge-resultat {
  display: inline-block;
  background: var(--clair);
  color: var(--violet);
  border-radius: 5px;
  padding: 6px 10px;
  font-size: 11px;
  font-weight: 400;
}

.indicateurs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 24px;
  margin-bottom: 25px;
}

.indicateur {
  padding: 16px 20px 18px;
}

.indicateur p,
.indicateur small {
  font-size: 12px;
  color: var(--muted);
}

.indicateur strong {
  display: block;
  font-size: 32px;
  line-height: 1.3;
  margin: 5px 0 10px;
}

.violet {
  color: var(--violet);
}

.resultats .colonnes {
  align-items: stretch;
}

.repartition {
  padding: 25px 27px 39px;
}

.repartition h2,
.resume h2 {
  margin-bottom: 8px;
}

.ligne-resultat {
  margin: 24px 0 43px;
}

.ligne-titre {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 15px;
  margin-bottom: 16px;
}

.pourcentage {
  margin-left: auto;
  font-size: 20px;
}

.barre {
  background: var(--clair);
  height: 18px;
  border-radius: 6px;
  overflow: hidden;
  margin-bottom: 10px;
}

.remplissage {
  height: 100%;
  background: #aa98e7;
  border-radius: 6px;
}

.remplissage.leader {
  background: var(--violet);
}

.ligne-resultat img,
.ligne-resultat video {
  display: block;
  max-width: 100%;
  max-height: 180px;
  margin-bottom: 12px;
}

.total {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.note {
  margin-top: 24px;
  font-size: 12px;
}

.resume {
  padding: 25px 24px;
}

.badges {
  display: flex;
  gap: 9px;
  margin: 20px 0;
}

.resume .titre-question {
  font-size: 23px;
}

.description {
  margin-top: 10px;
  overflow-wrap: anywhere;
}

.analyse {
  background: var(--clair);
  border-radius: 10px;
  padding: 16px;
  margin-top: 13px;
}

.analyse strong {
  color: var(--violet);
  font-size: 14px;
}

.analyse p {
  font-size: 13px;
  color: var(--muted);
  margin-top: 10px;
}

.retour {
  width: 100%;
  margin-top: 16px;
  font-weight: 600;
  padding: 13px;
}

.pied-resultat {
  border-top: 1px solid var(--bordure);
  display: flex;
  align-items: center;
  gap: 20px;
  margin-top: 110px;
  padding: 27px 0 8px;
}

.pied-resultat strong {
  font-size: 16px;
}

.pied-resultat span {
  font-size: 12px;
  color: var(--muted);
}

@media (max-width: 800px) {
  .indicateurs {
    gap: 10px;
  }

  .indicateur {
    padding: 14px;
  }

  .indicateur strong {
    font-size: 26px;
  }

  .pied-resultat {
    margin-top: 35px;
  }
}

@media (max-width: 480px) {
  .indicateurs {
    grid-template-columns: 1fr;
  }

  .ligne-titre {
    gap: 7px;
  }

  .pied-resultat {
    flex-wrap: wrap;
  }
}
</style>
