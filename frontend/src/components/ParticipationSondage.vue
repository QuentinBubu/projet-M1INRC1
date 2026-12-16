<script setup lang="ts">
import CarteVote from './CarteVote.vue'
import type { Sondage, Vote } from '../types'

defineProps<{ sondages: Sondage[]; attente: boolean; erreur: string }>()
const emit = defineEmits<{
  creer: []
  enregistrer: [sondage: Sondage, vote?: Vote]
  resultats: [sondage: Sondage]
}>()
</script>
<template>
  <main class="page participation">
    <div class="fil">LES SONDAGES / PARTICIPATION</div>
    <div class="intro"><div><h1>Votre avis compte.</h1><p>Découvrez les questions et partagez votre point de vue en quelques clics.</p></div></div>
    <div class="colonnes">
      <div class="liste-sondages">
        <CarteVote v-for="s in sondages" :key="s.id" :s="s" :attente="attente"
          @resultats="emit('resultats', $event)" @enregistrer="(s, vote) => emit('enregistrer', s, vote)" />
        <section v-if="!attente && !erreur && !sondages.length" class="panneau"><h2>Aucun sondage disponible</h2><button :disabled="attente" @click="emit('creer')">Créer un sondage</button></section>
      </div>
      <aside>
        <section class="panneau guide"><h2>À vous la parole</h2><p class="aide">Chaque réponse ouvre la discussion.</p>
          <ol><li><span>1</span><div><strong>Lisez la question</strong><small>Repérez les questions obligatoires marquées d’un astérisque.</small></div></li><li><span>2</span><div><strong>Faites votre choix</strong><small>Sélectionnez la réponse qui vous correspond.</small></div></li><li><span>3</span><div><strong>Partagez votre avis</strong><small>Validez avec « Envoyer la réponse ».</small></div></li></ol>
        </section>
        <div class="conseil"><strong>Et si vous posiez la question ?</strong><p>Créez votre sondage et donnez la parole à votre communauté.</p><button class="lien-creation" :disabled="attente" @click="emit('creer')">Créer un sondage →</button></div>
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
