<script setup lang="ts">
import { ref, onUnmounted } from 'vue'
import type { Brouillon } from '../types'

defineProps<{ attente: boolean; connecte: boolean }>()
type Format = 'texte' | 'image' | 'video'
const formats: { valeur: Format; label: string }[] = [
  { valeur: 'texte', label: 'Texte' }, { valeur: 'image', label: 'Images' }, { valeur: 'video', label: 'Vidéos' },
]
const emit = defineEmits<{ publier: [brouillon: Brouillon] }>()
let id = 0
const option = () => ({ id: ++id, texte: '', url: '' })
const nouvelleQuestion = () => ({ id: ++id, question: '', format: 'texte' as Format, propositions: [option(), option()] })
type Question = ReturnType<typeof nouvelleQuestion>

function retirerMedia(o: ReturnType<typeof option>) {
  if (o.url) URL.revokeObjectURL(o.url)
  o.url = ''
}

function choisir(o: ReturnType<typeof option>, event: Event) {
  retirerMedia(o)
  const fichier = (event.target as HTMLInputElement).files?.[0]
  if (fichier) o.url = URL.createObjectURL(fichier)
}

function changerFormat(q: Question, format: Format) {
  if (q.format === format) return
  q.propositions.forEach(retirerMedia)
  q.format = format
}

onUnmounted(() => questions.value.forEach(q => q.propositions.forEach(retirerMedia)))
const descriptionActive = ref(false)
const description = ref('')
const questions = ref([nouvelleQuestion()])
const nom = ref('')
const anonyme = ref(true)
const limite = ref('aucune')
const valeur = ref<number>()

function publier() {
  emit('publier', {
    nom: nom.value,
    est_anonyme: anonyme.value,
    duree_minutes: limite.value === 'duree' ? Number(valeur.value) : null,
    quota_reponses: limite.value === 'quota' ? Number(valeur.value) : null,
    questions: questions.value.map((q, i) => ({
      question: [i === 0 && descriptionActive.value ? description.value : '', q.question || nom.value].filter(Boolean).join('\n\n'),
      propositions: q.propositions.map(o => o.texte),
    })),
  })
}
</script>
<template>
  <main class="page">
    <div class="fil">MES SONDAGES / CRÉATION</div>
    <div class="intro"><div><h1>Créer un sondage</h1><p>Une question, plusieurs points de vue. À vous de lancer la discussion.</p></div><span class="brouillon">Brouillon</span></div>
    <form @submit.prevent="publier">
      <fieldset class="colonnes" :disabled="attente">
        <section class="panneau contenu">
          <h2><span>01</span> Le contenu de votre sondage</h2>
          <p class="aide">Renseignez votre question et les réponses proposées.</p>
          <hr />
          <label for="titre">Titre du sondage</label>
          <input id="titre" v-model.trim="nom" placeholder="Titre du sondage" maxlength="50" required />
          <div class="ligne-description"><label for="description">Description</label><label class="interrupteur"><span>{{ descriptionActive ? 'Oui' : 'Non' }}</span><input v-model="descriptionActive" type="checkbox" aria-label="Activer la description" /><span class="curseur"></span></label></div>
          <template v-if="descriptionActive">
            <textarea id="description" v-model.trim="description" placeholder="Donnez un peu de contexte…" maxlength="298" required></textarea>
            <p class="aide">La description sera intégrée à la première question. L’ensemble est limité à 300 caractères.</p>
          </template>
          <div v-for="(q, i) in questions" :key="q.id">
            <hr />
            <label>Question {{ i + 1 }}
              <textarea v-model.trim="q.question" maxlength="300" :required="i > 0"
                :placeholder="i === 0 ? nom || 'Par défaut, le titre sert de question' : 'Votre question'"></textarea>
            </label>
            <p v-if="i === 0 && descriptionActive && description.length + 2 + (q.question || nom).length > 300" role="alert">
              Raccourcissez la description ou la question avant de publier.
            </p>
            <h3>Options de réponse</h3>
            <div class="formats" role="group" aria-label="Format de l’aperçu">
              <button v-for="f in formats" :key="f.valeur" type="button" :class="{ selection: q.format === f.valeur }"
                :aria-pressed="q.format === f.valeur" @click="changerFormat(q, f.valeur)">{{ f.label }}</button>
            </div>
            <p v-if="q.format !== 'texte'" class="aide">Aperçu local uniquement. Seuls les libellés texte seront publiés. Les fichiers seront perdus en quittant ce formulaire.</p>
            <div v-for="(o, j) in q.propositions" :key="o.id">
              <div class="option">
                <span class="numero">{{ j + 1 }}</span>
                <input v-model.trim="o.texte" :placeholder="'Option ' + (j + 1)" :aria-label="'Option ' + (j + 1)" required maxlength="160" />
                <button type="button" class="supprimer" :disabled="q.propositions.length <= 2"
                  aria-label="Supprimer la proposition" @click="retirerMedia(o); q.propositions.splice(j, 1)">×</button>
              </div>
              <template v-if="q.format !== 'texte'">
                <input :key="q.format" type="file" :accept="q.format + '/*'" :aria-label="'Aperçu option ' + (j + 1)" @change="choisir(o, $event)" />
                <img v-if="o.url && q.format === 'image'" :src="o.url" :alt="o.texte" />
                <video v-else-if="o.url" :src="o.url" controls />
              </template>
            </div>
            <button class="ajouter" type="button" :disabled="q.propositions.length >= 10" @click="q.propositions.push(option())">+ Ajouter une proposition</button>
            <button v-if="questions.length > 1" type="button" @click="q.propositions.forEach(retirerMedia); questions.splice(i, 1)">Supprimer la question</button>
          </div>
          <hr />
          <button type="button" :disabled="questions.length >= 20" @click="questions.push(nouvelleQuestion())">+ Ajouter une question</button>
        </section>
        <aside>
          <section class="panneau parametres">
          <h2><span>02</span> Paramètres</h2>
          <fieldset><legend>Qui peut répondre ?</legend>
            <p class="aide">Le sondage sera public. Choisissez comment les participants répondent.</p>
            <label class="choix" :class="{ selection: anonyme }"><input v-model="anonyme" type="radio" :value="true" /><span>Anonyme<small>Aucun nom demandé</small></span></label>
            <label class="choix" :class="{ selection: !anonyme }"><input v-model="anonyme" type="radio" :value="false" /><span>Avec un nom<small>Nom obligatoire pour voter</small></span></label>
          </fieldset>
          <hr />
          <fieldset>
            <legend>Clôture du sondage</legend>
            <label class="choix"><input v-model="limite" type="radio" value="aucune" /> Manuelle</label>
            <label class="choix"><input v-model="limite" type="radio" value="duree" /> Après une durée</label>
            <label class="choix"><input v-model="limite" type="radio" value="quota" /> Après un nombre de réponses</label>
            <label v-if="limite !== 'aucune'">{{ limite === 'duree' ? 'Durée en minutes' : 'Nombre de réponses' }}
              <input v-model.number="valeur" type="number" required min="1" :max="limite === 'duree' ? 525600 : 2147483647" />
            </label>
          </fieldset>
        </section>
          <div class="conseil"><strong>Une bonne question fait la différence</strong><p>Privilégiez un titre court et des options claires pour faciliter les réponses.</p></div>
        </aside>
      </fieldset>
      <footer class="bas"><p>Une seule réponse possible par question.</p><button class="publier" :disabled="attente || (descriptionActive && description.length + 2 + (questions[0]?.question || nom).length > 300)">{{ connecte ? 'Publier le sondage' : 'Se connecter pour publier' }}</button></footer>
    </form>
  </main>
</template>
<style scoped>
textarea, .parametres p, input[type=file], .contenu .aide { margin: 10px 0 16px; }
img, video { display: block; max-width: 100%; max-height: 220px; margin-bottom: 14px; }
[role=alert] { color: #a32135; }
</style>
