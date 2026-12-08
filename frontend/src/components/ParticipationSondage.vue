<script setup lang="ts">
import { ref } from 'vue'
import type { Sondage } from '../types'

const props = defineProps<{ sondages: Sondage[]; votes: Record<number, number> }>()
const emit = defineEmits<{ creer: []; voter: [id: number, option: number]; resultats: [id: number] }>()
const selections = ref<Record<number, number>>({})
function envoyer(id: number) {
  const option = selections.value[id]
  if (option !== undefined && props.votes[id] === undefined) emit('voter', id, option)
}

</script>
<template>
  <main class="page participation">
    <div class="fil">LES SONDAGES / PARTICIPATION</div>
    <div class="intro"><div><h1>Votre avis compte.</h1><p>Découvrez les questions et partagez votre point de vue en quelques clics.</p></div></div>
    <div class="colonnes">
      <div class="liste-sondages">
        <form v-for="sondage in sondages" :key="sondage.id" class="panneau carte-vote" @submit.prevent="envoyer(sondage.id)">
          <div class="etiquettes"><span>Public</span><span>{{ { texte: 'Texte', image: 'Image', video: 'Vidéo' }[sondage.format] }}</span><small v-if="sondage.exemple">Sondage de test</small></div>
          <h2>{{ sondage.titre }}</h2>
          <template v-if="sondage.description"><p class="aide description-label">Description :</p><p class="aide">{{ sondage.description }}</p></template>
          <hr />
          <fieldset>
            <legend>Réponse</legend><p class="aide">Sélectionnez une option.</p>
            <label v-for="(option, i) in sondage.options" :key="i" class="reponse" :class="{ selection: (votes[sondage.id] ?? selections[sondage.id]) === i }">
              <input type="radio" :name="'reponse-' + sondage.id" :value="i" :checked="(votes[sondage.id] ?? selections[sondage.id]) === i" :disabled="votes[sondage.id] !== undefined" @change="selections[sondage.id] = i" />
              <span class="reponse-contenu">{{ option.texte || 'Option ' + (i + 1) }}
                <img v-if="sondage.format === 'image' && option.media" :src="option.media" :alt="option.texte || 'Option ' + (i + 1)" />
                <video v-if="sondage.format === 'video' && option.media" :src="option.media" controls />
              </span>
            </label>
          </fieldset>
          <div class="actions-vote"><span class="aide" role="status">{{ votes[sondage.id] !== undefined ? 'Vous avez déjà répondu.' : '1 réponse possible' }}</span><div class="boutons-vote"><button type="button" @click="emit('resultats', sondage.id)">Voir les résultats</button><button v-if="votes[sondage.id] === undefined" class="publier" type="submit" :disabled="selections[sondage.id] === undefined">Envoyer la réponse</button></div></div>
        </form>
        <section v-if="!sondages.length" class="panneau"><h2>Aucun sondage disponible</h2><button @click="emit('creer')">Créer un sondage</button></section>
      </div>
      <aside>
        <section class="panneau guide"><h2>À vous la parole</h2><p class="aide">Chaque réponse ouvre la discussion.</p>
          <ol><li><span>1</span><div><strong>Lisez la question</strong><small>Prenez connaissance de la description.</small></div></li><li><span>2</span><div><strong>Faites votre choix</strong><small>Sélectionnez la réponse qui vous correspond.</small></div></li><li><span>3</span><div><strong>Partagez votre avis</strong><small>Validez avec « Envoyer la réponse ».</small></div></li></ol>
        </section>
        <div class="conseil"><strong>Et si vous posiez la question ?</strong><p>Créez votre sondage et donnez la parole à votre communauté.</p><button class="lien-creation" @click="emit('creer')">Créer un sondage →</button></div>
      </aside>
    </div>
    <footer class="pied-vote"><strong>sondo</strong><span>Des questions simples. Des avis qui comptent.</span></footer>
  </main>
</template>
<style scoped>

.participation {
  max-width: 1136px;
}

.participation .intro {
  margin-bottom: 34px;
}

.liste-sondages {
  display: grid;
  gap: 22px;
}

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

.guide {
  padding: 24px 24px 28px;
}

.guide h2 {
  margin-bottom: 7px;
}

.guide ol {
  list-style: none;
  padding: 0;
  margin: 24px 0 8px;
  display: grid;
  gap: 25px;
}

.guide li {
  display: flex;
  gap: 12px;
  font-size: 13px;
}

.guide li > span {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 25px;
  height: 25px;
  border-radius: 6px;
  background: var(--clair);
  color: var(--violet);
}

.guide small {
  display: block;
  color: var(--muted);
  margin-top: 6px;
  font-size: 11px;
}


.participation aside {
  position: sticky;
  top: 22px;
}


.lien-creation {
  background: transparent;
  border: 0;
  padding: 0;
  margin-top: 24px;
  color: var(--violet);
  font-weight: 600;
}

.actions-suivant {
  display: flex;
  justify-content: flex-end;
  margin-top: 14px;
}

.actions-suivant button {
  min-width: 190px;
  font-weight: 600;
}

.pied-vote {
  border-top: 1px solid var(--bordure);
  display: flex;
  align-items: center;
  gap: 20px;
  margin-top: 34px;
  padding: 27px 0 8px;
}

.pied-vote strong {
  font-size: 16px;
}

.pied-vote span {
  font-size: 12px;
  color: var(--muted);
}

@media (max-width: 800px) {
  .participation aside {
    position: static;
  }
}


@media (max-width: 480px) {
  .actions-vote {
    flex-direction: column;
    align-items: stretch;
  }

  .actions-suivant button {
    width: 100%;
  }

  .carte-vote,
  .carte-suivante {
    padding: 20px;
  }

  .pied-vote {
    flex-wrap: wrap;
  }

  .boutons-vote {
    flex-direction: column;
  }

  .boutons-vote button {
    width: 100%;
  }
}
</style>
